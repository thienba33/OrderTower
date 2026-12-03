// SPDX-License-Identifier: Apache-2.0
import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
  OnModuleInit,
  Optional,
} from '@nestjs/common';
import { ApprovalService } from '../approvals/approval.service';
import type { Approval } from '../approvals/approval.types';
import { AuditService } from '../audit/audit.service';
import type { Caller } from '../auth/auth.types';
import { maskAddressText } from '../common/pii';
import { computeNextNumber } from '../db/id-counter';
import { CskhAgentStatusService } from '../cskh-agent-status/cskh-agent-status.service';
import { OrdersService } from '../orders/orders.service';
import type { Order } from '../orders/orders.types';
import {
  ASSIGNMENT_STORE,
  CALL_LOG_STORE,
  InMemoryAssignmentStore,
  InMemoryCallLogStore,
} from './assignment.store';
import type {
  Assignment,
  AssignmentKind,
  AssignmentStatus,
  AssignmentStore,
  CallLog,
  CallLogStore,
  CallOrderAction,
  CallResult,
  CancelAssignmentInput,
  CreateAssignmentInput,
  CreateCallLogInput,
  CreateCallLogResult,
} from './assignment.types';

const DISPATCHER_ROLE = 'Điều phối viên';
const WAREHOUSE_ROLE = 'Nhân viên kho';
const CSKH_ROLE = 'Nhân viên chăm sóc khách hàng';

// 2 trạng thái phân đơn đang hoạt động: đơn đã có phân đơn ở 1 trong 2
// trạng thái này (theo từng loại) thì không tạo thêm phân đơn cùng loại
// cho đơn đó. Phân đơn đã hoàn thành hoặc đã hủy thì đơn được tạo phân
// đơn mới cùng loại.
const ACTIVE_STATUSES: AssignmentStatus[] = ['Chờ xử lý', 'Đang xử lý'];

function copyAssignment(assignment: Assignment): Assignment {
  return JSON.parse(JSON.stringify(assignment)) as Assignment;
}

function copyCallLog(log: CallLog): CallLog {
  return JSON.parse(JSON.stringify(log)) as CallLog;
}

function requireNonEmpty(value: unknown, message: string): string {
  if (typeof value !== 'string' || value.trim() === '') {
    throw new BadRequestException(message);
  }
  return value;
}

function isAssignmentKind(value: unknown): value is AssignmentKind {
  return value === 'telesale' || value === 'warehouse';
}

function isCallResult(value: unknown): value is CallResult {
  return (
    value === 'Thành công' ||
    value === 'Thất bại' ||
    value === 'Không nghe máy' ||
    value === 'Hẹn gọi lại'
  );
}

function isCallOrderAction(value: unknown): value is CallOrderAction {
  return (
    value === 'none' ||
    value === 'confirm-address' ||
    value === 'update-address' ||
    value === 'cancel-order' ||
    value === 'confirm-delivery' ||
    value === 'reschedule-delivery' ||
    value === 'confirm-cod'
  );
}

// Trạng thái đơn được hủy qua cuộc gọi: đúng 2 chuyển Hủy trong định
// nghĩa luồng (Mới tạo/Đã kiểm tra -> Hủy).
const CANCELLABLE_STATES = ['Mới tạo', 'Đã kiểm tra'];

// Đổi địa chỉ qua cuộc gọi chỉ cho phép đến "Chờ kho": kho chưa giữ
// hàng thì địa chỉ mới vẫn dùng được; từ "Đang đóng gói" trở đi địa chỉ
// đã chốt theo đơn, không đổi qua gọi được nữa. Không có đường hoàn đơn
// về "Chờ kho" (chuyển lùi duy nhất là Đang giao -> Chờ điều xe khi giao
// thất bại) nên thông báo 409 hướng sang Điều phối viên sửa địa chỉ tay
// bằng đường sửa đơn thường, thay vì hướng sang đường hoàn.
const UPDATE_ADDRESS_ALLOWED_STATES = ['Mới tạo', 'Đã kiểm tra', 'Chờ kho'];

// Trạng thái đơn không hẹn lại được giờ giao: tài xế đã đi giao, đã giao
// xong, hoặc đơn đã đóng.
const RESCHEDULE_BLOCKED_STATES = ['Đang giao', 'Đã giao', 'Hoàn', 'Hủy'];

// Địa chỉ cũ của đơn dạng chuỗi để ghi audit from/to khi đổi địa chỉ:
// chuỗi thô khách ghi nếu có, không thì ghép các phần đã tách.
function formatOrderAddress(order: Order): string {
  const address = order.address;
  if (!address) return '';
  if (typeof address.raw === 'string' && address.raw.trim() !== '') {
    return address.raw.trim();
  }
  return [address.street, address.ward, address.district, address.province]
    .filter(
      (part): part is string =>
        typeof part === 'string' && part.trim() !== '',
    )
    .map((part) => part.trim())
    .join(', ');
}

// Phân đơn: điều phối viên giao 1 đơn cho 1 tài khoản để gọi điện
// (telesale) hoặc để đóng gói (kho). Người nhận tự bắt đầu xử lý; phân
// đơn kho hoàn thành bằng nút hoàn thành, phân đơn telesale hoàn thành
// bằng cách ghi nhật ký cuộc gọi. Người gọi lấy từ token Keycloak, không
// nhận actor/role từ body.
@Injectable()
export class AssignmentsService implements OnModuleInit {
  private nextNumber = 1001;

  // Store là tham số tùy chọn, mặc định bộ nhớ: kiểm thử đơn vị không cần
  // truyền gì thêm. Khi chạy trong NestJS, mô-đun tiêm kho Postgres.
  // agentStatus cũng tùy chọn: có thì bắt đầu/ghi log tự đổi trạng thái
  // nhận cuộc gọi, không có thì bỏ qua (test cũ không truyền).
  constructor(
    private readonly orders: OrdersService,
    private readonly audit: AuditService,
    @Optional()
    @Inject(ASSIGNMENT_STORE)
    private readonly store: AssignmentStore = new InMemoryAssignmentStore(),
    @Optional()
    private readonly agentStatus?: CskhAgentStatusService | null,
  ) {}

  // Tiếp tục số thứ tự từ kho: đã có PC-1001 thì phân đơn mới là PC-1002,
  // không quay về PC-1001 sau khi khởi động lại.
  async onModuleInit(): Promise<void> {
    const assignments = await this.store.list();
    this.nextNumber = computeNextNumber(
      assignments.map((item) => item.id),
      'PC',
    );
  }

  async create(
    input: CreateAssignmentInput,
    caller: Caller,
    // Thời điểm ghi cho bản ghi: chỉ đường seed lịch sử dùng để lùi
    // thời gian, vắng thì lấy thời điểm hiện tại.
    opts?: { at?: string },
  ): Promise<Assignment> {
    const orderId = requireNonEmpty(
      input.orderId,
      'Tạo phân đơn cần có mã đơn.',
    ).trim();
    if (!isAssignmentKind(input.kind)) {
      throw new BadRequestException(
        'Loại phân đơn chỉ là "telesale" hoặc "warehouse".',
      );
    }
    const assignedTo = requireNonEmpty(
      input.assignedTo,
      'Tạo phân đơn cần có tên tài khoản được giao.',
    ).trim();
    if (!caller.roles.includes(DISPATCHER_ROLE)) {
      // Lỗi lúc tạo không ghi audit, giống tạo trả hàng sai vai: chỉ ghi
      // audit khi phân đơn đã được tạo thật.
      throw new ConflictException(
        `Tạo phân đơn cần vai ${DISPATCHER_ROLE}.`,
      );
    }
    return this.insertAssignment(
      orderId,
      input.kind,
      assignedTo,
      caller,
      opts?.at,
    );
  }

  // CSKH tự nhận cuộc gọi tiếp theo cho chính mình (AI chia cuộc gọi):
  // chỉ tạo phân đơn telesale, chỉ gán cho chính người gọi, không gán cho
  // người khác, không tạo phân đơn kho. Điều phối viên vẫn là người duy
  // nhất tạo phân đơn cho người khác (xem create ở trên).
  async createTelesaleSelf(
    orderId: string,
    caller: Caller,
  ): Promise<Assignment> {
    const trimmed = requireNonEmpty(
      orderId,
      'Tạo phân đơn cần có mã đơn.',
    ).trim();
    if (!caller.roles.includes(CSKH_ROLE)) {
      throw new ConflictException(
        `Tự nhận cuộc gọi cần vai ${CSKH_ROLE}.`,
      );
    }
    return this.insertAssignment(trimmed, 'telesale', caller.username, caller);
  }

  // Tạo thật 1 phân đơn sau khi đã kiểm tra vai ở create/createTelesaleSelf:
  // đơn phải có thật, đơn chưa có phân đơn cùng loại đang hoạt động.
  private async insertAssignment(
    orderId: string,
    kind: AssignmentKind,
    assignedTo: string,
    caller: Caller,
    at?: string,
  ): Promise<Assignment> {
    // Đơn không tồn tại thì báo 404, không ghi audit, giống đơn không tồn
    // tại lúc tạo trả hàng.
    await this.orders.findOne(orderId);
    const existing = await this.store.findByOrderIdAndKind(orderId, kind);
    const active = existing.find((item) =>
      ACTIVE_STATUSES.includes(item.status),
    );
    if (active) {
      throw new ConflictException(
        `Đơn ${orderId} đã có phân đơn ${kind === 'telesale' ? 'gọi điện' : 'kho'} đang xử lý (${active.id}, trạng thái "${active.status}").`,
      );
    }
    const now = at ?? new Date().toISOString();
    const assignment: Assignment = {
      id: `PC-${String(this.nextNumber++).padStart(4, '0')}`,
      orderId,
      kind,
      assignedTo,
      assignedBy: caller.username,
      status: 'Chờ xử lý',
      cancelReason: null,
      createdAt: now,
      updatedAt: now,
    };
    await this.store.save(assignment);
    await this.audit.append({
      actor: caller.username,
      role: caller.roles[0] ?? '',
      action: 'assignment.created',
      // Audit log dùng chung trường orderId cho mã thực thể nghiệp vụ.
      orderId,
      from: null,
      to: 'Chờ xử lý',
      detail: `Phân đơn ${kind === 'telesale' ? 'gọi điện' : 'kho'} ${assignment.id} cho ${assignedTo}.`,
      at: now,
    });
    return copyAssignment(assignment);
  }

  async get(id: string): Promise<Assignment> {
    const assignment = await this.store.findById(id);
    if (!assignment) {
      throw new NotFoundException(`Không tìm thấy phân đơn ${id}.`);
    }
    return copyAssignment(assignment);
  }

  async list(
    filters: {
      orderId?: string;
      assignedTo?: string;
      kind?: AssignmentKind;
      status?: AssignmentStatus;
    } = {},
  ): Promise<Assignment[]> {
    const assignments = await this.store.list();
    return assignments.filter(
      (item) =>
        (filters.orderId === undefined ||
          item.orderId === filters.orderId) &&
        (filters.assignedTo === undefined ||
          item.assignedTo === filters.assignedTo) &&
        (filters.kind === undefined || item.kind === filters.kind) &&
        (filters.status === undefined || item.status === filters.status),
    );
  }

  async start(
    id: string,
    caller: Caller,
    // Thời điểm ghi cho bản ghi: chỉ đường seed lịch sử dùng để lùi
    // thời gian, vắng thì lấy thời điểm hiện tại.
    opts?: { at?: string },
  ): Promise<Assignment> {
    const assignment = await this.get(id);
    // Tính lý do từ chối vào biến trước rồi mới từ chối 1 lần: TypeScript
    // không thu hẹp kiểu sau khi gọi hàm mũi tên gắn nhãn : never, nên
    // không viết kiểm tra nối tiếp nhau rồi gọi deny() trong từng nhánh.
    let denyMessage: string | null = null;
    if (assignment.status !== 'Chờ xử lý') {
      denyMessage = `Phân đơn ${id} đang ở trạng thái "${assignment.status}", chỉ bắt đầu xử lý khi phân đơn ở "Chờ xử lý".`;
    } else if (
      caller.username !== assignment.assignedTo &&
      !caller.roles.includes(DISPATCHER_ROLE)
    ) {
      denyMessage = `Bắt đầu phân đơn ${id} chỉ dành cho ${assignment.assignedTo} hoặc vai ${DISPATCHER_ROLE}.`;
    }
    if (denyMessage) {
      await this.denyTransition(assignment, 'Đang xử lý', caller, denyMessage);
    }
    const now = opts?.at ?? new Date().toISOString();
    await this.syncWarehouseOrder(assignment, 'Đang đóng gói', caller, now);
    assignment.status = 'Đang xử lý';
    assignment.updatedAt = now;
    await this.store.save(assignment);
    await this.audit.append({
      actor: caller.username,
      role: caller.roles[0] ?? '',
      action: 'assignment.started',
      orderId: assignment.orderId,
      from: 'Chờ xử lý',
      to: 'Đang xử lý',
      detail: `Phân đơn ${id} cho đơn ${assignment.orderId} bắt đầu xử lý.`,
      at: now,
    });
    // Bắt đầu gọi thì nhân viên CSKH sang trạng thái 'Đang gọi' (chỉ
    // phân đơn telesale do chính CSKH bắt đầu; phân đơn kho và Điều phối
    // viên bắt đầu hộ không đổi trạng thái nhận cuộc gọi).
    if (
      assignment.kind === 'telesale' &&
      caller.roles.includes(CSKH_ROLE) &&
      this.agentStatus
    ) {
      await this.agentStatus.markCalling(caller.username, caller);
    }
    return copyAssignment(assignment);
  }

  async complete(id: string, caller: Caller): Promise<Assignment> {
    const assignment = await this.get(id);
    // Hoàn thành trực tiếp chỉ dành cho phân đơn kho: phân đơn telesale
    // hoàn thành bằng cách ghi nhật ký cuộc gọi, nên báo 400 (không ghi
    // audit, giống lỗi kiểm tra đầu vào khác).
    if (assignment.kind !== 'warehouse') {
      throw new BadRequestException(
        'Phân đơn gọi điện hoàn thành bằng cách ghi nhật ký cuộc gọi, không hoàn thành trực tiếp.',
      );
    }
    let denyMessage: string | null = null;
    if (assignment.status !== 'Đang xử lý') {
      denyMessage = `Phân đơn ${id} đang ở trạng thái "${assignment.status}", chỉ hoàn thành khi phân đơn ở "Đang xử lý".`;
    } else if (
      caller.username !== assignment.assignedTo &&
      !caller.roles.includes(DISPATCHER_ROLE)
    ) {
      denyMessage = `Hoàn thành phân đơn ${id} chỉ dành cho ${assignment.assignedTo} hoặc vai ${DISPATCHER_ROLE}.`;
    }
    if (denyMessage) {
      await this.denyTransition(assignment, 'Hoàn thành', caller, denyMessage);
    }
    const now = new Date().toISOString();
    await this.syncWarehouseOrder(assignment, 'Chờ điều xe', caller);
    assignment.status = 'Hoàn thành';
    assignment.updatedAt = now;
    await this.store.save(assignment);
    await this.audit.append({
      actor: caller.username,
      role: caller.roles[0] ?? '',
      action: 'assignment.completed',
      orderId: assignment.orderId,
      from: 'Đang xử lý',
      to: 'Hoàn thành',
      detail: `Phân đơn ${id} cho đơn ${assignment.orderId} đã hoàn thành.`,
    });
    return copyAssignment(assignment);
  }

  async cancel(
    id: string,
    input: CancelAssignmentInput,
    caller: Caller,
  ): Promise<Assignment> {
    const reason = requireNonEmpty(
      input.reason,
      'Hủy phân đơn cần có lý do.',
    ).trim();
    const assignment = await this.get(id);
    let denyMessage: string | null = null;
    if (!ACTIVE_STATUSES.includes(assignment.status)) {
      denyMessage = `Phân đơn ${id} đang ở trạng thái "${assignment.status}", chỉ hủy khi phân đơn còn đang xử lý.`;
    } else if (!caller.roles.includes(DISPATCHER_ROLE)) {
      denyMessage = `Hủy phân đơn cần vai ${DISPATCHER_ROLE}.`;
    }
    if (denyMessage) {
      await this.denyTransition(assignment, 'Đã hủy', caller, denyMessage);
    }
    const now = new Date().toISOString();
    const from = assignment.status;
    assignment.status = 'Đã hủy';
    assignment.cancelReason = reason;
    assignment.updatedAt = now;
    await this.store.save(assignment);
    await this.audit.append({
      actor: caller.username,
      role: caller.roles[0] ?? '',
      action: 'assignment.cancelled',
      orderId: assignment.orderId,
      from,
      to: 'Đã hủy',
      detail: `Lý do hủy: ${reason}.`,
    });
    return copyAssignment(assignment);
  }

  private async syncWarehouseOrder(
    assignment: Assignment,
    to: 'Đang đóng gói' | 'Chờ điều xe',
    caller: Caller,
    at?: string,
  ): Promise<void> {
    if (assignment.kind !== 'warehouse') {
      return;
    }
    // Chỉ nhân viên kho mới được chuyển trạng thái đơn theo order-flow.
    // Điều phối viên vẫn có thể bắt đầu/hoàn thành phân đơn (quyền cũ),
    // nhưng không tự chuyển trạng thái đơn thay kho.
    if (!caller.roles.includes(WAREHOUSE_ROLE)) {
      return;
    }
    const order = await this.orders.findOne(assignment.orderId);
    const from = to === 'Đang đóng gói' ? 'Chờ kho' : 'Đang đóng gói';
    if (order.state === to) {
      return;
    }
    // Phân đơn có thể được tạo sớm ở trạng thái trước kho (test/legacy);
    // chỉ đồng bộ khi đơn đã đúng bước, tránh chặn luồng cũ.
    if (order.state !== from) {
      return;
    }
    await this.orders.transition(
      assignment.orderId,
      { to },
      caller,
      at === undefined ? undefined : { at },
    );
  }

  private async denyTransition(
    assignment: Assignment,
    to: AssignmentStatus,
    caller: Caller,
    message: string,
  ): Promise<never> {
    await this.audit.append({
      actor: caller.username,
      role: caller.roles[0] ?? '',
      action: 'assignment.transition.denied',
      orderId: assignment.orderId,
      from: assignment.status,
      to,
      detail: message,
    });
    throw new ConflictException(message);
  }
}

// Nhật ký cuộc gọi: nhân viên CSKH ghi lại kết quả gọi cho đơn được phân
// telesale. Ghi nhật ký xong thì phân đơn đó tự sang "Hoàn thành" (2 bước
// nối tiếp, không chung 1 giao dịch, cùng loại hạn chế đã biết của các mô
// đun khác: lưu nhật ký rồi mới đổi trạng thái phân đơn).
@Injectable()
export class CallLogsService implements OnModuleInit {
  private nextNumber = 1001;

  constructor(
    private readonly orders: OrdersService,
    private readonly audit: AuditService,
    private readonly approvals: ApprovalService,
    @Optional()
    @Inject(ASSIGNMENT_STORE)
    private readonly assignments: AssignmentStore = new InMemoryAssignmentStore(),
    @Optional()
    @Inject(CALL_LOG_STORE)
    private readonly store: CallLogStore = new InMemoryCallLogStore(),
    @Optional()
    private readonly agentStatus?: CskhAgentStatusService | null,
  ) {}

  // Tiếp tục số thứ tự từ kho: đã có CG-1001 thì nhật ký mới là CG-1002,
  // không quay về CG-1001 sau khi khởi động lại.
  async onModuleInit(): Promise<void> {
    const logs = await this.store.list();
    this.nextNumber = computeNextNumber(
      logs.map((log) => log.id),
      'CG',
    );
  }

  // Kiểm tra tính khả thi của điều chỉnh đơn TRƯỚC khi ghi gì cả, để điều
  // chỉnh không áp dụng được thì trả 400/409 ngay, không lưu nhật ký nửa
  // vời. Trả về chi tiết đã chuẩn hóa để lưu và áp dụng (mốc giao mới
  // chuẩn hóa ISO). 'none' và 3 action chỉ ghi nhận không cần kiểm gì thêm.
  private validateOrderAction(
    order: Order,
    action: CallOrderAction,
    detail: string | null,
  ): { action: CallOrderAction; detail: string | null } {
    if (action === 'none') {
      return { action: 'none', detail: null };
    }
    if (
      action === 'confirm-address' ||
      action === 'confirm-delivery' ||
      action === 'confirm-cod'
    ) {
      return { action, detail: null };
    }
    if (action === 'update-address') {
      if (detail === null) {
        throw new BadRequestException(
          'Đổi địa chỉ qua cuộc gọi cần có địa chỉ thô mới.',
        );
      }
      if (!UPDATE_ADDRESS_ALLOWED_STATES.includes(order.state)) {
        throw new ConflictException(
          `Đơn ${order.id} đang ở trạng thái "${order.state}", chỉ đổi được địa chỉ qua cuộc gọi khi đơn ở "Mới tạo", "Đã kiểm tra" hoặc "Chờ kho". Nhờ Điều phối viên sửa địa chỉ tay cho đơn này.`,
        );
      }
      return { action, detail };
    }
    if (action === 'cancel-order') {
      if (detail === null) {
        throw new BadRequestException('Hủy đơn qua cuộc gọi cần có lý do hủy.');
      }
      if (!CANCELLABLE_STATES.includes(order.state)) {
        throw new ConflictException(
          `Đơn ${order.id} đang ở trạng thái "${order.state}", chỉ hủy được từ "Mới tạo" hoặc "Đã kiểm tra".`,
        );
      }
      // Vai không kiểm ở đây: Điều phối viên hủy trực tiếp, CSKH ghi
      // nhận yêu cầu hủy để duyệt (xem bước áp dụng bên dưới).
      return { action, detail };
    }
    // reschedule-delivery: mốc giao mới phải là chuỗi ngày giờ hợp lệ và
    // ở tương lai; đơn đã đi giao/giao xong/đã đóng thì không hẹn lại.
    if (detail === null) {
      throw new BadRequestException(
        'Hẹn giờ giao khác cần có mốc giao mới.',
      );
    }
    const parsed = new Date(detail);
    if (Number.isNaN(parsed.getTime())) {
      throw new BadRequestException(
        `Mốc giao mới "${detail}" không đúng định dạng ngày giờ.`,
      );
    }
    if (parsed.getTime() <= Date.now()) {
      throw new BadRequestException('Mốc giao mới phải ở tương lai.');
    }
    if (RESCHEDULE_BLOCKED_STATES.includes(order.state)) {
      throw new ConflictException(
        `Đơn ${order.id} đang ở trạng thái "${order.state}", không hẹn lại giờ giao được.`,
      );
    }
    return { action, detail: parsed.toISOString() };
  }

  async create(
    input: CreateCallLogInput,
    caller: Caller,
  ): Promise<CreateCallLogResult> {
    const assignmentId = requireNonEmpty(
      input.assignmentId,
      'Ghi nhật ký cuộc gọi cần có mã phân đơn.',
    ).trim();
    if (!isCallResult(input.result)) {
      throw new BadRequestException(
        'Kết quả cuộc gọi chỉ là "Thành công", "Thất bại", "Không nghe máy" hoặc "Hẹn gọi lại".',
      );
    }
    if (
      typeof input.durationSeconds !== 'number' ||
      !Number.isFinite(input.durationSeconds) ||
      input.durationSeconds < 0
    ) {
      throw new BadRequestException(
        'Thời lượng cuộc gọi phải là số giây không âm.',
      );
    }
    let note: string | null = null;
    if (input.note !== undefined) {
      if (typeof input.note !== 'string') {
        throw new BadRequestException('Ghi chú cuộc gọi phải là chuỗi.');
      }
      note = input.note.trim() === '' ? null : input.note.trim();
    }
    // Điều chỉnh đơn: vắng thì 'none' (giữ hành vi cũ cho client cũ);
    // giá trị lạ thì 400. Chi tiết rỗng/toàn khoảng trắng về null.
    const orderAction: CallOrderAction =
      input.orderAction === undefined ? 'none' : input.orderAction;
    if (!isCallOrderAction(orderAction)) {
      throw new BadRequestException(
        'Điều chỉnh đơn chỉ là "none", "confirm-address", "update-address", "cancel-order", "confirm-delivery", "reschedule-delivery" hoặc "confirm-cod".',
      );
    }
    let orderActionDetail: string | null = null;
    if (
      input.orderActionDetail !== undefined &&
      input.orderActionDetail !== null
    ) {
      if (typeof input.orderActionDetail !== 'string') {
        throw new BadRequestException('Chi tiết điều chỉnh đơn phải là chuỗi.');
      }
      orderActionDetail =
        input.orderActionDetail.trim() === ''
          ? null
          : input.orderActionDetail.trim();
    }
    if (!caller.roles.includes(CSKH_ROLE)) {
      // Lỗi lúc tạo không ghi audit, giống tạo phân đơn sai vai: chỉ ghi
      // audit khi nhật ký đã được tạo thật.
      throw new ConflictException(`Ghi nhật ký cuộc gọi cần vai ${CSKH_ROLE}.`);
    }
    // Phân đơn không tồn tại thì báo 404, không ghi audit.
    const assignment = await this.assignments.findById(assignmentId);
    if (!assignment) {
      throw new NotFoundException(`Không tìm thấy phân đơn ${assignmentId}.`);
    }
    // Phân đơn kho không ghi nhật ký cuộc gọi: báo 400, không ghi audit.
    if (assignment.kind !== 'telesale') {
      throw new BadRequestException(
        'Chỉ phân đơn gọi điện mới ghi nhật ký cuộc gọi.',
      );
    }
    let denyMessage: string | null = null;
    if (assignment.status !== 'Đang xử lý') {
      denyMessage = `Phân đơn ${assignmentId} đang ở trạng thái "${assignment.status}", chỉ ghi nhật ký cuộc gọi khi phân đơn ở "Đang xử lý".`;
    } else if (caller.username !== assignment.assignedTo) {
      denyMessage = `Ghi nhật ký cuộc gọi cho phân đơn ${assignmentId} chỉ dành cho ${assignment.assignedTo}.`;
    }
    if (denyMessage) {
      await this.audit.append({
        actor: caller.username,
        role: caller.roles[0] ?? '',
        action: 'call-log.transition.denied',
        orderId: assignment.orderId,
        from: assignment.status,
        to: 'Hoàn thành',
        detail: denyMessage,
      });
      throw new ConflictException(denyMessage);
    }
    // Điều chỉnh đơn phải khả thi thì mới ghi nhật ký: đơn phải có thật,
    // trạng thái cho phép, đủ trường bắt buộc. Kiểm tra ở đây, trước khi
    // lưu gì, để không có nhật ký nửa vời.
    const order = await this.orders.findOne(assignment.orderId);
    const adjustment = this.validateOrderAction(
      order,
      orderAction,
      orderActionDetail,
    );
    const now = new Date().toISOString();
    const log: CallLog = {
      id: `CG-${String(this.nextNumber++).padStart(4, '0')}`,
      assignmentId,
      orderId: assignment.orderId,
      caller: caller.username,
      result: input.result,
      durationSeconds: input.durationSeconds,
      note,
      orderAction: adjustment.action,
      orderActionDetail: adjustment.detail,
      cancelApprovalId: null,
      createdAt: now,
    };
    await this.store.save(log);
    // Áp dụng điều chỉnh qua đường có sẵn của OrdersService (update /
    // transition), không tự sửa DB hay vòng qua guard. 3 action chỉ ghi
    // nhận thì không chạm vào đơn.
    let adjustmentAudit: {
      action: string;
      from: string | null;
      to: string | null;
      detail: string;
    } | null = null;
    // Yêu cầu phê duyệt hủy tạo kèm khi CSKH ghi hủy (không hủy trực
    // tiếp được): null khi hủy trực tiếp hoặc action khác.
    let cancelApproval: Approval | null = null;
    if (adjustment.action === 'update-address') {
      const newRaw = adjustment.detail as string;
      // Audit không lưu số nhà/tên đường đầy đủ; chỉ giữ phần địa chỉ đã
      // ẩn để vẫn đối soát được mà không làm lộ PII trong nhật ký.
      const oldAddress = maskAddressText(formatOrderAddress(order));
      const newAddress = maskAddressText(newRaw);
      await this.orders.update(
        order.id,
        { address: { raw: newRaw } },
        caller,
      );
      adjustmentAudit = {
        action: 'call-log.order-address-updated',
        from: oldAddress,
        to: newAddress,
        detail: `Địa chỉ đổi qua cuộc gọi: "${oldAddress}" -> "${newAddress}"; đơn về tab Chờ tách để tách lại.`,
      };
    } else if (adjustment.action === 'cancel-order') {
      const fromState = order.state;
      const reason = adjustment.detail as string;
      if (caller.roles.includes(DISPATCHER_ROLE)) {
        // Điều phối viên hủy trực tiếp qua chuyển Hủy như trước.
        await this.orders.transition(
          order.id,
          { to: 'Hủy', reason },
          caller,
        );
        adjustmentAudit = {
          action: 'call-log.order-cancelled',
          from: fromState,
          to: 'Hủy',
          detail: `Khách hủy đơn qua điện thoại. Lý do: ${reason}.`,
        };
      } else {
        // CSKH không hủy trực tiếp được (chuyển Hủy cần vai Điều phối
        // viên): ghi nhận yêu cầu hủy để Quản lý/Quản trị viên duyệt
        // theo luật phê duyệt hiện có; Điều phối viên thực thi sau khi
        // duyệt bằng đường hủy theo yêu cầu đã duyệt. Đơn chưa hủy lúc
        // này. Lý do kèm tham chiếu nhật ký cuộc gọi để Hàng đợi duyệt
        // hiện được cuộc gọi nào đã ghi nhận yêu cầu.
        cancelApproval = await this.approvals.request(
          {
            type: 'order.cancel-request',
            subjectId: order.id,
            reason: `${reason} (Cuộc gọi ${log.id})`,
          },
          caller,
        );
        // Lưu mã yêu cầu vào nhật ký để lịch sử hiện đúng sau khi tải
        // lại trang, không chỉ trong phiên ghi (save là upsert nên ghi
        // đè được hàng vừa lưu ở trên).
        log.cancelApprovalId = cancelApproval.id;
        await this.store.save(log);
        adjustmentAudit = {
          action: 'call-log.cancel-requested',
          from: fromState,
          to: fromState,
          detail: `Khách xin hủy đơn qua điện thoại; đã gửi yêu cầu hủy ${cancelApproval.id} chờ duyệt. Lý do: ${reason}.`,
        };
      }
    } else if (adjustment.action === 'reschedule-delivery') {
      const oldDeadline = order.deadline;
      const newDeadline = adjustment.detail as string;
      await this.orders.update(
        order.id,
        { deadline: newDeadline },
        caller,
      );
      adjustmentAudit = {
        action: 'call-log.order-deadline-updated',
        from: oldDeadline ?? 'không có',
        to: newDeadline,
        detail: 'Mốc giao hẹn đổi qua cuộc gọi.',
      };
    } else if (adjustment.action === 'confirm-address') {
      adjustmentAudit = {
        action: 'call-log.address-confirmed',
        from: order.state,
        to: order.state,
        detail: 'Khách xác nhận địa chỉ đúng qua điện thoại.',
      };
    } else if (adjustment.action === 'confirm-delivery') {
      adjustmentAudit = {
        action: 'call-log.delivery-confirmed',
        from: order.state,
        to: order.state,
        detail: 'Khách xác nhận nhận hàng đúng hẹn qua điện thoại.',
      };
    } else if (adjustment.action === 'confirm-cod') {
      adjustmentAudit = {
        action: 'call-log.cod-confirmed',
        from: order.state,
        to: order.state,
        detail: 'Khách xác nhận thanh toán COD qua điện thoại.',
      };
    }
    assignment.status = 'Hoàn thành';
    assignment.updatedAt = now;
    await this.assignments.save(assignment);
    await this.audit.append({
      actor: caller.username,
      role: caller.roles[0] ?? '',
      action: 'call-log.created',
      orderId: assignment.orderId,
      from: 'Đang xử lý',
      to: 'Hoàn thành',
      detail:
        `Nhật ký ${log.id} cho phân đơn ${assignmentId}: ${input.result}, ${input.durationSeconds} giây.` +
        (note ? ` Ghi chú: ${note}.` : ''),
    });
    await this.audit.append({
      actor: caller.username,
      role: caller.roles[0] ?? '',
      action: 'assignment.completed',
      orderId: assignment.orderId,
      from: 'Đang xử lý',
      to: 'Hoàn thành',
      detail: `Phân đơn ${assignmentId} hoàn thành qua nhật ký cuộc gọi ${log.id}.`,
    });
    if (adjustmentAudit !== null) {
      await this.audit.append({
        actor: caller.username,
        role: caller.roles[0] ?? '',
        action: adjustmentAudit.action,
        orderId: assignment.orderId,
        from: adjustmentAudit.from,
        to: adjustmentAudit.to,
        detail: adjustmentAudit.detail,
      });
    }
    // Gọi xong thì đơn rời khỏi hàng chờ CSKH, trừ khi kết quả là 'Hẹn
    // gọi lại' thì giữ cờ để đơn ở lại Chờ chia cho lần gọi sau.
    if (input.result !== 'Hẹn gọi lại') {
      await this.orders.clearCskhRoute(assignment.orderId, caller);
    }
    // Ghi nhật ký xong thì trạng thái từ 'Đang gọi' về 'Sẵn sàng' để
    // nhận cuộc tiếp theo (chỉ đổi khi đang là 'Đang gọi', không đụng
    // 'Tạm dừng').
    if (this.agentStatus) {
      await this.agentStatus.returnToReady(caller.username, caller);
    }
    return {
      log: copyCallLog(log),
      orderAdjustment:
        adjustment.action === 'none'
          ? null
          : { action: adjustment.action, detail: adjustment.detail },
      cancelApproval,
    };
  }

  async list(
    filters: {
      orderId?: string;
      caller?: string;
      assignmentId?: string;
    } = {},
  ): Promise<CallLog[]> {
    const logs = await this.store.list();
    return logs.filter(
      (log) =>
        (filters.orderId === undefined ||
          log.orderId === filters.orderId) &&
        (filters.caller === undefined || log.caller === filters.caller) &&
        (filters.assignmentId === undefined ||
          log.assignmentId === filters.assignmentId),
    );
  }
}
