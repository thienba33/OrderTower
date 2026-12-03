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
import { AssignmentsService } from '../assignments/assignment.service';
import { AuditService } from '../audit/audit.service';
import type { Caller } from '../auth/auth.types';
import { OrdersService } from '../orders/orders.service';
import type { Order } from '../orders/orders.types';
import {
  InMemoryProposalStore,
  InMemoryWaveRequestStore,
  PROPOSAL_STORE,
  WAVE_REQUEST_STORE,
} from './assignment.store';
import type {
  AiAssignmentProposal,
  ProposalItem,
  ProposalSkipped,
  ProposalStore,
  WaveRequest,
  WaveRequestStore,
} from './assignment.types';

const DISPATCHER_ROLE = 'Điều phối viên';
const WAREHOUSE_ROLE = 'Nhân viên kho';

// Tài khoản nhân viên kho demo để xét chia, cùng danh sách với web
// (distribution-types.ts). Tài khoản khác từng nhận phân đơn kho cũng
// được xét chia, giống cách lấy staffList ở màn Phân phối đơn.
const DEMO_WAREHOUSE_ACCOUNTS = [
  'demo.warehouse-staff',
  'demo.warehouse-staff-2',
  'demo.warehouse-staff-3',
  'demo.warehouse-staff-4',
  'demo.warehouse-staff-5',
];

// Ngưỡng vượt tải: 30 phân đơn kho đang hoạt động/người (OVERLOAD_STANDARD
// ở distribution-types.ts). Điểm phê duyệt "phân đơn vượt tải" trong plan.
const OVERLOAD_STANDARD = 30;

const ACTIVE_ASSIGNMENT_STATUSES = ['Chờ xử lý', 'Đang xử lý'];

// Trạng thái đơn được xét chia: đơn chờ kho, và đơn đang đóng gói nhưng
// chưa có ai đảm nhận (đơn seed hoặc đơn kho chuyển trạng thái tay mà
// không qua phân đơn). Đơn đã có phân đơn kho đang hoạt động thì bị loại
// ở waitingOrders, không xét ở đây.
const CANDIDATE_ORDER_STATES = ['Chờ kho', 'Đang đóng gói'];

export interface ProposeWarehouseInput {
  orderIds?: string[];
  exclude?: string[];
}

export interface DecideProposalInput {
  decision: 'approved' | 'rejected';
  reason?: string;
  // Danh sách sau khi người duyệt sửa trong modal (đổi người nhận, bỏ đơn,
  // thêm đơn); không có thì áp dụng đúng như đề xuất.
  items?: { orderId: string; assignedTo: string }[];
}

export interface ReassignWarehouseInput {
  assignedTo: string;
  exclude?: string[];
}

export interface DecideProposalResult {
  proposal: AiAssignmentProposal;
  applied: { orderId: string; assignmentId: string }[];
  failed: { orderId: string; reason: string }[];
  // Mã phê duyệt vượt tải vừa tạo (khi đề xuất chuyển sang Chờ duyệt vượt tải).
  approvalId: string | null;
}

// Lý do đề xuất dạng đợt mới: không còn điểm tải/kinh nghiệm/tốc độ,
// chỉ ghi người nhận đã xong đợt trước và nhận đợt mới theo vòng tròn.
function waveReason(reassign: boolean): string {
  return reassign
    ? 'Đã xong đợt trước, nhận đơn chia lại theo vòng tròn'
    : 'Đã xong đợt trước, nhận đợt mới theo vòng tròn';
}

// Chia đều vòng tròn: đơn xếp theo mốc giao sớm trước, chia lần lượt từng
// đơn cho từng người đủ điều kiện theo vòng tròn để ai cũng nhận số đơn
// ngang nhau; ai chạm 30 đơn đang hoạt động thì bỏ qua ở các vòng sau;
// đơn vượt quá sức nhận thì không có trong kết quả, để lại đợt sau.
function assignRoundRobin(
  orderIds: string[],
  eligible: string[],
  liveActive: Map<string, number>,
): { orderId: string; assignedTo: string }[] {
  const assigned: { orderId: string; assignedTo: string }[] = [];
  if (eligible.length === 0) return assigned;
  let cursor = 0;
  for (const orderId of orderIds) {
    let picked: string | null = null;
    for (let step = 0; step < eligible.length; step++) {
      const name = eligible[(cursor + step) % eligible.length];
      if ((liveActive.get(name) ?? 0) < OVERLOAD_STANDARD) {
        picked = name;
        cursor = (cursor + step + 1) % eligible.length;
        break;
      }
    }
    if (picked === null) break;
    assigned.push({ orderId, assignedTo: picked });
    liveActive.set(picked, (liveActive.get(picked) ?? 0) + 1);
  }
  return assigned;
}

// AI chia đơn kho theo đợt (wave): 1 lần bấm nút = 1 đợt, gồm toàn bộ đơn
// ở Chờ kho hoặc Đang đóng gói mà chưa có phân đơn kho đang hoạt động tại
// thời điểm đó. Chỉ nhân viên đã xong đợt trước (không còn phân đơn kho
// đang hoạt động) mới được xét chia; đơn xếp theo mốc giao hẹn sớm trước,
// đơn không có mốc giao xếp sau cùng; chia lần lượt từng đơn cho từng
// người đủ điều kiện theo vòng tròn để ai cũng nhận số đơn ngang nhau.
@Injectable()
export class WarehouseAssignmentService implements OnModuleInit {
  private nextNumber = 1001;
  private nextWaveRequestNumber = 1001;

  constructor(
    private readonly orders: OrdersService,
    private readonly assignments: AssignmentsService,
    private readonly audit: AuditService,
    private readonly approvals: ApprovalService,
    @Optional()
    @Inject(PROPOSAL_STORE)
    private readonly store: ProposalStore = new InMemoryProposalStore(),
    @Optional()
    @Inject(WAVE_REQUEST_STORE)
    private readonly waveRequests: WaveRequestStore =
      new InMemoryWaveRequestStore(),
  ) {}

  async onModuleInit(): Promise<void> {
    const proposals = await this.store.list();
    const numbers = proposals
      .map((item) => Number(item.id.replace(/^AD-/, '')))
      .filter((n) => Number.isFinite(n));
    if (numbers.length > 0) {
      this.nextNumber = Math.max(...numbers) + 1;
    }
    const waveRequests = await this.waveRequests.list();
    const waveNumbers = waveRequests
      .map((item) => Number(item.id.replace(/^WR-/, '')))
      .filter((n) => Number.isFinite(n));
    if (waveNumbers.length > 0) {
      this.nextWaveRequestNumber = Math.max(...waveNumbers) + 1;
    }
  }

  private nextId(): string {
    return `AD-${String(this.nextNumber++).padStart(4, '0')}`;
  }

  private nextWaveRequestId(): string {
    return `WR-${String(this.nextWaveRequestNumber++).padStart(4, '0')}`;
  }

  private requireDispatcher(caller: Caller): void {
    if (!caller.roles.includes(DISPATCHER_ROLE)) {
      throw new ConflictException(
        `AI chia đơn kho cần vai ${DISPATCHER_ROLE}.`,
      );
    }
  }

  // Danh sách nhân viên xét chia: 5 tài khoản demo kho + các tài khoản từng
  // nhận phân đơn kho, trừ những người trong exclude.
  private async staffList(exclude: string[]): Promise<string[]> {
    const all = await this.assignments.list({ kind: 'warehouse' });
    const others = new Set<string>();
    for (const item of all) {
      if (!DEMO_WAREHOUSE_ACCOUNTS.includes(item.assignedTo)) {
        others.add(item.assignedTo);
      }
    }
    const excluded = new Set(exclude);
    return [...DEMO_WAREHOUSE_ACCOUNTS, ...Array.from(others).sort()].filter(
      (name) => !excluded.has(name),
    );
  }

  // Số phân đơn kho đang hoạt động theo từng nhân viên: để xét đủ điều
  // kiện đợt mới (chỉ người có 0 phân đơn đang hoạt động) và kiểm tra
  // vượt tải.
  private async activeCounts(
    staff: string[],
  ): Promise<Map<string, number>> {
    const all = await this.assignments.list({ kind: 'warehouse' });
    const counts = new Map<string, number>();
    for (const name of staff) {
      counts.set(name, 0);
    }
    for (const item of all) {
      if (!counts.has(item.assignedTo)) continue;
      if (!ACTIVE_ASSIGNMENT_STATUSES.includes(item.status)) continue;
      counts.set(item.assignedTo, (counts.get(item.assignedTo) ?? 0) + 1);
    }
    return counts;
  }

  // Người đủ điều kiện đợt này: không còn phân đơn kho đang hoạt động (đã
  // xong đợt trước). Người đang đóng dở đợt trước thì đợt này không nhận
  // thêm đơn nào, kể cả khi chưa tới ngưỡng vượt tải.
  private async eligibleStaff(exclude: string[]): Promise<string[]> {
    const staff = await this.staffList(exclude);
    const counts = await this.activeCounts(staff);
    return staff.filter((name) => (counts.get(name) ?? 0) === 0);
  }

  // Đơn chờ chia: ở Chờ kho hoặc Đang đóng gói và chưa có phân đơn kho
  // đang hoạt động. Đơn không thỏa thì vào skipped kèm lý do.
  private async waitingOrders(
    orderIds: string[] | undefined,
  ): Promise<{ orders: Order[]; skipped: ProposalSkipped[] }> {
    const allOrders = await this.orders.list();
    const byId = new Map(allOrders.map((order) => [order.id, order]));
    const candidates =
      orderIds === undefined || orderIds.length === 0
        ? allOrders.filter((order) =>
            CANDIDATE_ORDER_STATES.includes(order.state),
          )
        : orderIds
            .map((id) => byId.get(id))
            .filter((order): order is Order => order !== undefined);
    const activeWarehouse = await this.assignments.list({
      kind: 'warehouse',
    });
    const activeOrderIds = new Set(
      activeWarehouse
        .filter((item) => ACTIVE_ASSIGNMENT_STATUSES.includes(item.status))
        .map((item) => item.orderId),
    );
    const orders: Order[] = [];
    const skipped: ProposalSkipped[] = [];
    for (const order of candidates) {
      if (!CANDIDATE_ORDER_STATES.includes(order.state)) {
        skipped.push({
          orderId: order.id,
          reason: `Đơn đang ở trạng thái "${order.state}", không phải "Chờ kho" hoặc "Đang đóng gói".`,
        });
        continue;
      }
      if (activeOrderIds.has(order.id)) {
        skipped.push({
          orderId: order.id,
          reason: 'Đơn đã có phân đơn kho đang xử lý.',
        });
        continue;
      }
      orders.push(order);
    }
    // Mốc giao hẹn sớm trước, đơn không có mốc giao xếp sau cùng.
    orders.sort((a, b) => {
      if (a.deadline === null && b.deadline === null) return 0;
      if (a.deadline === null) return 1;
      if (b.deadline === null) return -1;
      return a.deadline.localeCompare(b.deadline);
    });
    return { orders, skipped };
  }

  // Áp dụng đúng như danh sách sẽ đẩy ai lên từ 30 phân đơn kho đang hoạt
  // động trở lên thì vượt tải.
  private wouldOverload(
    items: { orderId: string; assignedTo: string }[],
    active: Map<string, number>,
  ): boolean {
    const after = new Map<string, number>(active);
    for (const item of items) {
      after.set(item.assignedTo, (after.get(item.assignedTo) ?? 0) + 1);
    }
    for (const count of after.values()) {
      if (count >= OVERLOAD_STANDARD) return true;
    }
    return false;
  }

  async propose(
    input: ProposeWarehouseInput,
    caller: Caller,
  ): Promise<AiAssignmentProposal> {
    this.requireDispatcher(caller);
    const exclude = input.exclude ?? [];
    const eligible = await this.eligibleStaff(exclude);
    const { orders, skipped } = await this.waitingOrders(input.orderIds);
    const counts = await this.activeCounts(eligible);
    // Chia đều vòng tròn cho người đã xong đợt trước; người đủ điều kiện
    // bắt đầu từ 0 đơn đang làm nên số đang làm lúc chia bằng số đơn vừa
    // nhận trong đợt.
    const liveActive = new Map(eligible.map((name) => [name, 0]));
    const assigned = assignRoundRobin(
      orders.map((order) => order.id),
      eligible,
      liveActive,
    );
    const items: ProposalItem[] = assigned.map((item) => ({
      orderId: item.orderId,
      assignedTo: item.assignedTo,
      reason: waveReason(false),
      originalAssignmentId: null,
    }));
    const now = new Date().toISOString();
    const proposal: AiAssignmentProposal = {
      id: this.nextId(),
      kind: 'warehouse',
      status: 'Chờ duyệt',
      items,
      skipped,
      overloaded: this.wouldOverload(items, counts),
      approvalId: null,
      requestedBy: caller.username,
      requestedAt: now,
      decidedBy: null,
      decidedAt: null,
      decisionReason: null,
      appliedAt: null,
      createdAt: now,
      updatedAt: now,
    };
    await this.store.save(proposal);
    await this.audit.append({
      actor: caller.username,
      role: caller.roles[0] ?? '',
      action: 'ai-proposal.created',
      orderId: items[0]?.orderId ?? '',
      from: null,
      to: 'Chờ duyệt',
      detail: `AI đề xuất chia ${items.length} đơn cho ${new Set(items.map((item) => item.assignedTo)).size} nhân viên kho (${proposal.id}).`,
    });
    return JSON.parse(JSON.stringify(proposal));
  }

  async get(id: string): Promise<AiAssignmentProposal> {
    const proposal = await this.store.findById(id);
    if (!proposal) {
      throw new NotFoundException(`Không tìm thấy đề xuất ${id}.`);
    }
    return JSON.parse(JSON.stringify(proposal));
  }

  // Danh sách đề xuất gần đây nhất trước (để điều phối viên mở lại đề
  // xuất đang chờ duyệt vượt tải sau khi Quản lý đã duyệt).
  async list(): Promise<AiAssignmentProposal[]> {
    const proposals = await this.store.list();
    return proposals
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .map((proposal) => JSON.parse(JSON.stringify(proposal)));
  }

  // Nhân viên kho đóng xong đợt thì gửi yêu cầu nhận đợt mới để Điều phối
  // viên biết mà chia đợt tiếp. Chỉ gửi được khi không còn phân đơn kho
  // đang hoạt động; mỗi người tối đa 1 yêu cầu đang chờ.
  async requestWave(caller: Caller): Promise<WaveRequest> {
    if (!caller.roles.includes(WAREHOUSE_ROLE)) {
      throw new ConflictException(
        `Yêu cầu nhận đợt mới chỉ dành cho vai ${WAREHOUSE_ROLE}.`,
      );
    }
    const mine = await this.assignments.list({
      kind: 'warehouse',
      assignedTo: caller.username,
    });
    const hasActive = mine.some((item) =>
      ACTIVE_ASSIGNMENT_STATUSES.includes(item.status),
    );
    if (hasActive) {
      throw new ConflictException(
        'Bạn còn phân đơn đang hoạt động, đóng xong đợt mới yêu cầu nhận đợt mới được.',
      );
    }
    const existing =
      await this.waveRequests.findPendingByUsername(caller.username);
    if (existing !== null) {
      throw new ConflictException(
        'Bạn đã gửi yêu cầu nhận đợt mới, đang chờ Điều phối viên chia đợt.',
      );
    }
    const now = new Date().toISOString();
    const request: WaveRequest = {
      id: this.nextWaveRequestId(),
      username: caller.username,
      status: 'Chờ chia',
      requestedAt: now,
      resolvedAt: null,
      resolvedProposalId: null,
    };
    await this.waveRequests.save(request);
    await this.audit.append({
      actor: caller.username,
      role: caller.roles[0] ?? '',
      action: 'wave-request.created',
      orderId: '',
      from: null,
      to: 'Chờ chia',
      detail: `${caller.username} yêu cầu nhận đợt mới (${request.id}).`,
    });
    return JSON.parse(JSON.stringify(request));
  }

  // Yêu cầu nhận đợt mới đang chờ, mới nhất trước. Điều phối viên thấy
  // tất cả; nhân viên kho chỉ thấy yêu cầu của mình.
  async listWaveRequests(caller: Caller): Promise<WaveRequest[]> {
    const pending = await this.waveRequests.listPending();
    if (caller.roles.includes(DISPATCHER_ROLE)) {
      return pending;
    }
    return pending.filter((item) => item.username === caller.username);
  }

  async decide(
    id: string,
    input: DecideProposalInput,
    caller: Caller,
  ): Promise<DecideProposalResult> {
    this.requireDispatcher(caller);
    const proposal = await this.store.findById(id);
    if (!proposal) {
      throw new NotFoundException(`Không tìm thấy đề xuất ${id}.`);
    }
    if (input.decision !== 'approved' && input.decision !== 'rejected') {
      throw new BadRequestException(
        'Quyết định chỉ là "approved" hoặc "rejected".',
      );
    }
    if (proposal.status === 'Đã áp dụng' || proposal.status === 'Đã từ chối') {
      throw new ConflictException(
        `Đề xuất ${id} đã ở trạng thái "${proposal.status}", không quyết định lại được.`,
      );
    }
    const now = new Date().toISOString();

    if (input.decision === 'rejected') {
      const reason = (input.reason ?? '').trim();
      if (reason === '') {
        throw new BadRequestException(
          'Từ chối đề xuất cần có lý do.',
        );
      }
      proposal.status = 'Đã từ chối';
      proposal.decidedBy = caller.username;
      proposal.decidedAt = now;
      proposal.decisionReason = reason;
      proposal.updatedAt = now;
      await this.store.save(proposal);
      await this.audit.append({
        actor: caller.username,
        role: caller.roles[0] ?? '',
        action: 'ai-proposal.rejected',
        orderId: proposal.items[0]?.orderId ?? '',
        from: 'Chờ duyệt',
        to: 'Đã từ chối',
        detail: `Từ chối đề xuất ${id}: ${reason}`,
      });
      return {
        proposal: JSON.parse(JSON.stringify(proposal)),
        applied: [],
        failed: [],
        approvalId: null,
      };
    }

    // Duyệt: dùng danh sách đã sửa trong modal nếu có, không thì dùng đúng
    // như đề xuất.
    const toApply: { orderId: string; assignedTo: string }[] =
      input.items !== undefined
        ? input.items.map((item) => ({
            orderId: item.orderId,
            assignedTo: item.assignedTo,
          }))
        : proposal.items.map((item) => ({
            orderId: item.orderId,
            assignedTo: item.assignedTo,
          }));

    // Đề xuất đang chờ duyệt vượt tải: kiểm tra phê duyệt đã duyệt chưa.
    // Phê duyệt bị từ chối thì đề xuất về Chờ duyệt để sửa lại cho hết
    // vượt tải; phê duyệt còn chờ thì báo 409.
    if (proposal.status === 'Chờ duyệt vượt tải') {
      if (proposal.approvalId === null) {
        throw new ConflictException(
          `Đề xuất ${id} đang chờ duyệt vượt tải nhưng không có mã phê duyệt.`,
        );
      }
      const approval = await this.approvals.get(proposal.approvalId);
      if (approval.status === 'rejected') {
        proposal.status = 'Chờ duyệt';
        proposal.approvalId = null;
        proposal.updatedAt = now;
        await this.store.save(proposal);
        throw new ConflictException(
          `Phê duyệt vượt tải ${proposal.approvalId} đã bị từ chối, đề xuất ${id} về Chờ duyệt để sửa lại cho hết vượt tải.`,
        );
      }
      if (approval.status !== 'approved') {
        throw new ConflictException(
          `Phê duyệt vượt tải ${proposal.approvalId} đang chờ duyệt, chưa áp dụng được đề xuất ${id}.`,
        );
      }
      await this.approvals.markApplied(proposal.approvalId, caller);
      return this.applyItems(proposal, toApply, caller, now);
    }

    // Đề xuất bình thường: áp dụng đúng như danh sách sẽ đẩy ai lên từ 30
    // thì không áp dụng trực tiếp mà chuyển sang phê duyệt vượt tải.
    const staff = await this.staffList([]);
    const active = await this.activeCounts(staff);
    if (this.wouldOverload(toApply, active)) {
      const overloadedNames = new Set<string>();
      const after = new Map<string, number>(active);
      for (const item of toApply) {
        after.set(item.assignedTo, (after.get(item.assignedTo) ?? 0) + 1);
      }
      for (const [name, count] of after) {
        if (count >= OVERLOAD_STANDARD) {
          overloadedNames.add(`${name} sẽ lên ${count} đơn`);
        }
      }
      const reason = `Áp dụng đề xuất ${id} sẽ vượt tải: ${Array.from(overloadedNames).join(', ')}, vượt chuẩn ${OVERLOAD_STANDARD} đơn/đợt.`;
      const approval = await this.approvals.request(
        {
          type: 'assignment.overload',
          subjectId: id,
          reason,
        },
        caller,
      );
      proposal.status = 'Chờ duyệt vượt tải';
      proposal.approvalId = approval.id;
      proposal.updatedAt = now;
      await this.store.save(proposal);
      await this.audit.append({
        actor: caller.username,
        role: caller.roles[0] ?? '',
        action: 'ai-proposal.overload-requested',
        orderId: proposal.items[0]?.orderId ?? '',
        from: 'Chờ duyệt',
        to: 'Chờ duyệt vượt tải',
        detail: reason,
      });
      return {
        proposal: JSON.parse(JSON.stringify(proposal)),
        applied: [],
        failed: [],
        approvalId: approval.id,
      };
    }

    return this.applyItems(proposal, toApply, caller, now);
  }

  // Áp dụng từng mục độc lập (không chung 1 giao dịch): mục nào lỗi thì
  // ghi vào failed, các mục còn lại vẫn áp dụng. Đề xuất sang Đã áp dụng
  // khi có ít nhất 1 mục áp dụng được.
  private async applyItems(
    proposal: AiAssignmentProposal,
    toApply: { orderId: string; assignedTo: string }[],
    caller: Caller,
    now: string,
  ): Promise<DecideProposalResult> {
    const applied: { orderId: string; assignmentId: string }[] = [];
    const failed: { orderId: string; reason: string }[] = [];
    for (const item of toApply) {
      // Chia lại khi nghỉ: hủy phân đơn cũ trước, rồi mới tạo phân đơn mới.
      const original = proposal.items.find(
        (proposalItem) => proposalItem.orderId === item.orderId,
      );
      if (
        original?.originalAssignmentId !== null &&
        original?.originalAssignmentId !== undefined
      ) {
        try {
          await this.assignments.cancel(original.originalAssignmentId, {
            reason: 'Nhân viên nghỉ đột xuất: chia lại',
          }, caller);
        } catch (error) {
          failed.push({
            orderId: item.orderId,
            reason:
              error instanceof Error
                ? error.message
                : `Không hủy được phân đơn cũ ${original.originalAssignmentId}.`,
          });
          continue;
        }
      }
      try {
        const assignment = await this.assignments.create(
          { orderId: item.orderId, kind: 'warehouse', assignedTo: item.assignedTo },
          caller,
        );
        applied.push({ orderId: item.orderId, assignmentId: assignment.id });
      } catch (error) {
        failed.push({
          orderId: item.orderId,
          reason:
            error instanceof Error
              ? error.message
              : `Không tạo được phân đơn cho đơn ${item.orderId}.`,
        });
      }
    }
    if (applied.length > 0) {
      proposal.status = 'Đã áp dụng';
      proposal.decidedBy = caller.username;
      proposal.decidedAt = now;
      proposal.appliedAt = now;
      proposal.updatedAt = now;
      await this.store.save(proposal);
      await this.audit.append({
        actor: caller.username,
        role: caller.roles[0] ?? '',
        action: 'ai-proposal.applied',
        orderId: applied[0].orderId,
        from: 'Chờ duyệt',
        to: 'Đã áp dụng',
        detail: `Áp dụng đề xuất ${proposal.id}: ${applied.length} phân đơn tạo thành công${failed.length > 0 ? `, ${failed.length} mục lỗi` : ''}.`,
      });
      // Đợt chia áp dụng xong thì yêu cầu nhận đợt mới của những người
      // được gồm trong đợt tự chuyển thành đã xử lý.
      const appliedOrderIds = new Set(
        applied.map((item) => item.orderId),
      );
      const resolvedStaff = [
        ...new Set(
          toApply
            .filter((item) => appliedOrderIds.has(item.orderId))
            .map((item) => item.assignedTo),
        ),
      ];
      for (const username of resolvedStaff) {
        const pending =
          await this.waveRequests.findPendingByUsername(username);
        if (pending !== null) {
          await this.waveRequests.save({
            ...pending,
            status: 'Đã xử lý',
            resolvedAt: now,
            resolvedProposalId: proposal.id,
          });
        }
      }
    }
    return {
      proposal: JSON.parse(JSON.stringify(proposal)),
      applied,
      failed,
      approvalId: proposal.approvalId,
    };
  }

  // Chia lại khi nhân viên nghỉ đột xuất: lấy toàn bộ phân đơn kho đang
  // hoạt động của người nghỉ, chia đều vòng tròn cho nhân viên đã xong đợt
  // trước (loại người nghỉ), trả về đề xuất để duyệt trong cùng modal rồi
  // mới áp dụng. Đơn đang làm dở (Đang đóng gói, phân đơn Đang xử lý) thì
  // trạng thái đơn không lùi: phân đơn mới bắt đầu ở Chờ xử lý, người mới
  // bấm "Bắt đầu xử lý" như bình thường.
  async reassign(
    input: ReassignWarehouseInput,
    caller: Caller,
  ): Promise<AiAssignmentProposal> {
    this.requireDispatcher(caller);
    const exclude = [...(input.exclude ?? []), input.assignedTo];
    const active = await this.assignments.list({
      kind: 'warehouse',
      assignedTo: input.assignedTo,
    });
    const toReassign = active.filter((item) =>
      ACTIVE_ASSIGNMENT_STATUSES.includes(item.status),
    );
    const eligible = await this.eligibleStaff(exclude);
    const counts = await this.activeCounts(eligible);
    // Đơn đang làm dở chia lại trước (mốc giao sớm trước như đợt thường).
    const ordersById = new Map<string, Order>();
    for (const item of toReassign) {
      try {
        const order = await this.orders.findOne(item.orderId);
        ordersById.set(item.orderId, order);
      } catch {
        // Đơn không còn thì bỏ qua, không chặn cả đợt chia lại.
      }
    }
    const sorted = [...toReassign].sort((a, b) => {
      const deadlineA = ordersById.get(a.orderId)?.deadline ?? null;
      const deadlineB = ordersById.get(b.orderId)?.deadline ?? null;
      if (deadlineA === null && deadlineB === null) return 0;
      if (deadlineA === null) return 1;
      if (deadlineB === null) return -1;
      return deadlineA.localeCompare(deadlineB);
    });
    const liveActive = new Map(eligible.map((name) => [name, 0]));
    const assigned = assignRoundRobin(
      sorted.map((item) => item.orderId),
      eligible,
      liveActive,
    );
    const originalByOrder = new Map(
      sorted.map((item) => [item.orderId, item.id]),
    );
    const items: ProposalItem[] = assigned.map((item) => ({
      orderId: item.orderId,
      assignedTo: item.assignedTo,
      reason: waveReason(true),
      originalAssignmentId: originalByOrder.get(item.orderId) ?? null,
    }));
    const now = new Date().toISOString();
    const proposal: AiAssignmentProposal = {
      id: this.nextId(),
      kind: 'warehouse',
      status: 'Chờ duyệt',
      items,
      skipped: [],
      overloaded: this.wouldOverload(items, counts),
      approvalId: null,
      requestedBy: caller.username,
      requestedAt: now,
      decidedBy: null,
      decidedAt: null,
      decisionReason: null,
      appliedAt: null,
      createdAt: now,
      updatedAt: now,
    };
    await this.store.save(proposal);
    await this.audit.append({
      actor: caller.username,
      role: caller.roles[0] ?? '',
      action: 'ai-proposal.created',
      orderId: items[0]?.orderId ?? '',
      from: null,
      to: 'Chờ duyệt',
      detail: `AI đề xuất chia lại ${items.length} đơn của ${input.assignedTo} (nhân viên nghỉ đột xuất) cho ${new Set(items.map((item) => item.assignedTo)).size} nhân viên kho (${proposal.id}).`,
    });
    return JSON.parse(JSON.stringify(proposal));
  }
}
