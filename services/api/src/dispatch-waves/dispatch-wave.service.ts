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
import { AuditService } from '../audit/audit.service';
import type { Caller } from '../auth/auth.types';
import { isDispatcherOrAbove } from '../auth/permissions';
import { computeNextNumber } from '../db/id-counter';
import { DriversService } from '../drivers/driver.service';
import { OrdersService } from '../orders/orders.service';
import type { Order } from '../orders/orders.types';
import { ShipmentsService } from '../shipments/shipment.service';
import type { Shipment } from '../shipments/shipment.types';
import { VehiclesService } from '../vehicles/vehicle.service';
import {
  DISPATCH_WAVE_REQUEST_STORE,
  DISPATCH_WAVE_STORE,
  InMemoryDispatchWaveRequestStore,
  InMemoryDispatchWaveStore,
} from './dispatch-wave.store';
import type {
  DispatchWave,
  DispatchWaveDetail,
  DispatchWaveRequest,
  DispatchWaveRequestStore,
  DispatchWaveStore,
} from './dispatch-wave.types';

const DRIVER_ROLE = 'Tài xế';

// Tối đa 10 đơn một đợt giao (quyết định mặc định đã chốt cho demo).
export const MAX_WAVE_ORDERS = 10;

// Trạng thái shipment còn chạy: đơn có shipment trong các trạng thái này
// thì không xét gợi ý đợt và không tạo shipment mới cho đợt.
const ACTIVE_SHIPMENT_STATUSES = ['Chờ điều xe', 'Đang giao', 'Giao thất bại'];

export interface SuggestDispatchWaveInput {
  driverId?: string;
}

export interface SuggestDispatchWaveResult {
  orders: Order[];
  driverId: string | null;
  vehicleId: string | null;
  skipped: { orderId: string; reason: string }[];
}

export interface CreateDispatchWaveInput {
  driverId: string;
  vehicleId: string;
  orderIds: string[];
}

export interface CreateDispatchWaveResult {
  wave: DispatchWave | null;
  dispatched: Shipment[];
  failed: { orderId: string; reason: string }[];
}

function copyOrder(order: Order): Order {
  return JSON.parse(JSON.stringify(order)) as Order;
}

function copyWave(wave: DispatchWave): DispatchWave {
  return JSON.parse(JSON.stringify(wave)) as DispatchWave;
}

function requireNonEmpty(value: unknown, message: string): string {
  if (typeof value !== 'string' || value.trim() === '') {
    throw new BadRequestException(message);
  }
  return value;
}

// Điều xe theo đợt: 1 lần áp dụng = 1 đợt tối đa 10 đơn Chờ điều xe, giao
// cho 1 tài xế và 1 xe. Điều kiện nhận đợt dùng chung cho gợi ý, tạo đợt
// và yêu cầu nhận đợt mới: tài xế không còn đợt nào ở trạng thái 'Đang
// giao' (sau khi làm mới lười). Trạng thái tài xế/xe ('Sẵn sàng') không
// dùng làm điều kiện nhận đợt, vì deliver() trả tài xế + xe về 'Sẵn sàng'
// sau MỖI lần giao xong trong khi đợt vẫn đang chạy.
@Injectable()
export class DispatchWaveService implements OnModuleInit {
  private nextNumber = 1001;
  private nextRequestNumber = 1001;

  constructor(
    private readonly orders: OrdersService,
    private readonly shipments: ShipmentsService,
    private readonly drivers: DriversService,
    private readonly vehicles: VehiclesService,
    private readonly audit: AuditService,
    @Optional()
    @Inject(DISPATCH_WAVE_STORE)
    private readonly waves: DispatchWaveStore =
      new InMemoryDispatchWaveStore(),
    @Optional()
    @Inject(DISPATCH_WAVE_REQUEST_STORE)
    private readonly requests: DispatchWaveRequestStore =
      new InMemoryDispatchWaveRequestStore(),
  ) {}

  // Tiếp tục số thứ tự từ kho: đã có GX-1001 thì đợt mới là GX-1002,
  // yêu cầu DQ-1001 rồi thì yêu cầu mới là DQ-1002.
  async onModuleInit(): Promise<void> {
    const waves = await this.waves.list();
    this.nextNumber = computeNextNumber(
      waves.map((wave) => wave.id),
      'GX',
    );
    const requests = await this.requests.list();
    this.nextRequestNumber = computeNextNumber(
      requests.map((request) => request.id),
      'DQ',
    );
  }

  private nextId(): string {
    return `GX-${String(this.nextNumber++).padStart(4, '0')}`;
  }

  private nextRequestId(): string {
    return `DQ-${String(this.nextRequestNumber++).padStart(4, '0')}`;
  }

  private requireDispatcherOrAbove(caller: Caller, action: string): void {
    if (!isDispatcherOrAbove(caller.roles)) {
      throw new ConflictException(`${action} cần vai Điều phối viên trở lên.`);
    }
  }

  // Làm mới lười 1 đợt: mọi shipment trong đợt đã xong việc ('Đã giao'
  // hoặc 'Đã hủy') thì đợt thành 'Hoàn thành' (ghi completed_at). Gọi
  // khi đọc để đợt tự đóng mà không cần job nền, vì giao xong từng đơn
  // đã có deliver() riêng. Shipment 'Đã hủy' xảy ra khi đơn trong đợt
  // bị hủy theo ticket đã duyệt: đơn đó không còn cần giao, đợt không
  // kẹt ở 'Đang giao' mãi vì 1 đơn đã hủy (tài xế kẹt thì không nhận
  // được đợt mới). Shipment 'Giao thất bại' chưa tính là xong (đơn quay
  // về 'Chờ điều xe', có thể điều lại), nên đợt vẫn mở như trước.
  private async refreshWave(wave: DispatchWave): Promise<DispatchWave> {
    if (wave.status !== 'Đang giao') {
      return wave;
    }
    if (wave.items.length === 0) {
      return wave;
    }
    const shipments = await this.shipments.list();
    const byId = new Map(shipments.map((item) => [item.id, item]));
    const allDone = wave.items.every((item) => {
      const status = byId.get(item.shipmentId)?.status;
      return status === 'Đã giao' || status === 'Đã hủy';
    });
    if (!allDone) {
      return wave;
    }
    const now = new Date().toISOString();
    const done: DispatchWave = {
      ...wave,
      status: 'Hoàn thành',
      completedAt: now,
      updatedAt: now,
    };
    await this.waves.save(done);
    return done;
  }

  private async refreshAllWaves(): Promise<DispatchWave[]> {
    const waves = await this.waves.list();
    const refreshed: DispatchWave[] = [];
    for (const wave of waves) {
      refreshed.push(await this.refreshWave(wave));
    }
    return refreshed;
  }

  // Đợt đang giao của 1 tài xế (sau khi làm mới lười), null khi không còn.
  private async activeWaveOf(driverId: string): Promise<DispatchWave | null> {
    const waves = await this.refreshAllWaves();
    return (
      waves.find(
        (wave) => wave.driverId === driverId && wave.status === 'Đang giao',
      ) ?? null
    );
  }

  // Đơn Chờ điều xe chưa có shipment đang chạy và chưa nằm trong đợt
  // đang giao: xếp theo mốc giao sớm trước, đơn không có mốc giao xếp
  // sau cùng. Đơn không thỏa thì vào skipped kèm lý do.
  private async waitingOrders(): Promise<{
    orders: Order[];
    skipped: { orderId: string; reason: string }[];
  }> {
    const waves = await this.refreshAllWaves();
    const inActiveWave = new Set<string>();
    for (const wave of waves) {
      if (wave.status !== 'Đang giao') continue;
      for (const item of wave.items) {
        inActiveWave.add(item.orderId);
      }
    }
    const shipments = await this.shipments.list();
    const activeShipmentOrderIds = new Set(
      shipments
        .filter((item) => ACTIVE_SHIPMENT_STATUSES.includes(item.status))
        .map((item) => item.orderId),
    );
    const all = await this.orders.list();
    const orders: Order[] = [];
    const skipped: { orderId: string; reason: string }[] = [];
    for (const order of all) {
      if (order.state !== 'Chờ điều xe') continue;
      if (inActiveWave.has(order.id)) {
        skipped.push({
          orderId: order.id,
          reason: 'Đơn đã nằm trong đợt đang giao.',
        });
        continue;
      }
      if (activeShipmentOrderIds.has(order.id)) {
        skipped.push({
          orderId: order.id,
          reason: 'Đơn đã có shipment đang hoạt động.',
        });
        continue;
      }
      orders.push(order);
    }
    orders.sort((a, b) => {
      if (a.deadline === null && b.deadline === null) return 0;
      if (a.deadline === null) return 1;
      if (b.deadline === null) return -1;
      return a.deadline.localeCompare(b.deadline);
    });
    return { orders, skipped };
  }

  // Gợi ý đợt: tối đa 10 đơn Chờ điều xe (mốc giao sớm trước), kèm tài
  // xế + xe gợi ý. Không ghi bền ở bước này. Tài xế gợi ý là tài xế đủ
  // điều kiện đầu tiên (trạng thái 'Sẵn sàng', không còn đợt đang giao);
  // xe gợi ý là xe thường lái của tài xế đó nếu xe đang sẵn sàng, không
  // thì xe sẵn sàng đầu tiên.
  async suggest(
    input: SuggestDispatchWaveInput,
    caller: Caller,
  ): Promise<SuggestDispatchWaveResult> {
    this.requireDispatcherOrAbove(caller, 'Gợi ý đợt giao');
    const { orders, skipped } = await this.waitingOrders();
    const suggested = orders.slice(0, MAX_WAVE_ORDERS);
    let driverId: string | null = null;
    let vehicleId: string | null = null;
    if (input.driverId !== undefined && input.driverId !== '') {
      const driver = await this.drivers.get(input.driverId);
      const active = await this.activeWaveOf(driver.id);
      if (active !== null) {
        throw new ConflictException(
          `Tài xế ${driver.id} còn đợt đang giao (${active.id}), chưa gợi ý đợt mới được.`,
        );
      }
      driverId = driver.id;
    } else {
      const drivers = (await this.drivers.list({ status: 'Sẵn sàng' })).sort(
        (a, b) => a.id.localeCompare(b.id),
      );
      for (const driver of drivers) {
        const active = await this.activeWaveOf(driver.id);
        if (active === null) {
          driverId = driver.id;
          break;
        }
      }
    }
    if (driverId !== null) {
      const driver = await this.drivers.get(driverId);
      if (
        driver.vehicleId !== null &&
        (await this.vehicles.list({ status: 'Sẵn sàng' })).some(
          (vehicle) => vehicle.id === driver.vehicleId,
        )
      ) {
        vehicleId = driver.vehicleId;
      } else {
        const ready = (await this.vehicles.list({ status: 'Sẵn sàng' })).sort(
          (a, b) => a.id.localeCompare(b.id),
        );
        vehicleId = ready.length > 0 ? ready[0].id : null;
      }
    }
    return {
      orders: suggested.map(copyOrder),
      driverId,
      vehicleId,
      skipped,
    };
  }

  // Danh sách đợt, mới nhất trước. Làm mới lười để đợt giao xong hiện
  // đúng 'Hoàn thành'.
  async list(caller: Caller): Promise<DispatchWave[]> {
    this.requireDispatcherOrAbove(caller, 'Xem danh sách đợt giao');
    const waves = await this.refreshAllWaves();
    return waves
      .sort((a, b) =>
        a.createdAt === b.createdAt
          ? b.id.localeCompare(a.id)
          : b.createdAt.localeCompare(a.createdAt),
      )
      .map(copyWave);
  }

  async get(id: string, caller: Caller): Promise<DispatchWave> {
    this.requireDispatcherOrAbove(caller, 'Xem đợt giao');
    const wave = await this.waves.findById(id);
    if (!wave) {
      throw new NotFoundException(`Không tìm thấy đợt giao ${id}.`);
    }
    return copyWave(await this.refreshWave(wave));
  }

  // Tạo đợt: kiểm tra tài xế không còn đợt đang giao (409 nếu còn), tối
  // đa 10 đơn (400 nếu hơn); mỗi đơn phải ở Chờ điều xe và chưa có
  // shipment đang chạy, đơn lỗi thì ghi vào failed, các đơn còn lại vẫn
  // áp dụng. Tạo shipment từng đơn rồi điều xe cả đợt 1 lần qua
  // dispatchBatch; nếu dispatchBatch lỗi toàn bộ (xe/tài xế không sẵn
  // sàng) thì đợt không tạo.
  async create(
    input: CreateDispatchWaveInput,
    caller: Caller,
  ): Promise<CreateDispatchWaveResult> {
    this.requireDispatcherOrAbove(caller, 'Tạo đợt giao');
    const driverId = requireNonEmpty(
      input.driverId,
      'Tạo đợt giao cần có driverId.',
    );
    const vehicleId = requireNonEmpty(
      input.vehicleId,
      'Tạo đợt giao cần có vehicleId.',
    );
    const orderIds = Array.from(
      new Set((input.orderIds ?? []).filter((id) => id !== '')),
    );
    if (orderIds.length === 0) {
      throw new BadRequestException('Tạo đợt giao cần ít nhất 1 đơn.');
    }
    if (orderIds.length > MAX_WAVE_ORDERS) {
      throw new BadRequestException(
        `Một đợt giao tối đa ${MAX_WAVE_ORDERS} đơn, đã nhận ${orderIds.length} đơn.`,
      );
    }
    const active = await this.activeWaveOf(driverId);
    if (active !== null) {
      throw new ConflictException(
        `Tài xế ${driverId} còn đợt đang giao (${active.id}), chưa tạo đợt mới được.`,
      );
    }
    const failed: { orderId: string; reason: string }[] = [];
    const created: { orderId: string; shipment: Shipment }[] = [];
    for (const orderId of orderIds) {
      let order: Order;
      try {
        order = await this.orders.findOne(orderId);
      } catch (error) {
        failed.push({
          orderId,
          reason:
            error instanceof Error ? error.message : `Không tìm thấy đơn ${orderId}.`,
        });
        continue;
      }
      if (order.state !== 'Chờ điều xe') {
        failed.push({
          orderId,
          reason: `Đơn ${orderId} đang ở trạng thái "${order.state}", chỉ tạo đợt khi đơn ở "Chờ điều xe".`,
        });
        continue;
      }
      try {
        const shipment = await this.shipments.create(
          { orderId },
          caller,
        );
        created.push({ orderId, shipment });
      } catch (error) {
        failed.push({
          orderId,
          reason:
            error instanceof Error
              ? error.message
              : `Không tạo được shipment cho đơn ${orderId}.`,
        });
      }
    }
    if (created.length === 0) {
      return { wave: null, dispatched: [], failed };
    }
    // Điều xe cả đợt 1 lần; lỗi toàn bộ ở đây (xe/tài xế không sẵn sàng)
    // thì ném luôn, đợt không tạo, shipment đã tạo vẫn ở Chờ điều xe để
    // điều lại tay được.
    const batch = await this.shipments.dispatchBatch(
      created.map((item) => item.shipment.id),
      { driverId, vehicleId },
      caller,
    );
    const dispatchedIds = new Set(batch.dispatched.map((item) => item.id));
    const shipmentById = new Map(
      created.map((item) => [item.shipment.id, item.orderId]),
    );
    for (const item of batch.failed) {
      failed.push({
        orderId: shipmentById.get(item.shipmentId) ?? item.shipmentId,
        reason: item.reason,
      });
    }
    if (batch.dispatched.length === 0) {
      return { wave: null, dispatched: [], failed };
    }
    const now = new Date().toISOString();
    const wave: DispatchWave = {
      id: this.nextId(),
      driverId,
      vehicleId,
      status: 'Đang giao',
      items: created
        .filter((item) => dispatchedIds.has(item.shipment.id))
        .map((item, index) => ({
          orderId: item.orderId,
          position: index,
          shipmentId: item.shipment.id,
        })),
      createdBy: caller.username,
      createdAt: now,
      updatedAt: now,
      completedAt: null,
    };
    await this.waves.save(wave);
    await this.audit.append({
      actor: caller.username,
      role: caller.roles[0] ?? '',
      action: 'dispatch-wave.created',
      orderId: wave.items[0]?.orderId ?? '',
      from: null,
      to: 'Đang giao',
      detail: `Tạo đợt giao ${wave.id}: ${wave.items.length} đơn, tài xế ${driverId}, xe ${vehicleId}${failed.length > 0 ? `, ${failed.length} đơn lỗi` : ''}.`,
    });
    // Đợt áp dụng xong thì yêu cầu nhận đợt mới của tài xế đó tự chuyển
    // thành đã xử lý.
    const driver = await this.drivers.findById(driverId);
    if (driver !== null) {
      const pending = await this.requests.findPendingByUsername(
        driver.username,
      );
      if (pending !== null) {
        await this.requests.save({
          ...pending,
          status: 'Đã xử lý',
          resolvedAt: now,
          resolvedWaveId: wave.id,
        });
      }
    }
    return {
      wave: copyWave(wave),
      dispatched: batch.dispatched,
      failed,
    };
  }

  // Đợt đang giao của chính tài xế (kèm đơn + shipment theo thứ tự
  // position), null khi không còn đợt đang giao. Trạng thái đợt làm mới
  // lười khi đọc.
  async myActive(caller: Caller): Promise<DispatchWaveDetail | null> {
    if (!caller.roles.includes(DRIVER_ROLE)) {
      throw new ConflictException(
        `Xem đợt giao của tôi cần vai ${DRIVER_ROLE}.`,
      );
    }
    const driver = await this.drivers.findByUsername(caller.username);
    if (!driver) {
      throw new NotFoundException(
        `Tài khoản ${caller.username} chưa gắn với tài xế nào.`,
      );
    }
    const wave = await this.activeWaveOf(driver.id);
    if (wave === null) {
      return null;
    }
    const items: DispatchWaveDetail['items'] = [];
    const sorted = [...wave.items].sort((a, b) => a.position - b.position);
    for (const item of sorted) {
      try {
        const order = await this.orders.findOne(item.orderId);
        const shipment = await this.shipments.get(item.shipmentId);
        items.push({ ...item, order, shipment });
      } catch {
        // Đơn hoặc shipment không còn thì bỏ mục khỏi đợt hiện, không
        // chặn cả đợt của tài xế.
      }
    }
    return { ...copyWave(wave), items };
  }

  // Tài xế giao xong đợt thì gửi yêu cầu nhận đợt mới. Chỉ gửi được khi
  // không còn đợt đang giao; mỗi người tối đa 1 yêu cầu đang chờ.
  async requestWave(caller: Caller): Promise<DispatchWaveRequest> {
    if (!caller.roles.includes(DRIVER_ROLE)) {
      throw new ConflictException(
        `Yêu cầu nhận đợt mới chỉ dành cho vai ${DRIVER_ROLE}.`,
      );
    }
    const driver = await this.drivers.findByUsername(caller.username);
    if (!driver) {
      throw new NotFoundException(
        `Tài khoản ${caller.username} chưa gắn với tài xế nào.`,
      );
    }
    const active = await this.activeWaveOf(driver.id);
    if (active !== null) {
      throw new ConflictException(
        `Bạn còn đợt đang giao (${active.id}), giao xong đợt mới yêu cầu nhận đợt mới được.`,
      );
    }
    const existing = await this.requests.findPendingByUsername(
      caller.username,
    );
    if (existing !== null) {
      throw new ConflictException(
        'Bạn đã gửi yêu cầu nhận đợt mới, đang chờ Điều phối viên chia đợt.',
      );
    }
    const now = new Date().toISOString();
    const request: DispatchWaveRequest = {
      id: this.nextRequestId(),
      username: caller.username,
      status: 'Chờ xử lý',
      requestedAt: now,
      resolvedAt: null,
      resolvedWaveId: null,
    };
    await this.requests.save(request);
    await this.audit.append({
      actor: caller.username,
      role: caller.roles[0] ?? '',
      action: 'dispatch-wave-request.created',
      orderId: '',
      from: null,
      to: 'Chờ xử lý',
      detail: `${caller.username} yêu cầu nhận đợt giao mới (${request.id}).`,
    });
    return JSON.parse(JSON.stringify(request));
  }

  // Yêu cầu nhận đợt mới đang chờ, mới nhất trước. Điều phối viên thấy
  // tất cả; tài xế chỉ thấy yêu cầu của mình.
  async listWaveRequests(caller: Caller): Promise<DispatchWaveRequest[]> {
    const pending = await this.requests.listPending();
    if (isDispatcherOrAbove(caller.roles)) {
      return pending;
    }
    return pending.filter((item) => item.username === caller.username);
  }
}
