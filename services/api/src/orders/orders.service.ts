// SPDX-License-Identifier: Apache-2.0
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  forwardRef,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  OnModuleInit,
  Optional,
} from '@nestjs/common';
import {
  AddressService,
  MIN_ADDRESS_TRUST,
} from '../address/address.service';
import { normalizeForMatch } from '../address/address.suggest';
import { GeocodeService } from '../address/geocode.service';
import type { Coordinates } from '../address/geocode.service';
import type {
  AddressEvaluation,
  AddressInput,
} from '../address/address.types';
import { AuditService } from '../audit/audit.service';
import type { Caller } from '../auth/auth.types';
import { ChannelsService } from '../channels/channel.service';
import { isDispatcherOrAbove, isDriverOnly } from '../auth/permissions';
import { CustomersService } from '../customers/customer.service';
import { DriversService } from '../drivers/driver.service';
import { InventoryService } from '../inventory/inventory.service';
import { ApprovalService } from '../approvals/approval.service';
import type { Approval } from '../approvals/approval.types';
import type { Queryable } from '../db/db.types';
import { DbService } from '../db/db.service';
import { computeNextNumber } from '../db/id-counter';
import { IdSequenceService } from '../db/id-sequence';
import { OutboxService } from '../outbox/outbox.service';
import type { Return } from '../returns/return.types';
import { WorkflowInstanceService } from '../workflow/instance.service';
import type { WorkflowInstance } from '../workflow/instance.types';
import { WorkflowTransitionDeniedError } from '../workflow/instance.types';
import { WorkflowCompensationService } from '../workflow/workflow-compensation.service';
import type {
  WorkflowCompensationAction,
  WorkflowCompensationPayload,
} from '../workflow/workflow-compensation.types';
import { WorkflowService } from '../workflow/workflow.service';
import { InMemoryOrderStore, ORDER_STORE } from './orders.store';
import type { OrderStore } from './orders.types';
import {
  ORDER_RESTRICTED_GUARD,
  type OrderRestrictedGuard,
} from './order-restricted-guard';
import {
  ORDER_RETURN_GATE,
  type OrderReturnGate,
} from './order-return-gate';
import {
  ORDER_SHIPMENT_GATE,
  type OrderShipmentGate,
} from './order-shipment-gate';
import type {
  CreateOrderInput,
  Order,
  OrderItem,
  OrderSeedItem,
  TransitionOrderInput,
  UpdateOrderInput,
} from './orders.types';

// Trạng thái đóng: không còn chuyển nào đi ra, mọi thao tác đều bị chặn.
export const CLOSED_STATES = ['Hoàn', 'Hủy'];

// Trạng thái còn sửa được mặt hàng: Mới tạo, Đã kiểm tra, Chờ kho.
// Đơn giữ hàng từ lúc tạo nên sửa mặt hàng sẽ trả phần giữ cũ (đơn giữ
// lại từ đầu lúc đóng gói theo mặt hàng mới); từ "Đang đóng gói" trở đi
// kho đã giữ hàng cho đơn nên mặt hàng bị khóa, chỉ sửa được khách và
// địa chỉ.
const EDITABLE_ITEMS_STATES = ['Mới tạo', 'Đã kiểm tra', 'Chờ kho'];

// Tên tệp seed mặc định. Đổi tệp seed rồi khởi động lại thì đơn mẫu mới có hiệu lực.
const DEFAULT_SEED_FILE = 'orders.seed.json';

// Phường thật thay cho phường giả "Phường Không Có" trong 2 đơn seed lịch
// sử (hist-order-9, hist-order-112): phường này không có thật nên không có
// trong bảng ánh xạ, nhưng tệp seed đã sửa (c4bcf55) đổi sang phường thật.
// Chỉ dùng để sửa dữ liệu cũ trong DB lúc khởi động, cho khớp seed.
const FAKE_WARD_FIX: Record<string, { ward: string; province: string }> = {
  'hist-order-9': { ward: 'Phường Cửa Nam', province: 'Hà Nội' },
  'hist-order-112': { ward: 'Phường Hai Bà Trưng', province: 'Hà Nội' },
};

// Người gọi lúc nạp seed: tài khoản hệ thống "seed". Audit ghi actor là
// seed, vai đầu là Quản trị viên. Cần cả Điều phối viên (chuyển đơn tới
// Đã kiểm tra/Chờ kho) và Nhân viên kho (chuyển tới Đang đóng gói/Chờ điều
// xe) vì chuyển trạng thái kiểm vai theo định nghĩa; chỉ có Quản trị viên
// thì mọi chuyển đều bị từ chối 409.
const SEED_CALLER: Caller = {
  userId: 'seed',
  username: 'seed',
  roles: ['Quản trị viên', 'Điều phối viên', 'Nhân viên kho'],
};

// Đường chuyển hợp lệ tới từng trạng thái đích của đơn mẫu, theo đúng
// 10 chuyển trong order-flow.v1.json. Không seed đơn Đang giao/Đã giao
// vì cần shipment.
const SEED_TARGET_TRANSITIONS: Record<string, string[]> = {
  'Mới tạo': [],
  'Đã kiểm tra': ['Đã kiểm tra'],
  'Chờ kho': ['Đã kiểm tra', 'Chờ kho'],
  'Đang đóng gói': ['Đã kiểm tra', 'Chờ kho', 'Đang đóng gói'],
  'Chờ điều xe': ['Đã kiểm tra', 'Chờ kho', 'Đang đóng gói', 'Chờ điều xe'],
};

function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

// 2 địa chỉ có cùng tỉnh/phường/đường không (bỏ khoảng trắng thừa):
// cùng phần thì tọa độ đã lưu vẫn đúng, không cần geocode lại.
function sameAddressParts(a: AddressInput, b: AddressInput): boolean {
  const norm = (value: string | undefined): string =>
    value === undefined ? '' : value.trim().replace(/\s+/g, ' ');
  return (
    norm(a.province) === norm(b.province) &&
    norm(a.ward) === norm(b.ward) &&
    norm(a.street) === norm(b.street)
  );
}

// Tác dụng kho khi đơn chuyển sang trạng thái đóng (Hủy/Hoàn), dùng
// chung cho đường chuyển thường (applyTransitionInTransaction) và đường
// thực thi ticket (applyTicketDecisionInTransaction, nhánh ticket —
// đường đó KHÔNG đi qua applyTransitionInTransaction mà áp trạng thái
// trực tiếp qua instances.applyExternalDecision, nên khi rebase nhánh
// ticket lên dev có commit này thì gọi chung hàm này sau khi lưu đơn,
// rồi gọi inventory.release / inventory.restockReturned tương ứng trong
// cùng transaction):
// - Hủy trước đóng gói mà đơn có cờ giữ: trả phần giữ, stock không đổi.
// - Hủy sau đóng gói (đơn đang Đang đóng gói / Chờ điều xe / Đang giao):
//   hàng đã trừ khỏi kệ lúc đóng gói nên cộng lại stock.
// - Hoàn (chỉ từ Đã giao): hàng vật lý trả về kho nên cộng lại stock.
// - Hủy đơn đã giao không cộng lại: hàng đang ở tay khách, trả hàng về
//   kho là việc của Hoàn, không phải Hủy.
export function stockEffectForClose(
  from: string,
  to: string,
  alreadyReserved: boolean,
): { release: boolean; restock: boolean } {
  if (to === 'Hủy' && alreadyReserved) {
    return { release: true, restock: false };
  }
  if (to === 'Hoàn' && from === 'Đã giao') {
    return { release: false, restock: true };
  }
  if (
    to === 'Hủy' &&
    (from === 'Đang đóng gói' ||
      from === 'Chờ điều xe' ||
      from === 'Đang giao')
  ) {
    return { release: false, restock: true };
  }
  return { release: false, restock: false };
}

// Lỗi từ chối chuyển trạng thái được ném ra khỏi transaction để service ghi
// audit denial sau khi rollback, không giữ khóa order/instance.
class OrderTransitionDeniedError extends Error {
  constructor(
    public readonly reason: string,
    public readonly from: string,
    public readonly to: string,
  ) {
    super(reason);
    this.name = 'OrderTransitionDeniedError';
  }
}

// Đơn hàng nghiệp vụ: tạo, chuyển trạng thái qua Workflow engine, sửa.
// Trạng thái luồng sống ở workflow instance, đơn chỉ giữ mã instance và đồng
// bộ trạng thái sau mỗi lần chuyển.
@Injectable()
export class OrdersService implements OnModuleInit {
  private readonly logger = new Logger(OrdersService.name);
  private nextNumber = 1001;
  // Số thứ tự riêng cho đơn lịch sử (mã LS-): tách khỏi dãy DH- của đơn
  // tạo tay và đơn demo, để đơn tạo tay đầu tiên sau khi nạp seed lịch sử
  // vẫn là DH-1009. Tính lại lúc khởi động từ id LS- đã lưu, giống dãy DH-.
  private nextHistoricalNumber = 1001;

  // Store là tham số tùy chọn, mặc định bộ nhớ: kiểm thử đơn vị cũ không cần
  // truyền gì thêm. Khi chạy trong NestJS, mô-đun tiêm kho Postgres.
  constructor(
    private readonly workflow: WorkflowService,
    private readonly audit: AuditService,
    private readonly inventory: InventoryService,
    @Inject(forwardRef(() => AddressService))
    private readonly address: AddressService,
    private readonly instances: WorkflowInstanceService,
    private readonly approvals: ApprovalService,
    @Optional()
    @Inject(ORDER_STORE)
    private readonly store: OrderStore = new InMemoryOrderStore(),
    // Cổng đọc shipment tùy chọn: có khi chạy qua mô-đun (ShipmentsModule
    // đăng ký adapter), không có khi dựng service bằng tay trong kiểm thử.
    @Optional()
    @Inject(ORDER_SHIPMENT_GATE)
    private readonly shipmentGate?: OrderShipmentGate,
    // Kênh bán tùy chọn, đặt cuối: có khi chạy qua mô-đun (OrdersModule
    // nhập ChannelsModule), không có khi dựng service bằng tay trong kiểm
    // thử. Khi không có mà đơn kèm channelId thì chặn luôn vì không kiểm
    // tra được kênh thật.
    @Optional()
    private readonly channels?: ChannelsService,
    // Khách hàng tùy chọn, đặt cuối cùng: có khi chạy qua mô-đun
    // (OrdersModule nhập CustomersModule), không có khi dựng service bằng
    // tay trong kiểm thử. Khi không có mà đơn kèm customerId thì chặn luôn
    // vì không kiểm tra được khách thật.
    @Optional()
    private readonly customers?: CustomersService,
    // Cổng đọc trả hàng tùy chọn, đặt sau cùng: có khi chạy qua mô-đun
    // (ReturnsModule đăng ký adapter), không có khi dựng service bằng tay
    // trong kiểm thử. Khi không có mà đóng đơn bằng returnId thì chặn
    // luôn vì không kiểm tra được trả hàng thật.
    @Optional()
    @Inject(ORDER_RETURN_GATE)
    private readonly returnGate?: OrderReturnGate,
    // Tài xế chỉ được đọc đơn có shipment giao cho chính mình; cần tra
    // driver theo username. Optional để test đơn vị cũ dựng service bằng
    // tay không phải sửa.
    @Optional()
    private readonly drivers?: DriversService,
    // Các phụ thuộc hạ tầng đặt cuối, optional để test in-memory cũ không
    // phải sửa. Khi chạy qua NestJS, module cấp DbService/OutboxService/
    // IdSequenceService.
    @Optional()
    private readonly db?: DbService,
    @Optional()
    private readonly outbox?: OutboxService,
    @Optional()
    private readonly idSequence?: IdSequenceService,
    // Cổng chặn khách hạn chế tùy chọn, đặt cuối cùng: có khi chạy qua
    // mô-đun (RestrictedFlagModule đăng ký adapter), không có khi dựng
    // service bằng tay trong kiểm thử. Khi không có thì bỏ qua kiểm tra
    // vì không có mô-đun hạn chế thì cũng không có cờ nào để chặn.
    @Optional()
    @Inject(ORDER_RESTRICTED_GUARD)
    private readonly restrictedGuard?: OrderRestrictedGuard,
    // Geocode tọa độ tùy chọn, đặt cuối cùng: có khi chạy qua mô-đun
    // (AddressModule cấp GeocodeService), không có khi dựng service bằng
    // tay trong kiểm thử. Khi không có thì đơn không có tọa độ.
    @Optional()
    private readonly geocode?: GeocodeService,
    // Hàng đợi bù trừ bền vững của OMS. Optional để test dựng service bằng
    // tay vẫn chạy; khi có, lỗi transaction được ghi lại và retry qua restart.
    @Optional()
    private readonly compensations?: WorkflowCompensationService,
  ) {}

  // Nạp 8 đơn mẫu qua đường dịch vụ thật (create rồi transition hợp lệ
  // tới trạng thái đích) khi bảng đơn còn trống, để demo không cần tạo
  // đơn bằng tay hay chạy lệnh trước. Đơn mẫu đi qua đúng workflow
  // instance, audit và giữ hàng như đơn tạo qua API nên số liệu khớp
  // nhau; bảng đã có dữ liệu thì giữ nguyên, khởi động lại không nạp lại.
  // Thứ tự khởi động của NestJS bảo đảm các mô-đun phụ thuộc đã nạp
  // trước: Workflow (định nghĩa luồng), Inventory (tồn kho cho rào chắn),
  // Channels (kênh K-1001, K-1002, K-1004), Address (danh mục chấm tin cậy).
  async onModuleInit(): Promise<void> {
    // Đọc và kiểm tra seed trước: tệp seed sai vẫn chặn khởi động, dù kho
    // đã có dữ liệu.
    const seed = this.loadSeed();
    const existing = await this.store.list();
    if (existing.length > 0) {
      this.logger.log(
        `Bảng đã có ${existing.length} đơn trong DB, giữ nguyên dữ liệu.`,
      );
    } else {
      for (const item of seed) {
        const created = await this.create(
          {
            idempotencyKey: item.idempotencyKey,
            customer: item.customer,
            ...(item.phone !== undefined ? { phone: item.phone } : {}),
            items: item.items,
            channelId: item.channelId,
            ...(item.address !== undefined
              ? { address: item.address }
              : {}),
            ...(item.deadline !== undefined
              ? { deadline: item.deadline }
              : {}),
          },
          SEED_CALLER,
          // Đơn demo là dữ liệu cũ (xem chú thích skipReserve ở
          // create()): giữ như đơn cũ lúc đóng gói, không giữ lúc tạo.
          { skipReserve: true },
        );
        for (const to of SEED_TARGET_TRANSITIONS[item.targetState]) {
          await this.transition(created.id, { to }, SEED_CALLER);
        }
      }
      this.logger.log(`Đã nạp ${seed.length} đơn mẫu từ tệp seed.`);
    }
    const orders = await this.store.list();
    this.nextNumber = computeNextNumber(
      orders.map((order) => order.id),
      'DH',
    );
    this.nextHistoricalNumber = computeNextNumber(
      orders.map((order) => order.id),
      'LS',
    );
    // Chấm lại tin cậy địa chỉ cho đơn đã có sẵn trong DB, đồng thời đưa
    // dữ liệu cũ về đúng logic mới (xem rescoreAddressTrust): đơn Mới tạo
    // về chuỗi thô (tin cậy null); đơn đã qua xác nhận sửa phường cũ sang
    // phường mới khi sửa được, còn lại chấm lại điểm theo danh mục hiện
    // tại. Đơn tạo bằng phường trước sáp nhập (ví dụ Phường Phạm Đình Hổ,
    // Phường Trần Hưng Đạo) không còn trong danh mục mới, nên ô chọn phường
    // trên màn hình để trống trong khi điểm lưu sẵn vẫn 100. Đơn chỉ có
    // chuỗi thô thì chưa tách, tin cậy null là đúng nên bỏ qua. Chạy
    // idempotent: chỉ ghi lại đơn nào đã đổi.
    await this.rescoreAddressTrust();
  }

  // Chấm lại tin cậy địa chỉ cho mọi đơn đã lưu, theo danh mục hành chính
  // hiện tại, đồng thời đưa dữ liệu cũ về đúng logic mới:
  // (1) Đơn Mới tạo chỉ lưu chuỗi thô, chưa tách, chưa chấm điểm: đơn cũ
  // còn phần đã tách thì gom lại thành chuỗi thô, tin cậy null.
  // (2) Đơn đã qua vòng phân tách (Đã kiểm tra trở đi) không được ở mức rủi
  // ro cao: phường cũ sửa được bằng bảng ánh xạ (không mơ hồ) thì sửa sang
  // phường mới; 2 đơn seed dùng phường giả "Phường Không Có" thì sửa theo
  // tệp seed đã sửa. Phường không sửa được thì giữ điểm thấp để đơn về tab
  // Lỗi phân tách cho người dùng sửa tay.
  // (3) Đơn còn lại chỉ chấm lại điểm theo danh mục hiện tại.
  // Trả về số đơn đã sửa. Chạy idempotent: chỉ ghi lại đơn nào đã đổi.
  async rescoreAddressTrust(): Promise<number> {
    const orders = await this.store.list();
    let fixed = 0;
    for (const order of orders) {
      const address = order.address;
      if (!address) continue;
      const hasParts =
        address.province !== undefined ||
        address.ward !== undefined ||
        address.street !== undefined;
      if (!hasParts) continue;
      let changed = false;
      if (order.state === 'Mới tạo') {
        // (1) Gom phần đã tách thành chuỗi thô, bỏ điểm tin cậy.
        const raw =
          address.raw ??
          [address.street, address.ward, address.district, address.province]
            .filter(
              (part): part is string => part !== undefined && part !== '',
            )
            .join(', ');
        const nextAddress: AddressInput = { raw };
        if (address.splitError) nextAddress.splitError = address.splitError;
        order.address = nextAddress;
        order.addressTrust = null;
        order.addressLevel = null;
        changed = true;
      } else {
        // (2) Sửa phường cũ khi phường không còn trong danh mục (hoặc
        // điểm thấp), rồi (3) chấm lại điểm. Phường cũ + đường đủ 70
        // điểm với thang mới nên không thể chỉ dựa vào điểm thấp để
        // kích hoạt sửa: phường không tra được là dấu hiệu sửa.
        let evaluation = this.address.evaluate(address);
        if (evaluation.trust < MIN_ADDRESS_TRUST || !evaluation.wardKnown) {
          if (this.repairOldWard(order)) {
            changed = true;
            evaluation = this.address.evaluate(order.address!);
          }
        }
        if (
          evaluation.trust !== order.addressTrust ||
          evaluation.level !== order.addressLevel
        ) {
          order.addressTrust = evaluation.trust;
          order.addressLevel = evaluation.level;
          changed = true;
        }
      }
      if (changed) {
        await this.store.save(order);
        fixed += 1;
      }
    }
    if (fixed > 0) {
      this.logger.log(`Đã chấm lại tin cậy địa chỉ cho ${fixed} đơn cũ.`);
    }
    return fixed;
  }

  // Sửa phường cũ của 1 đơn đã qua vòng phân tách khi điểm thấp. Trả true
  // khi đã đổi địa chỉ. Thứ tự: bảng ánh xạ (không mơ hồ) trước, rồi 2 đơn
  // seed dùng phường giả.
  private repairOldWard(order: Order): boolean {
    const address = order.address;
    if (!address || !address.ward || !address.province) return false;
    const mapped = this.address.mapLegacyWard(
      address.ward,
      address.province,
      address.district,
    );
    if (mapped) {
      order.address = {
        ...address,
        ward: mapped.ward,
        province: mapped.province,
      };
      return true;
    }
    if (normalizeForMatch(address.ward) === 'khong co') {
      const fix = FAKE_WARD_FIX[order.idempotencyKey];
      if (fix) {
        order.address = {
          ...address,
          ward: fix.ward,
          province: fix.province,
        };
        return true;
      }
    }
    return false;
  }

  resolveSeedPath(): string {
    if (process.env.ORDERS_SEED_PATH) {
      return process.env.ORDERS_SEED_PATH;
    }
    return join(__dirname, 'data', DEFAULT_SEED_FILE);
  }

  private loadSeed(): OrderSeedItem[] {
    const path = this.resolveSeedPath();
    let raw: string;
    try {
      raw = readFileSync(path, 'utf-8');
    } catch (error) {
      throw new Error(
        `Không đọc được tệp seed đơn tại ${path}: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
    let parsed: unknown;
    try {
      parsed = JSON.parse(raw) as unknown;
    } catch (error) {
      throw new Error(
        `Tệp seed đơn tại ${path} không phải JSON hợp lệ: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
    if (typeof parsed !== 'object' || parsed === null) {
      throw new Error(`Tệp seed đơn tại ${path} không hợp lệ: nội dung phải là 1 object JSON.`);
    }
    const items = (parsed as Record<string, unknown>).items;
    if (!Array.isArray(items) || items.length === 0) {
      throw new Error(`Tệp seed đơn tại ${path} không hợp lệ: items phải là mảng không rỗng.`);
    }
    const seenKeys = new Set<string>();
    for (const item of items as unknown[]) {
      if (typeof item !== 'object' || item === null) {
        throw new Error(`Tệp seed đơn tại ${path} không hợp lệ: mỗi item phải là 1 object.`);
      }
      const entry = item as Record<string, unknown>;
      if (!isNonEmptyString(entry.idempotencyKey)) {
        throw new Error(`Tệp seed đơn tại ${path} không hợp lệ: mỗi item cần idempotencyKey dạng chuỗi.`);
      }
      if (!isNonEmptyString(entry.customer)) {
        throw new Error(`Tệp seed đơn tại ${path} không hợp lệ: mỗi item cần customer dạng chuỗi.`);
      }
      if (!Array.isArray(entry.items) || entry.items.length === 0) {
        throw new Error(`Tệp seed đơn tại ${path} không hợp lệ: items của ${String(entry.idempotencyKey)} phải là mảng không rỗng.`);
      }
      for (const line of entry.items as unknown[]) {
        if (typeof line !== 'object' || line === null) {
          throw new Error(`Tệp seed đơn tại ${path} không hợp lệ: mỗi mặt hàng của ${String(entry.idempotencyKey)} phải là 1 object.`);
        }
        const lineEntry = line as Record<string, unknown>;
        if (!isNonEmptyString(lineEntry.sku)) {
          throw new Error(`Tệp seed đơn tại ${path} không hợp lệ: mỗi mặt hàng của ${String(entry.idempotencyKey)} cần sku dạng chuỗi.`);
        }
        if (
          !Number.isInteger(lineEntry.quantity) ||
          (lineEntry.quantity as number) <= 0
        ) {
          throw new Error(`Tệp seed đơn tại ${path} không hợp lệ: quantity của ${String(lineEntry.sku)} phải là số nguyên dương.`);
        }
      }
      if (
        entry.targetState === undefined ||
        !Object.prototype.hasOwnProperty.call(
          SEED_TARGET_TRANSITIONS,
          entry.targetState as string,
        )
      ) {
        throw new Error(`Tệp seed đơn tại ${path} không hợp lệ: targetState của ${String(entry.idempotencyKey)} phải là 1 trong Mới tạo, Đã kiểm tra, Chờ kho, Đang đóng gói, Chờ điều xe.`);
      }
      if (entry.phone !== undefined && typeof entry.phone !== 'string') {
        throw new Error(`Tệp seed đơn tại ${path} không hợp lệ: phone của ${String(entry.idempotencyKey)} phải là dạng chuỗi khi có.`);
      }
      if (
        typeof entry.channelId !== 'string' ||
        entry.channelId.trim() === ''
      ) {
        throw new Error(`Tệp seed đơn tại ${path} không hợp lệ: channelId của ${String(entry.idempotencyKey)} bắt buộc, phải là chuỗi không rỗng.`);
      }
      if (
        entry.deadline !== undefined &&
        typeof entry.deadline !== 'string'
      ) {
        throw new Error(`Tệp seed đơn tại ${path} không hợp lệ: deadline của ${String(entry.idempotencyKey)} phải là dạng chuỗi khi có.`);
      }
      if (entry.address !== undefined) {
        if (typeof entry.address !== 'object' || entry.address === null) {
          throw new Error(`Tệp seed đơn tại ${path} không hợp lệ: address của ${String(entry.idempotencyKey)} phải là 1 object khi có.`);
        }
        for (const field of ['province', 'district', 'ward', 'street', 'raw'] as const) {
          const value = (entry.address as Record<string, unknown>)[field];
          if (value !== undefined && typeof value !== 'string') {
            throw new Error(`Tệp seed đơn tại ${path} không hợp lệ: address.${field} của ${String(entry.idempotencyKey)} phải là dạng chuỗi khi có.`);
          }
        }
      }
      if (seenKeys.has(entry.idempotencyKey as string)) {
        throw new Error(`Tệp seed đơn tại ${path} không hợp lệ: idempotencyKey ${String(entry.idempotencyKey)} bị trùng.`);
      }
      seenKeys.add(entry.idempotencyKey as string);
    }
    return items as OrderSeedItem[];
  }

  // Chuỗi thô khách ghi (nếu có) thì lưu nguyên văn, chưa tách, chưa
  // chấm điểm (evaluation null -> tin cậy null): đơn nằm ở tab Chờ tách
  // với đúng địa chỉ khách ghi. Bấm Tách / Tách bằng AI mới tách chuỗi
  // này. Địa chỉ đã có cấu trúc thì chấm như cũ và xóa lỗi phân tách đã
  // lưu (nếu có) vì địa chỉ đã được sửa lại. Gửi kèm cả chuỗi thô và
  // phần đã tách (trường hợp AI tách được 1 phần, tin cậy thấp) thì giữ
  // cả hai để còn đối chiếu, chấm điểm theo phần đã tách.
  private resolveAddress(address: AddressInput): {
    stored: AddressInput;
    evaluation: AddressEvaluation | null;
  } {
    const raw = address.raw;
    const { splitError: _ignored, ...parts } = address;
    const hasParts =
      parts.province !== undefined ||
      parts.district !== undefined ||
      parts.ward !== undefined ||
      parts.street !== undefined;
    if (typeof raw === 'string' && raw.trim() !== '') {
      if (hasParts) {
        return {
          stored: { raw: raw.trim(), ...parts },
          evaluation: this.address.evaluate(parts),
        };
      }
      return { stored: { raw: raw.trim() }, evaluation: null };
    }
    return { stored: parts, evaluation: this.address.evaluate(parts) };
  }

  // Lấy tọa độ 1 lần lúc địa chỉ được tách/xác nhận. Chỉ geocode khi
  // địa chỉ đủ 3 phần và danh mục nhận đủ tỉnh/phường/đường; địa chỉ
  // giữ nguyên mà đã có tọa độ thì giữ lại, không gọi lại; địa chỉ đổi
  // mà geocode lỗi thì tọa độ về null (không giữ điểm cũ của địa chỉ
  // khác, vì điểm cũ sẽ thành chấm sai vị trí). Geocode lỗi không chặn
  // lưu địa chỉ: đơn đó vào danh sách chưa có tọa độ, lấy lại bằng
  // script backfill hoặc lần sửa địa chỉ sau.
  private async geocodeAddressOnce(
    previousAddress: AddressInput | undefined,
    previousLatitude: number | null,
    previousLongitude: number | null,
    nextAddress: AddressInput,
    evaluation: AddressEvaluation | null,
  ): Promise<Coordinates | null> {
    if (
      !evaluation ||
      !evaluation.provinceKnown ||
      !evaluation.wardKnown ||
      !evaluation.hasStreet
    ) {
      return null;
    }
    if (
      previousAddress !== undefined &&
      sameAddressParts(previousAddress, nextAddress) &&
      previousLatitude !== null &&
      previousLongitude !== null
    ) {
      return { latitude: previousLatitude, longitude: previousLongitude };
    }
    if (!this.geocode) {
      return null;
    }
    try {
      return await this.geocode.geocode({
        province: nextAddress.province,
        ward: nextAddress.ward,
        street: nextAddress.street,
      });
    } catch (error) {
      this.logger.warn(
        `Geocode lỗi, đơn không có tọa độ: ${error instanceof Error ? error.message : String(error)}`,
      );
      return null;
    }
  }

  async create(
    input: CreateOrderInput,
    caller: Caller,
    // Thời điểm ghi cho bản ghi: chỉ đường seed lịch sử dùng để lùi
    // thời gian, vắng thì lấy thời điểm hiện tại. idPrefix LS- cũng chỉ
    // đường seed lịch sử dùng, để đơn lịch sử mang mã LS-1001 trở đi mà
    // không làm lệch dãy DH- của đơn tạo tay và đơn demo. skipReserve
    // chỉ 2 đường seed dùng: đơn seed là dữ liệu cũ đã có từ trước khi
    // có giữ lúc tạo (tổng lượng đặt của 3 SKU NM-35/NM-RUOC/NM-20 vượt
    // tồn đầu kỳ vì chỉ đơn tới bước đóng gói mới trừ kho), nên chúng
    // giữ như đơn cũ (giữ lúc đóng gói) để số tồn cuối sau seed không
    // đổi; đơn tạo mới sau này luôn giữ lúc tạo.
    opts?: { at?: string; idPrefix?: 'LS'; skipReserve?: boolean },
  ): Promise<Order> {
    if (
      typeof input.idempotencyKey !== 'string' ||
      input.idempotencyKey.trim() === ''
    ) {
      throw new BadRequestException('idempotencyKey là bắt buộc, dạng chuỗi.');
    }
    if (typeof input.customer !== 'string' || input.customer.trim() === '') {
      throw new BadRequestException('customer là bắt buộc, dạng chuỗi.');
    }
    validateItems(input.items);
    // Địa chỉ nhận vào: chuỗi thô khách ghi (Zalo/Facebook/landing page...)
    // thì chỉ lưu nguyên văn, chưa tách, chưa chấm điểm; địa chỉ đã có
    // cấu trúc thì chấm như cũ. Đơn mới nằm ở tab Chờ tách cho tới khi
    // người dùng bấm Tách / Tách bằng AI.
    let storedAddress: AddressInput | undefined;
    let evaluation: AddressEvaluation | null = null;
    if (input.address !== undefined) {
      validateAddress(input.address);
      const resolved = this.resolveAddress(input.address);
      storedAddress = resolved.stored;
      evaluation = resolved.evaluation;
    }
    // Rào chắn: không xác nhận đơn trùng (cùng idempotencyKey).
    const duplicate = await this.store.findByIdempotencyKey(
      input.idempotencyKey,
    );
    if (duplicate) {
      throw new ConflictException(
        `Đơn với idempotencyKey "${input.idempotencyKey}" đã tồn tại (${duplicate.id}).`,
      );
    }
    // SĐT liên hệ giao hàng: trim, rỗng thì null, không kiểm tra định
    // dạng. Mốc giao hẹn: chuỗi Date.parse được thì chuẩn hóa ISO, rỗng
    // thì null, không parse được thì 400. Kiểm tra sau rào chắn trùng
    // idempotencyKey, giống kiểm tra kênh/khách bên dưới.
    const phone = normalizePhone(input.phone);
    const deadline = parseDeadline(input.deadline);
    // Kênh nguồn đơn bắt buộc: đơn mới luôn phải có kênh, không còn đơn
    // không có nguồn. Thiếu/rỗng thì 400; kênh không có thì 404, kênh tạm
    // dừng thì 409, cả 2 đều không ghi audit vì đây là lỗi lúc tạo, giống
    // đơn trùng idempotencyKey.
    if (
      input.channelId === undefined ||
      input.channelId === null ||
      typeof input.channelId !== 'string' ||
      input.channelId.trim() === ''
    ) {
      throw new BadRequestException(
        'Tạo đơn cần có kênh nguồn đơn (channelId).',
      );
    }
    const channelId: string = await this.requireActiveChannel(
      input.channelId.trim(),
    );
    // Khách hàng nhận đơn (nếu có): phải là khách thật. Khách không có
    // thì 404, không ghi audit vì đây là lỗi lúc tạo, giống kênh nguồn.
    let customerId: string | null = null;
    if (input.customerId !== undefined && input.customerId !== null) {
      if (
        typeof input.customerId !== 'string' ||
        input.customerId.trim() === ''
      ) {
        throw new BadRequestException(
          'customerId phải là chuỗi không rỗng khi có.',
        );
      }
      customerId = await this.requireCustomer(input.customerId.trim());
    }
    // Rào chắn: khách đang trong danh sách hạn chế và đạt ngưỡng chặn
    // (từ 7 đơn trở lên, tỷ lệ hoàn hoặc không nhận từ 90%) thì không
    // tạo được đơn mới. 409 như kênh tạm dừng, không ghi audit vì đây là
    // lỗi lúc tạo, giống đơn trùng idempotencyKey.
    if (this.restrictedGuard) {
      const check = await this.restrictedGuard.checkCreate(phone);
      if (check.blocked) {
        throw new ConflictException(
          check.message ??
            'Khách đang trong danh sách hạn chế nên không tạo được đơn mới.',
        );
      }
    }
    // Rào chắn: hết tồn kho thì chặn ngay lúc tạo đơn, đừng để đơn đi
    // tới bước đóng hàng mới báo lỗi. Kiểm tra ở trên so theo khả dụng
    // (stock - reserved) nên đơn tạo sau khi kho đã giữ hết cho đơn
    // khác cũng bị chặn; reserve trong transaction dưới đây khóa hàng
    // rồi kiểm tra lại nên 2 đơn cùng tạo lúc kho chỉ đủ cho 1 thì đơn
    // sau bị chặn ngay lúc tạo. Không ghi audit vì đây là lỗi lúc tạo,
    // giống đơn trùng idempotencyKey. Câu chữ giống hệt guard để nhân
    // viên kho và người tạo đơn thấy cùng 1 lý do.
    const stock = await this.inventory.checkSufficient(input.items);
    if (!stock.sufficient) {
      throw new BadRequestException(
        `Tồn kho không đủ: ${stock.lacking.map((item) => item.reason).join(' ')}`,
      );
    }
    // Tổng tiền do server tính từ giá từng SKU trong kho, client không gửi.
    const total = await this.computeTotal(input.items);
    // Order, instance, audit và outbox nằm trong 1 transaction: lỗi ở bất kỳ
    // bước nào cũng không để lại đơn/instance/audit dở dang. Với workflow
    // HTTP, nếu transaction OMS rollback sau khi core đã tạo instance thì
    // terminate instance để bù trừ (saga-lite).
    let startedInstanceId: string | undefined;
    let created: Order;
    try {
      created = await this.withTransaction(async (client) => {
        // Giữ hàng ngay trong cùng transaction với tạo đơn: reserve chỉ
        // tăng reserved (chưa trừ stock) nên số tồn cuối sau seed không
        // đổi; tạo đơn lỗi (kể cả reserve lỗi vì kho tụt giữa lúc kiểm
        // tra và lúc giữ) thì transaction lăn lại, không để lại hàng đã
        // giữ dở dang. Đường seed bỏ qua bước này (skipReserve) vì đơn
        // seed là dữ liệu cũ, giữ như đơn cũ lúc đóng gói.
        if (opts?.skipReserve !== true) {
          try {
            await this.inventory.reserve(input.items, client);
          } catch (error) {
            const reason =
              error instanceof Error
                ? error.message.replace(/^Không giữ được hàng: /, '')
                : '';
            throw new BadRequestException(`Tồn kho không đủ: ${reason}`);
          }
        }
        const id = await this.nextOrderId(
          opts?.idPrefix === 'LS' ? 'LS' : 'DH',
          client,
        );
        // Mỗi đơn mở 1 workflow instance, trạng thái luồng sống ở instance,
        // đơn chỉ giữ mã instance và đồng bộ trạng thái sau mỗi lần chuyển.
        const instance = await this.instances.start(
          {
            definitionId: 'order-flow',
            businessKey: id,
            context: {
              orderId: id,
              ...(deadline !== null ? { deadline } : {}),
            },
          },
          caller,
          { at: opts?.at, client },
        );
        startedInstanceId = instance.id;
      const now = opts?.at ?? new Date().toISOString();
      const order: Order = {
        id,
        idempotencyKey: input.idempotencyKey,
        customer: input.customer,
        phone,
        items: input.items.map((item) => ({
          sku: item.sku,
          quantity: item.quantity,
        })),
        total,
        deadline,
        channelId,
        customerId,
        address: storedAddress ? { ...storedAddress } : undefined,
        addressTrust: evaluation ? evaluation.trust : null,
        addressLevel: evaluation ? evaluation.level : null,
        // Đơn mới chưa geocode: tọa độ chỉ lấy 1 lần lúc tách/xác nhận
        // địa chỉ (update), không gọi mạng lúc tạo đơn hay nạp seed
        // khởi động; đơn cũ lấy tọa độ bằng script backfill.
        addressLatitude: null,
        addressLongitude: null,
        // Đơn mới chưa chuyển sang hàng chờ CSKH.
        routedToCskhAt: null,
        // Hàng của đơn đã giữ từ lúc tạo (reserve trong transaction ở
        // trên): lúc đóng gói chỉ chuyển giữ thành xuất kho. Đơn seed
        // (skipReserve) không giữ lúc tạo nên cờ false, đóng gói giữ
        // như đơn cũ.
        stockReserved: opts?.skipReserve !== true,
        workflowInstanceId: instance.id,
        state: 'Mới tạo',
        history: [
          {
            from: null,
            to: 'Mới tạo',
            by: caller.username,
            role: caller.roles[0] ?? '',
            at: now,
          },
        ],
        createdAt: now,
        updatedAt: now,
      };
      await this.store.save(order, client);
      await this.audit.append(
        {
          actor: caller.username,
          role: caller.roles[0] ?? '',
          action: 'order.created',
          at: now,
          orderId: order.id,
          from: null,
          to: 'Mới tạo',
          detail: `Khách ${input.customer}, ${input.items.length} mặt hàng.`,
        },
        client,
      );
      await this.outbox?.append(
        {
          type: 'order.created',
          aggregateType: 'order',
          aggregateId: order.id,
          payload: {
            orderId: order.id,
            state: order.state,
            customer: order.customer,
            items: order.items,
            workflowInstanceId: order.workflowInstanceId,
            definitionVersion: instance.definitionVersion,
            deadline: order.deadline,
          },
        },
        client,
      );
        return order;
      });
    } catch (error) {
      if (startedInstanceId && process.env.WORKFLOW_MODE === 'http') {
        const instanceId = startedInstanceId;
        await this.compensateWorkflow(
          'terminate',
          {
            instanceId,
            caller,
            reason: 'OMS order transaction failed; compensate workflow start',
          },
          () =>
            this.instances.terminate(
              instanceId,
              caller,
              'OMS order transaction failed; compensate workflow start',
            ),
        );
      }
      throw error;
    }
    return copyOrder(created);
  }

  async list(
    filters: {
      channelId?: string;
      customerId?: string;
    } = {},
  ): Promise<Order[]> {
    const orders = await this.store.list();
    return orders
      .filter(
        (order) =>
          (filters.channelId === undefined ||
            order.channelId === filters.channelId) &&
          (filters.customerId === undefined ||
            order.customerId === filters.customerId),
      )
      .map(copyOrder);
  }

  async findOne(id: string): Promise<Order> {
    const order = await this.store.findById(id);
    if (!order) {
      throw new NotFoundException(`Không tìm thấy đơn ${id}.`);
    }
    return copyOrder(order);
  }

  // Đọc đơn theo người gọi. Vai nội bộ xem bình thường; tài xế thuần chỉ
  // được xem đơn có shipment do chính mình phụ trách. Khách hàng mô phỏng
  // không dùng endpoint này (đi qua public tracking).
  async findOneForCaller(id: string, caller: Caller): Promise<Order> {
    const order = await this.findOne(id);
    if (!isDriverOnly(caller.roles)) {
      return order;
    }
    const driver = this.drivers
      ? await this.drivers.findByUsername(caller.username)
      : null;
    if (!driver) {
      throw new ForbiddenException(
        `Tài khoản ${caller.username} chưa gắn với hồ sơ tài xế.`,
      );
    }
    const evidence = this.shipmentGate
      ? await this.shipmentGate.findByOrderId(id)
      : [];
    const ownsOrder = evidence.some((item) => item.driverId === driver.id);
    if (!ownsOrder) {
      throw new ForbiddenException(
        `Tài xế ${caller.username} không được xem đơn ${id} vì không có chuyến giao thuộc về mình.`,
      );
    }
    return order;
  }

  // Chuyển trạng thái đơn qua endpoint: kiểm đủ vai theo định nghĩa.
  async transition(
    id: string,
    input: TransitionOrderInput,
    caller: Caller,
    // Thời điểm ghi cho bản ghi: chỉ đường seed lịch sử dùng để lùi
    // thời gian, vắng thì lấy thời điểm hiện tại. skipRestock: chỉ đường
    // seed hoàn hàng dùng để không cộng trả stock (seed là dữ liệu cũ,
    // số tồn cuối đóng băng tính theo luật cũ).
    opts?: { at?: string; skipRestock?: boolean },
  ): Promise<Order> {
    return this.applyTransition(id, input, caller, true, opts);
  }

  // Chuyển trạng thái đơn theo sự kiện shipment. Chỉ ShipmentsService gọi.
  // Vai theo định nghĩa không kiểm ở đây vì vai đã kiểm ở quy tắc shipment
  // (điều xe cần Điều phối viên, giao hàng cần Tài xế, giao thất bại cần
  // 1 trong 2); việc chuyển đơn là hệ quả của sự kiện shipment, người báo
  // cáo ghi vào audit làm actor. Đường chuyển trực tiếp (controller) vẫn
  // kiểm vai đủ. Mọi rào chắn khác (trạng thái đóng, lý do, địa chỉ, tồn
  // kho, bằng chứng shipment) vẫn chạy như đường trực tiếp.
  async transitionForShipment(
    id: string,
    input: TransitionOrderInput,
    caller: Caller,
    // Thời điểm ghi cho bản ghi: chỉ đường seed lịch sử dùng để lùi
    // thời gian, vắng thì lấy thời điểm hiện tại.
    opts?: { at?: string },
  ): Promise<Order> {
    return this.applyTransition(id, input, caller, false, opts);
  }

  // Áp trạng thái theo ticket hủy/hoàn đã duyệt (đường thực thi riêng của
  // ticket, không thêm version workflow mới, không sửa order-flow.json).
  // Khác transition() thường ở 2 điểm: (1) không kiểm vai theo định
  // nghĩa (người áp là Quản lý/Quản trị viên, đã được TicketsService
  // kiểm tra quyền duyệt/áp); (2) không kiểm chuyển theo định nghĩa:
  // "Hủy" được từ mọi trạng thái chưa đóng (workflow chỉ cho hủy từ
  // "Mới tạo"/"Đã kiểm tra"), "Hoàn" chỉ từ "Đã giao". Trạng thái đích
  // và instance workflow đều cập nhật trong cùng 1 transaction qua
  // WorkflowInstanceService.applyExternalDecision, kèm audit đầy đủ
  // (ticket nào, ai áp, lý do) và event order.transitioned như chuyển
  // thường. Trả kho giống chuyển thường theo stockEffectForClose:
  // hủy trước đóng gói chỉ trả phần giữ, hủy sau đóng gói và hoàn
  // hàng thì cộng lại stock, hủy đơn đã giao không cộng lại.
  async applyTicketDecision(
    id: string,
    to: 'Hủy' | 'Hoàn',
    caller: Caller,
    opts: { ticketId: string; reason: string; handling?: string },
  ): Promise<Order> {
    const now = new Date().toISOString();
    try {
      return await this.withTransaction((client) =>
        this.applyTicketDecisionInTransaction(id, to, caller, opts, now, client),
      );
    } catch (error) {
      if (error instanceof OrderTransitionDeniedError) {
        // Transaction đã rollback; ghi audit denial ở giao dịch riêng để
        // bằng chứng không bị mất và không giữ khóa hàng.
        await this.audit.append({
          actor: caller.username,
          role: caller.roles[0] ?? '',
          action: 'order.transition.denied',
          at: now,
          orderId: id,
          from: error.from,
          to: error.to,
          detail: error.reason,
        });
        throw new ConflictException(error.reason);
      }
      throw error;
    }
  }

  private async applyTicketDecisionInTransaction(
    id: string,
    to: 'Hủy' | 'Hoàn',
    caller: Caller,
    opts: { ticketId: string; reason: string; handling?: string },
    now: string,
    client?: Queryable,
  ): Promise<Order> {
    const order = await this.store.findById(id, client, true);
    if (!order) {
      throw new NotFoundException(`Không tìm thấy đơn ${id}.`);
    }
    const deny = (reason: string): never => {
      throw new OrderTransitionDeniedError(reason, order.state, to);
    };
    // Rào chắn: không sửa đơn đã đóng.
    if (CLOSED_STATES.includes(order.state)) {
      deny(
        `Đơn ${id} đã ở trạng thái đóng "${order.state}", không áp được ticket; ticket vẫn mở để xử lý tay.`,
      );
    }
    // Hoàn hàng chỉ có nghĩa khi đơn đã giao xong cho khách.
    if (to === 'Hoàn' && order.state !== 'Đã giao') {
      deny(
        `Hoàn hàng chỉ áp được cho đơn đang ở trạng thái "Đã giao", đơn ${id} đang ở "${order.state}"; ticket vẫn mở để xử lý tay.`,
      );
    }
    const from = order.state;
    // Trả kho như đường chuyển thường: cờ giữ còn thì hủy chỉ trả phần
    // giữ, đơn đã đóng gói thì hủy/hoàn cộng lại stock.
    const alreadyReserved = order.stockReserved === true;
    const { release: releaseReserved, restock: restockStock } =
      stockEffectForClose(from, to, alreadyReserved);
    if (releaseReserved) {
      order.stockReserved = false;
    }
    const updated = await this.instances.applyExternalDecision(
      order.workflowInstanceId,
      to,
      caller,
      {
        reason: opts.reason,
        handling: opts.handling,
        at: now,
        client,
      },
    );
    order.state = updated.currentState;
    order.updatedAt = updated.updatedAt;
    order.history.push({
      from,
      to,
      by: caller.username,
      role: caller.roles[0] ?? '',
      at: now,
      reason: opts.reason,
      ...(opts.handling ? { handling: opts.handling } : {}),
      sourceRef: opts.ticketId,
    });
    await this.store.save(order, client);
    await this.outbox?.append(
      {
        type: 'order.transitioned',
        aggregateType: 'order',
        aggregateId: order.id,
        payload: {
          from,
          to,
          by: caller.username,
          at: now,
          reason: opts.reason,
          ticketId: opts.ticketId,
          stockConsumed: false,
        },
      },
      client,
    );
    if (releaseReserved) {
      await this.inventory.release(order.items, client);
    }
    if (restockStock) {
      await this.inventory.restockReturned(order.items, client);
    }
    return copyOrder(order);
  }

  private async applyTransition(
    id: string,
    input: TransitionOrderInput,
    caller: Caller,
    checkRole: boolean,
    opts?: { at?: string; skipRestock?: boolean },
  ): Promise<Order> {
    if (typeof input.to !== 'string' || input.to.trim() === '') {
      throw new BadRequestException('to là bắt buộc, dạng chuỗi.');
    }
    if (
      input.sourceRef !== undefined &&
      (typeof input.sourceRef !== 'string' ||
        input.sourceRef.trim() === '' ||
        input.sourceRef.length > 80)
    ) {
      throw new BadRequestException(
        'sourceRef phải là chuỗi 1–80 ký tự khi có.',
      );
    }
    const now = opts?.at ?? new Date().toISOString();
    let transitioned:
      | { instanceId: string; from: string; to: string }
      | undefined;
    try {
      return await this.withTransaction((client) =>
        this.applyTransitionInTransaction(
          id,
          input,
          caller,
          checkRole,
          now,
          client,
          (info) => {
            transitioned = info;
          },
          opts,
        ),
      );
    } catch (error) {
      if (transitioned && process.env.WORKFLOW_MODE === 'http') {
        const { instanceId, to } = transitioned;
        await this.compensateWorkflow(
          'revert',
          {
            instanceId,
            expectedTo: to,
            caller,
            reason:
              'OMS order transaction failed; compensate workflow transition',
          },
          () =>
            this.instances.revertTransition(
              instanceId,
              to,
              caller,
              'OMS order transaction failed; compensate workflow transition',
            ),
        );
      }
      if (error instanceof OrderTransitionDeniedError) {
        // Transaction đã rollback; ghi audit denial ở giao dịch riêng để
        // bằng chứng không bị mất và không giữ khóa hàng.
        await this.audit.append({
          actor: caller.username,
          role: caller.roles[0] ?? '',
          action: 'order.transition.denied',
          at: now,
          orderId: id,
          from: error.from,
          to: error.to,
          detail: error.reason,
        });
        throw new ConflictException(error.reason);
      }
      throw error;
    }
  }

  // Ghi compensation vào hàng đợi bền vững để scheduler retry qua restart.
  // Nếu không ghi được (DB lỗi, chưa cấu hình store) thì gọi thẳng như trước
  // để không mất cơ hội bù trừ; lỗi bù trừ chỉ log, không che lỗi gốc.
  private async compensateWorkflow(
    action: WorkflowCompensationAction,
    payload: WorkflowCompensationPayload,
    fallback: () => Promise<unknown>,
  ): Promise<void> {
    if (this.compensations) {
      try {
        await this.compensations.enqueue(action, payload);
        return;
      } catch (error) {
        this.logger.error(
          `Không ghi được compensation ${action} cho workflow ${payload.instanceId}: ${
            error instanceof Error ? error.message : String(error)
          }`,
        );
      }
    }
    await fallback().catch((error: unknown) => {
      this.logger.error(
        `Không bù trừ trực tiếp được workflow ${payload.instanceId}: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
    });
  }

  private async applyTransitionInTransaction(
    id: string,
    input: TransitionOrderInput,
    caller: Caller,
    checkRole: boolean,
    now: string,
    client?: Queryable,
    onTransitioned?: (info: {
      instanceId: string;
      from: string;
      to: string;
    }) => void,
    opts?: { skipRestock?: boolean },
  ): Promise<Order> {
    const order = await this.store.findById(id, client, true);
    if (!order) {
      throw new NotFoundException(`Không tìm thấy đơn ${id}.`);
    }
    const deny = (reason: string): never => {
      throw new OrderTransitionDeniedError(reason, order.state, input.to);
    };
    // Rào chắn: không sửa đơn đã đóng.
    if (CLOSED_STATES.includes(order.state)) {
      deny(
        `Đơn ${id} đã ở trạng thái đóng "${order.state}", không chuyển được nữa.`,
      );
    }
    const instance = await this.instances.findByBusinessKey(
      'order-flow',
      id,
      client,
      true,
    );
    if (!instance) {
      throw new NotFoundException(
        `Không tìm thấy workflow instance của đơn ${id}.`,
      );
    }
    // Kiểm tra chuyển có trong định nghĩa theo bản đã pin của đơn (không
    // truyền roles nên chỉ kiểm tra chuyển có tồn tại, không kiểm tra vai).
    const check = this.workflow.canTransition(
      'order-flow',
      order.state,
      input.to,
      undefined,
      instance.definitionVersion,
    );
    if (!check.allowed) {
      deny(check.reason ?? 'Chuyển trạng thái không được phép.');
    }
    // Rào chắn theo guard trong tệp định nghĩa: lý do bắt buộc, địa chỉ và tồn kho.
    const transition = this.workflow.getTransition(
      'order-flow',
      order.state,
      input.to,
      instance.definitionVersion,
    );
    // Vai kiểm theo bản active đã duyệt, không theo bản đã pin của đơn:
    // quyền mở rộng (ví dụ thêm vai cho 2 chuyển xác nhận địa chỉ ở
    // v3) áp dụng cho cả đơn đang chạy, trong khi trạng thái và rào chắn
    // vẫn theo bản đã pin. Bản active không có chuyển này thì kiểm vai
    // theo bản đã pin. Đường shipment (checkRole = false) vẫn bỏ qua
    // vai như cũ.
    let matchedRole: string | null = null;
    if (checkRole && transition) {
      let roleCheck = this.workflow.canTransition(
        'order-flow',
        order.state,
        input.to,
        caller.roles,
      );
      if (!roleCheck.allowed && roleCheck.requiredRole === null) {
        roleCheck = this.workflow.canTransition(
          'order-flow',
          order.state,
          input.to,
          caller.roles,
          instance.definitionVersion,
        );
      }
      if (!roleCheck.allowed) {
        deny(roleCheck.reason ?? 'Chuyển trạng thái không được phép.');
      }
      matchedRole = roleCheck.requiredRole;
    }
    let consumeStock = false;
    // Đơn đã giữ hàng từ lúc tạo hay chưa: cờ này quyết định đóng gói
    // chuyển giữ thành xuất kho (đơn mới) hay giữ như cũ (đơn cũ), và
    // hủy đơn có trả hàng hay không. Đơn cũ không có cờ về false.
    const alreadyReserved = order.stockReserved === true;
    // Hướng xử lý dùng cho phần còn lại của luồng: chuỗi tự gõ, hoặc
    // suy ra từ trả hàng đã duyệt khi đóng đơn bằng returnId.
    let handling = input.handling;
    if (transition) {
      if (
        input.returnId !== undefined &&
        !isNonEmptyString(input.returnId)
      ) {
        throw new BadRequestException(
          'returnId phải là chuỗi không rỗng khi có.',
        );
      }
      if (
        transition.guard.includes('lý do') &&
        (input.reason === undefined || input.reason.trim() === '')
      ) {
        throw new BadRequestException(
          `Chuyển sang "${input.to}" cần có lý do (guard "${transition.guard}").`,
        );
      }
      if (transition.guard.includes('hướng xử lý')) {
        if (isNonEmptyString(input.returnId)) {
          // Đóng đơn bằng trả hàng đã duyệt: trả hàng thay cho hướng xử
          // lý tự gõ, phần còn lại của luồng dùng hướng xử lý suy ra này.
          const ret = await this.requireApprovedReturn(input.returnId, id);
          handling = `Trả hàng ${ret.id} (${ret.status}): ${ret.reason}`;
        } else if (input.handling === undefined || input.handling.trim() === '') {
          throw new BadRequestException(
            `Chuyển sang "${input.to}" cần có hướng xử lý (guard "${transition.guard}").`,
          );
        }
      } else if (isNonEmptyString(input.returnId)) {
        // returnId chỉ dùng khi đóng đơn; chuyển khác không cần hướng xử
        // lý thì từ chối rõ ràng thay vì lặng lẽ bỏ qua.
        throw new BadRequestException(
          `returnId chỉ dùng khi đóng đơn: chuyển sang "${input.to}" không cần hướng xử lý.`,
        );
      }
      if (transition.guard.includes('địa chỉ')) {
        const addressTrust = order.addressTrust;
        let addressDenial: string | null = null;
        if (addressTrust === null) {
          addressDenial = `Đơn ${id} chưa có địa chỉ, không kiểm tra được mức tin cậy.`;
        } else if (addressTrust < MIN_ADDRESS_TRUST) {
          addressDenial = `Địa chỉ của đơn ${id} chỉ đạt mức tin cậy ${addressTrust} (${order.addressLevel}), chưa đạt tối thiểu ${MIN_ADDRESS_TRUST}.`;
        }
        if (addressDenial !== null) {
          deny(addressDenial);
        }
      }
      if (transition.guard.includes('tồn kho')) {
        if (alreadyReserved) {
          // Đơn đã giữ hàng từ lúc tạo: khả dụng (stock - reserved)
          // đang tính cả phần giữ của chính đơn này nên kiểm lại sẽ
          // chặn oan; lúc đóng gói chỉ chuyển giữ thành xuất kho.
          consumeStock = true;
        } else {
          const stock = await this.inventory.checkSufficient(
            order.items,
            client,
          );
          if (!stock.sufficient) {
            deny(
              `Tồn kho không đủ: ${stock.lacking.map((item) => item.reason).join(' ')}`,
            );
          }
          consumeStock = true;
        }
      }
      // Rào chắn bằng chứng shipment: chuyển sang Đang giao cần có shipment
      // đang giao, chuyển sang Đã giao cần có shipment đã giao kèm ảnh bằng
      // chứng. Không có cổng (dựng service bằng tay, không qua mô-đun) thì
      // coi như không có bằng chứng, chặn luôn chứ không cho qua.
      if (transition.guard.includes('đã điều xe')) {
        const evidence = this.shipmentGate
          ? await this.shipmentGate.findByOrderId(id)
          : [];
        const dispatched = evidence.some(
          (item) => item.status === 'Đang giao',
        );
        if (!dispatched) {
          deny(
            `Đơn ${id} chưa điều xe: không có shipment nào đang ở trạng thái "Đang giao".`,
          );
        }
      }
      if (transition.guard.includes('có ảnh bằng chứng')) {
        const evidence = this.shipmentGate
          ? await this.shipmentGate.findByOrderId(id)
          : [];
        const delivered = evidence.some(
          (item) =>
            item.status === 'Đã giao' &&
            item.proofPhotoKey !== null &&
            item.proofPhotoKey.trim() !== '',
        );
        if (!delivered) {
          deny(
            `Đơn ${id} chưa có bằng chứng giao hàng: không có shipment nào ở trạng thái "Đã giao" kèm proofPhotoKey.`,
          );
        }
      }
    }
    // Rào chắn qua rồi mới cho instance chuyển; trạng thái luồng đổi ở
    // instance, đơn đồng bộ lại trạng thái và lịch sử của mình.
    let updated: WorkflowInstance;
    try {
      updated = await this.instances.transition(
        instance.id,
        {
          to: input.to,
          ...(input.reason ? { reason: input.reason } : {}),
          ...(handling ? { handling } : {}),
        },
        caller,
        {
          // Vai đã kiểm ở trên theo bản active (đường trực tiếp) hoặc
          // không kiểm vai (đường shipment, vai đã kiểm ở quy tắc
          // shipment); instance.service giữ kiểm vai theo bản đã pin
          // cho mặt quản trị engine, nên đường chuyển đơn luôn bỏ qua
          // kiểm vai ở đây để 2 nơi không cãi nhau về bản nào.
          skipRoleCheck: true,
          at: now,
          client,
          deferDenialAudit: true,
        },
      );
    } catch (error) {
      if (error instanceof WorkflowTransitionDeniedError) {
        deny(error.reason);
      }
      throw error;
    }
    const from = order.state;
    onTransitioned?.({
      instanceId: instance.id,
      from,
      to: input.to,
    });
    order.state = updated.currentState;
    order.updatedAt = updated.updatedAt;
    // Khi chuyển theo sự kiện shipment (skipRoleCheck), role ghi lịch sử phải
    // là vai thực tế của caller, không phải requiredRole của workflow. Ví dụ
    // tài xế báo giao thất bại: transition yêu cầu Điều phối viên nhưng actor
    // là Tài xế. Seed dùng caller nhiều vai nên vẫn giữ requiredRole.
    // Đường trực tiếp ghi vai đã khớp ở role-check (vai thật của người
    // làm, ví dụ Quản lý xác nhận đơn khi v3 mở vai), không phải vai
    // chính của chuyển.
    const recordedRole = checkRole
      ? (matchedRole ?? check.requiredRole ?? caller.roles[0] ?? '')
      : caller.roles.length === 1
        ? (caller.roles[0] ?? '')
        : (check.requiredRole ?? caller.roles[0] ?? '');
    order.history.push({
      from,
      to: input.to,
      by: caller.username,
      role: recordedRole,
      at: updated.updatedAt,
      ...(input.reason ? { reason: input.reason } : {}),
      ...(input.sourceRef ? { sourceRef: input.sourceRef } : {}),
      ...(handling ? { handling } : {}),
    });
    // Cờ stockReserved nghĩa là "phần giữ của đơn đang nằm trong
    // reserved của kho" (hàng còn trên kệ, đơn chưa đóng gói): hủy đơn
    // đã giữ thì trả phần giữ (cờ về false); đóng gói đơn đã giữ thì
    // chuyển giữ thành xuất kho (cờ về false). Đơn cũ không có cờ thì
    // đóng gói chỉ trừ stock, không động reserved (hàng của đơn cũ
    // chưa từng nằm trong reserved). Giao xong không động kho: đơn mới
    // đã chuyển giữ thành xuất kho lúc đóng gói, đơn cũ đã trừ stock
    // lúc đóng gói; hàng đã trừ thì không trừ lần nữa. Đóng đơn
    // (Hủy/Hoàn) thì trả hàng về kho theo stockEffectForClose: hủy
    // trước đóng gói chỉ trả phần giữ, hủy sau đóng gói và hoàn hàng
    // thì cộng lại stock. Đường seed hoàn hàng bỏ qua cộng trả
    // (skipRestock) để số tồn cuối đóng băng không đổi.
    const { release: releaseReserved, restock: restockStock } =
      stockEffectForClose(from, input.to, alreadyReserved);
    const doRestock = restockStock && opts?.skipRestock !== true;
    if (releaseReserved || (consumeStock && alreadyReserved)) {
      order.stockReserved = false;
    }
    // Lưu đơn trước khi giữ hàng: giống bản bộ nhớ cũ, thay đổi trạng thái
    // đã nằm trong kho thì mới chạm tới kho hàng.
    await this.store.save(order, client);
    await this.outbox?.append(
      {
        type: 'order.transitioned',
        aggregateType: 'order',
        aggregateId: order.id,
        payload: {
          orderId: order.id,
          from,
          to: input.to,
          by: caller.username,
          role: recordedRole,
          ...(input.sourceRef ? { sourceRef: input.sourceRef } : {}),
          workflowInstanceId: order.workflowInstanceId,
          definitionVersion: instance.definitionVersion,
          items: order.items,
          stockConsumed: consumeStock,
        },
      },
      client,
    );
    if (consumeStock) {
      if (alreadyReserved) {
        await this.inventory.consumeReserved(order.items, client);
      } else {
        await this.inventory.deductForPacking(order.items, client);
      }
      await this.outbox?.append(
        {
          type: 'inventory.reserved',
          aggregateType: 'order',
          aggregateId: order.id,
          payload: {
            orderId: order.id,
            items: order.items,
            state: order.state,
          },
        },
        client,
      );
    }
    if (releaseReserved) {
      await this.inventory.release(order.items, client);
    }
    if (doRestock) {
      await this.inventory.restockReturned(order.items, client);
    }
    return copyOrder(order);
  }

  // Chạy fn trong transaction Postgres khi có DbService; test in-memory
  // không có DbService thì chạy trực tiếp, giữ nguyên hành vi cũ.
  private async withTransaction<T>(
    fn: (client?: Queryable) => Promise<T>,
  ): Promise<T> {
    if (!this.db) {
      return fn(undefined);
    }
    return this.db.withTransaction(fn);
  }

  // Cấp mã DH/LS qua bộ đếm DB khi có; không có thì dùng bộ đếm bộ nhớ.
  private async nextOrderId(
    prefix: 'DH' | 'LS',
    client?: Queryable,
  ): Promise<string> {
    const initial =
      prefix === 'LS' ? this.nextHistoricalNumber : this.nextNumber;
    const value = this.idSequence
      ? await this.idSequence.next(`order:${prefix}`, initial, client)
      : initial;
    if (prefix === 'LS') {
      this.nextHistoricalNumber = value + 1;
    } else {
      this.nextNumber = value + 1;
    }
    return `${prefix}-${String(value).padStart(4, '0')}`;
  }

  // Tổng tiền đơn do server tính: tổng (unitPrice ?? 0) * quantity trên
  // từng item. SKU không có trong kho hoặc chưa có giá đóng góp 0; tạo
  // đơn không kiểm tra SKU tồn tại (rào chắn tồn kho chạy lúc đóng gói).
  private async computeTotal(items: OrderItem[]): Promise<number> {
    let total = 0;
    for (const item of items) {
      const held = await this.inventory.get(item.sku);
      total += (held?.unitPrice ?? 0) * item.quantity;
    }
    return total;
  }

  // Kiểm tra kênh có thật và đang hoạt động, dùng chung cho tạo đơn và
  // sửa đơn. Kênh không có thì 404, kênh tạm dừng thì 409, cả 2 đều không
  // ghi audit vì đây là lỗi lúc nhập, giống đơn trùng idempotencyKey.
  // Mô-đun kênh vắng mặt (chỉ gặp khi dựng service bằng tay) thì chặn
  // luôn vì không kiểm tra được kênh thật.
  private async requireActiveChannel(channelId: string): Promise<string> {
    const channels = this.channels;
    if (channels === undefined) {
      throw new ConflictException(
        `Không kiểm tra được kênh ${channelId} vì mô-đun kênh chưa được nối.`,
      );
    }
    const channel = await channels.findById(channelId);
    if (!channel) {
      throw new NotFoundException(`Không tìm thấy kênh ${channelId}.`);
    }
    if (channel.status !== 'Hoạt động') {
      throw new ConflictException(
        `Kênh ${channelId} đang ở trạng thái "${channel.status}", chỉ nhận đơn khi kênh đang hoạt động.`,
      );
    }
    return channelId;
  }

  // Kiểm tra khách hàng có thật, dùng chung cho tạo đơn và sửa đơn. Khách
  // không có thì 404, không ghi audit vì đây là lỗi lúc nhập, giống kênh
  // nguồn. Mô-đun khách hàng vắng mặt (chỉ gặp khi dựng service bằng tay)
  // thì chặn luôn vì không kiểm tra được khách thật.
  private async requireCustomer(customerId: string): Promise<string> {
    const customers = this.customers;
    if (customers === undefined) {
      throw new ConflictException(
        `Không kiểm tra được khách hàng ${customerId} vì mô-đun khách hàng chưa được nối.`,
      );
    }
    const customer = await customers.findById(customerId);
    if (!customer) {
      throw new NotFoundException(`Không tìm thấy khách hàng ${customerId}.`);
    }
    return customerId;
  }

  // Trả hàng làm hướng xử lý khi đóng đơn: phải là trả hàng có thật,
  // thuộc đúng đơn này, đã duyệt hoặc đã hoàn tiền (trả hàng đã hoàn
  // tiền thì trước đó đã duyệt, vẫn là hướng xử lý hợp lệ). Mô-đun trả
  // hàng vắng mặt (chỉ gặp khi dựng service bằng tay) thì chặn luôn vì
  // không kiểm tra được trả hàng thật.
  private async requireApprovedReturn(
    returnId: string,
    orderId: string,
  ): Promise<Return> {
    const gate = this.returnGate;
    if (gate === undefined) {
      throw new ConflictException(
        `Không kiểm tra được trả hàng ${returnId} vì mô-đun trả hàng chưa được nối.`,
      );
    }
    const ret = await gate.findById(returnId);
    if (!ret) {
      throw new BadRequestException(`Không tìm thấy trả hàng ${returnId}.`);
    }
    if (ret.orderId !== orderId) {
      throw new BadRequestException(
        `Trả hàng ${returnId} thuộc đơn ${ret.orderId}, không phải đơn ${orderId}.`,
      );
    }
    if (ret.status !== 'Đã duyệt' && ret.status !== 'Đã hoàn tiền') {
      throw new BadRequestException(
        `Trả hàng ${returnId} đang ở trạng thái "${ret.status}", chỉ dùng trả hàng đã duyệt hoặc đã hoàn tiền làm hướng xử lý khi đóng đơn.`,
      );
    }
    return ret;
  }

  // Sửa dữ liệu đơn. Đơn mở sửa trực tiếp; đơn đã đóng chỉ sửa khi có lý do
  // và người phê duyệt, mọi lần sửa đều ghi audit. Sửa mặt hàng làm đổi
  // lượng hàng đã giữ nên chỉ được khi đơn chưa giữ hàng, hoặc đơn đã đóng
  // (sửa hồ sơ, không chạm kho thật).
  async update(
    id: string,
    input: UpdateOrderInput,
    caller: Caller,
  ): Promise<Order> {
    const order = await this.store.findById(id);
    if (!order) {
      throw new NotFoundException(`Không tìm thấy đơn ${id}.`);
    }
    if (
      input.customer === undefined &&
      input.phone === undefined &&
      input.items === undefined &&
      input.channelId === undefined &&
      input.customerId === undefined &&
      input.address === undefined &&
      input.deadline === undefined
    ) {
      throw new BadRequestException(
        'Cần ít nhất 1 trường để sửa: customer, phone, items, channelId, customerId, address hoặc deadline.',
      );
    }
    if (input.customer !== undefined) {
      if (typeof input.customer !== 'string' || input.customer.trim() === '') {
        throw new BadRequestException('customer phải là chuỗi không rỗng.');
      }
    }
    if (input.items !== undefined) {
      validateItems(input.items);
    }
    if (input.address !== undefined) {
      validateAddress(input.address);
    }
    // Đổi kênh (nếu có): phải là kênh thật và đang hoạt động; gửi null
    // thì 400 vì không được gỡ kênh khỏi đơn. Kiểm tra trước khi sửa để
    // đơn sai không tiêu phê duyệt của đơn đã đóng.
    let newChannelId: string | undefined;
    if (input.channelId !== undefined) {
      if (input.channelId === null) {
        throw new BadRequestException(
          'Sửa đơn không được gỡ kênh nguồn đơn (channelId null).',
        );
      } else if (
        typeof input.channelId !== 'string' ||
        input.channelId.trim() === ''
      ) {
        throw new BadRequestException(
          'channelId phải là chuỗi không rỗng khi có.',
        );
      } else {
        newChannelId = await this.requireActiveChannel(
          input.channelId.trim(),
        );
      }
    }
    // Đổi khách hàng (nếu có): null thì gỡ khách khỏi đơn, chuỗi thì
    // phải là khách thật. Kiểm tra trước khi sửa để đơn sai không tiêu
    // phê duyệt của đơn đã đóng.
    let newCustomerId: string | null | undefined;
    if (input.customerId !== undefined) {
      if (input.customerId === null) {
        newCustomerId = null;
      } else if (
        typeof input.customerId !== 'string' ||
        input.customerId.trim() === ''
      ) {
        throw new BadRequestException(
          'customerId phải là chuỗi không rỗng hoặc null khi có.',
        );
      } else {
        newCustomerId = await this.requireCustomer(
          input.customerId.trim(),
        );
      }
    }
    // Đổi SĐT/mốc giao hẹn (nếu có): null thì gỡ khỏi đơn. Kiểm tra
    // trước khi sửa để đơn sai không tiêu phê duyệt của đơn đã đóng,
    // giống kiểm tra kênh/khách bên trên.
    let newPhone: string | null | undefined;
    if (input.phone !== undefined) {
      newPhone = input.phone === null ? null : normalizePhone(input.phone);
    }
    let newDeadline: string | null | undefined;
    if (input.deadline !== undefined) {
      newDeadline =
        input.deadline === null ? null : parseDeadline(input.deadline);
    }
    const closed = CLOSED_STATES.includes(order.state);
    if (closed) {
      if (input.reason === undefined || input.reason.trim() === '') {
        throw new BadRequestException(
          `Sửa đơn đã đóng ${id} cần có lý do.`,
        );
      }
      if (input.approvalId === undefined || input.approvalId.trim() === '') {
        throw new BadRequestException(
          `Sửa đơn đã đóng ${id} cần có phê duyệt (approvalId).`,
        );
      }
    }
    if (
      input.items !== undefined &&
      !closed &&
      !EDITABLE_ITEMS_STATES.includes(order.state)
    ) {
      throw new ConflictException(
        `Đơn ${id} đã giữ hàng ở trạng thái "${order.state}", không sửa được mặt hàng.`,
      );
    }
    // Đơn đã đóng: kiểm tra phê duyệt khớp đơn, đã duyệt và chưa dùng, trước
    // khi sửa; chỉ trừ phê duyệt sau khi sửa xong.
    let approval: Approval | null = null;
    if (closed) {
      approval = await this.approvals.get(input.approvalId as string);
      if (
        approval.type !== 'order.edit.closed' ||
        approval.subjectId !== id
      ) {
        throw new BadRequestException(
          `Phê duyệt ${approval.id} không khớp với việc sửa đơn ${id}.`,
        );
      }
      if (approval.status === 'pending') {
        throw new ConflictException(`Phê duyệt ${approval.id} chưa được duyệt.`);
      }
      if (approval.status === 'rejected') {
        throw new ConflictException(`Phê duyệt ${approval.id} đã bị từ chối.`);
      }
      if (approval.appliedAt !== null) {
        throw new ConflictException(`Phê duyệt ${approval.id} đã được dùng.`);
      }
    }
    if (input.customer !== undefined) {
      order.customer = input.customer;
    }
    if (newPhone !== undefined) {
      order.phone = newPhone;
    }
    // Mặt hàng cũ cần trả giữ khi đổi mặt hàng trên đơn đã giữ hàng
    // (xem dưới): giữ trong biến cục bộ, không gắn lên đơn để không
    // lọt ra ngoài qua copyOrder.
    let releasePreviousItems: OrderItem[] | null = null;
    if (input.items !== undefined) {
      // Đổi mặt hàng trên đơn đã giữ hàng: phần giữ cũ theo mặt hàng cũ
      // nên phải trả lại, đơn giữ lại từ đầu lúc đóng gói theo mặt hàng
      // mới (cờ về false để đóng gói đi đường giữ như cũ). Trả sau khi
      // lưu đơn để lưu đơn lỗi thì phần giữ cũ còn nguyên, đơn không rơi
      // vào trạng thái đã đổi mặt hàng nhưng mất giữ.
      if (order.stockReserved === true) {
        releasePreviousItems = order.items;
        order.stockReserved = false;
      }
      order.items = input.items.map((item) => ({
        sku: item.sku,
        quantity: item.quantity,
      }));
      // Đổi mặt hàng thì tính lại tổng tiền từ giá hiện tại trong kho.
      order.total = await this.computeTotal(order.items);
    }
    if (newDeadline !== undefined) {
      order.deadline = newDeadline;
    }
    if (newChannelId !== undefined) {
      order.channelId = newChannelId;
    }
    if (newCustomerId !== undefined) {
      order.customerId = newCustomerId;
    }
    let evaluation = null;
    if (input.address !== undefined) {
      // Địa chỉ + tọa độ trước khi sửa: để biết địa chỉ có đổi không
      // khi quyết định giữ hay lấy lại tọa độ (xem geocodeAddressOnce).
      const previousAddress = order.address;
      const previousLatitude = order.addressLatitude ?? null;
      const previousLongitude = order.addressLongitude ?? null;
      const addr = input.address as AddressInput;
      const hasParts =
        addr.province !== undefined ||
        addr.district !== undefined ||
        addr.ward !== undefined ||
        addr.street !== undefined ||
        addr.raw !== undefined;
      if (addr.splitError !== undefined && !hasParts) {
        // Chỉ ghi/xóa lỗi phân tách (màn hình đưa đơn sang tab Lỗi hoặc
        // bấm Ẩn để đưa về tab Chờ): giữ nguyên địa chỉ đã lưu + điểm tin
        // cậy, chỉ thêm/xóa lỗi. splitError null nghĩa là xóa lỗi đã lưu.
        const current: AddressInput = { ...(order.address ?? {}) };
        if (addr.splitError === null) {
          delete current.splitError;
        } else {
          current.splitError = addr.splitError;
        }
        order.address = current;
      } else {
        const resolved = this.resolveAddress(input.address);
        order.address = { ...resolved.stored };
        evaluation = resolved.evaluation;
        order.addressTrust = evaluation ? evaluation.trust : null;
        order.addressLevel = evaluation ? evaluation.level : null;
        // Tọa độ lấy 1 lần lúc tách/xác nhận địa chỉ: mọi đường tách
        // (suggest tự áp dụng), duyệt đề xuất và sửa tay đều đi qua
        // update nên chỉ cần móc ở đây.
        const coords = await this.geocodeAddressOnce(
          previousAddress,
          previousLatitude,
          previousLongitude,
          resolved.stored,
          evaluation,
        );
        order.addressLatitude = coords?.latitude ?? null;
        order.addressLongitude = coords?.longitude ?? null;
      }
    }
    const now = new Date().toISOString();
    order.updatedAt = now;
    order.history.push({
      from: order.state,
      to: order.state,
      by: caller.username,
      role: caller.roles[0] ?? '',
      at: now,
      ...(input.reason ? { reason: input.reason } : {}),
    });
    await this.store.save(order);
    if (releasePreviousItems !== null) {
      await this.inventory.release(releasePreviousItems);
    }
    await this.audit.append({
      actor: caller.username,
      role: caller.roles[0] ?? '',
      action: closed ? 'order.edit.approved' : 'order.edit',
      orderId: id,
      from: order.state,
      to: order.state,
      detail: closed
        ? `Lý do: ${input.reason}; Phê duyệt: ${approval?.id} bởi ${approval?.decidedBy}`
        : (input.reason ?? ''),
    });
    if (closed && approval) {
      await this.approvals.markApplied(approval.id, caller);
    }
    return copyOrder(order);
  }

  // Chuyển đơn sang hàng chờ CSKH: chỉ ghi nhận thời điểm chuyển, không
  // đổi trạng thái/tin cậy/lỗi phân tách; việc chia cho nhân viên cụ thể
  // do Điều phối viên làm sau ở màn Chăm sóc khách hàng. Chỉ Điều phối
  // viên trở lên (Quản trị viên, Quản lý, Điều phối viên) được chuyển.
  // Mặc định chỉ đơn lỗi tách mới chuyển được (cần có splitError, đơn
  // chưa kết thúc). Khi có opts.reason (đơn của khách vừa vào danh sách
  // hạn chế, gọi từ approveRestrict) thì bỏ qua kiểm tra lỗi tách: cuộc
  // gọi này là về khách, không phải để xử lý tiếp đơn. Kiểm tra đơn đã
  // kết thúc thì LUÔN chạy, kể cả khi có reason: đơn đã kết thúc thì
  // không chuyển được bằng đường nào.
  async routeToCskh(
    id: string,
    caller: Caller,
    opts?: { reason?: string },
  ): Promise<Order> {
    if (!isDispatcherOrAbove(caller.roles)) {
      throw new ConflictException(
        `Chuyển đơn sang hàng chờ CSKH cần vai Điều phối viên trở lên.`,
      );
    }
    const order = await this.store.findById(id);
    if (!order) {
      throw new NotFoundException(`Không tìm thấy đơn ${id}.`);
    }
    if (CLOSED_STATES.includes(order.state)) {
      throw new ConflictException(
        `Đơn ${id} đã kết thúc ở trạng thái "${order.state}", không chuyển sang hàng chờ CSKH được.`,
      );
    }
    if (
      opts?.reason === undefined &&
      (order.address?.splitError === undefined ||
        order.address.splitError === null)
    ) {
      throw new ConflictException(
        `Đơn ${id} không có lỗi phân tách, chỉ đơn lỗi tách mới chuyển sang hàng chờ CSKH.`,
      );
    }
    if (order.routedToCskhAt !== null) {
      throw new ConflictException(
        `Đơn ${id} đã chuyển sang hàng chờ CSKH lúc ${order.routedToCskhAt}, không chuyển lại.`,
      );
    }
    const now = new Date().toISOString();
    order.routedToCskhAt = now;
    order.updatedAt = now;
    await this.store.save(order);
    await this.audit.append({
      actor: caller.username,
      role: caller.roles[0] ?? '',
      action: 'order.routed-to-cskh',
      orderId: id,
      from: null,
      to: now,
      detail:
        opts?.reason !== undefined
          ? `Đơn ${id} chuyển sang hàng chờ CSKH (${opts.reason}).`
          : `Đơn ${id} chuyển sang hàng chờ CSKH (lỗi phân tách: ${order.address?.splitError?.message}).`,
    });
    return copyOrder(order);
  }

  // Xóa cờ chuyển sang hàng chờ CSKH sau khi đã gọi xong: đơn rời khỏi
  // mục Chờ chia. Đơn chưa từng chuyển (cờ đã null) thì không làm gì,
  // không ghi audit. Chỉ gọi từ ghi nhật ký cuộc gọi, sau khi phân đơn
  // sang Hoàn thành; người ghi là actor của audit.
  async clearCskhRoute(id: string, caller: Caller): Promise<Order> {
    const order = await this.store.findById(id);
    if (!order) {
      throw new NotFoundException(`Không tìm thấy đơn ${id}.`);
    }
    if (order.routedToCskhAt === null) {
      return copyOrder(order);
    }
    const now = new Date().toISOString();
    const from = order.routedToCskhAt;
    order.routedToCskhAt = null;
    order.updatedAt = now;
    await this.store.save(order);
    await this.audit.append({
      actor: caller.username,
      role: caller.roles[0] ?? '',
      action: 'order.unrouted-from-cskh',
      orderId: id,
      from,
      to: null,
      detail: `Đơn ${id} đã gọi xong, xóa khỏi hàng chờ CSKH.`,
    });
    return copyOrder(order);
  }

  // Hủy đơn theo yêu cầu đã duyệt: Điều phối viên thực thi sau khi Quản
  // lý hoặc Quản trị viên duyệt yêu cầu 'order.cancel-request' (CSKH ghi
  // nhận yêu cầu khi khách xin hủy qua điện thoại). Phê duyệt là cổng ủy
  // quyền theo kiểu mẫu sửa đơn đã đóng: phải đúng loại, đúng đơn, đã
  // duyệt và chưa dùng; hủy xong thì đánh dấu đã dùng 1 lần. Người duyệt
  // không thực thi được vì chuyển Hủy cần vai Điều phối viên.
  async cancelWithApproval(
    id: string,
    approvalId: string,
    caller: Caller,
  ): Promise<Order> {
    if (!caller.roles.includes('Điều phối viên')) {
      throw new ConflictException(
        'Hủy đơn theo yêu cầu đã duyệt cần vai Điều phối viên.',
      );
    }
    if (typeof approvalId !== 'string' || approvalId.trim() === '') {
      throw new BadRequestException(
        'Hủy đơn theo yêu cầu đã duyệt cần có mã phê duyệt (approvalId).',
      );
    }
    const approval = await this.approvals.get(approvalId.trim());
    if (approval.type !== 'order.cancel-request') {
      throw new BadRequestException(
        `Phê duyệt ${approval.id} không phải yêu cầu hủy đơn.`,
      );
    }
    if (approval.subjectId !== id) {
      throw new BadRequestException(
        `Phê duyệt ${approval.id} không phải yêu cầu hủy đơn ${id}.`,
      );
    }
    if (approval.status !== 'approved') {
      throw new ConflictException(
        `Yêu cầu hủy ${approval.id} đang ở trạng thái "${approval.status}", chưa duyệt nên chưa hủy được.`,
      );
    }
    if (approval.appliedAt !== null) {
      throw new ConflictException(
        `Yêu cầu hủy ${approval.id} đã được dùng.`,
      );
    }
    const cancelled = await this.transition(
      id,
      { to: 'Hủy', reason: approval.reason },
      caller,
    );
    await this.approvals.markApplied(approval.id, caller);
    return cancelled;
  }
}

// SĐT liên hệ: trim, chuỗi rỗng/toàn khoảng trắng về null, không kiểm
// tra định dạng. undefined nghĩa là client không gửi (chỉ gặp ở create).
function normalizePhone(value: unknown): string | null {
  if (value === undefined) {
    return null;
  }
  if (typeof value !== 'string') {
    throw new BadRequestException('phone phải là chuỗi khi có.');
  }
  const trimmed = value.trim();
  return trimmed === '' ? null : trimmed;
}

// Mốc giao hẹn: chuỗi Date.parse được thì chuẩn hóa ISO-8601, chuỗi rỗng
// về null, không parse được thì 400. Không kiểm tra trong quá khứ.
function parseDeadline(value: unknown): string | null {
  if (value === undefined) {
    return null;
  }
  if (typeof value !== 'string') {
    throw new BadRequestException('deadline phải là chuỗi ngày giờ khi có.');
  }
  const trimmed = value.trim();
  if (trimmed === '') {
    return null;
  }
  const parsed = new Date(trimmed);
  if (Number.isNaN(parsed.getTime())) {
    throw new BadRequestException(
      `deadline "${value}" không parse được thành ngày giờ.`,
    );
  }
  return parsed.toISOString();
}

function validateItems(items: unknown): void {
  if (!Array.isArray(items) || items.length === 0) {
    throw new BadRequestException('items phải là mảng không rỗng.');
  }
  for (const item of items) {
    if (typeof item !== 'object' || item === null) {
      throw new BadRequestException('mỗi item phải là 1 object.');
    }
    const entry = item as Record<string, unknown>;
    if (typeof entry.sku !== 'string' || entry.sku.trim() === '') {
      throw new BadRequestException('mỗi item cần sku dạng chuỗi.');
    }
    if (!Number.isInteger(entry.quantity) || (entry.quantity as number) <= 0) {
      throw new BadRequestException(
        'quantity của mỗi item phải là số nguyên dương.',
      );
    }
  }
}

function validateAddress(address: unknown): void {
  if (typeof address !== 'object' || address === null) {
    throw new BadRequestException('address phải là 1 object khi có.');
  }
  for (const field of ['province', 'district', 'ward', 'street', 'raw'] as const) {
    const value = (address as Record<string, unknown>)[field];
    if (value !== undefined && typeof value !== 'string') {
      throw new BadRequestException(
        `address.${field} phải là dạng chuỗi khi có.`,
      );
    }
  }
  // Lỗi phân tách đã lưu: object {code, message} hoặc null (xóa lỗi).
  const splitError = (address as Record<string, unknown>).splitError;
  if (splitError !== undefined && splitError !== null) {
    if (typeof splitError !== 'object' || Array.isArray(splitError)) {
      throw new BadRequestException('address.splitError phải là 1 object khi có.');
    }
    const code = (splitError as Record<string, unknown>).code;
    const message = (splitError as Record<string, unknown>).message;
    if (typeof code !== 'string' || typeof message !== 'string') {
      throw new BadRequestException(
        'address.splitError cần có code và message dạng chuỗi.',
      );
    }
  }
}

function copyOrder(order: Order): Order {
  return JSON.parse(JSON.stringify(order)) as Order;
}
