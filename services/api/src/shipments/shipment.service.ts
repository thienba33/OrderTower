// SPDX-License-Identifier: Apache-2.0
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
  OnModuleInit,
  Optional,
} from '@nestjs/common';
import { AuditService } from '../audit/audit.service';
import type { Caller } from '../auth/auth.types';
import { isDriverOnly } from '../auth/permissions';
import { computeNextNumber } from '../db/id-counter';
import { DeliveryEventsService } from '../delivery-events/delivery-event.service';
import type { DeliveryEventType } from '../delivery-events/delivery-event.types';
import { OrdersService } from '../orders/orders.service';
import { StorageService } from '../storage/storage.service';
import { VehiclesService } from '../vehicles/vehicle.service';
import type { Vehicle } from '../vehicles/vehicle.types';
import { DriversService } from '../drivers/driver.service';
import type { Driver } from '../drivers/driver.types';
import { WorkflowInstanceService } from '../workflow/instance.service';
import { WorkflowService } from '../workflow/workflow.service';
import { InMemoryShipmentStore, SHIPMENT_STORE } from './shipment.store';
import type {
  CancelShipmentInput,
  CreateShipmentInput,
  DeliverShipmentInput,
  DispatchShipmentInput,
  FailShipmentInput,
  Shipment,
  ShipmentStatus,
  ShipmentStore,
} from './shipment.types';

// Trạng thái còn chạy: chưa giao xong và chưa hủy, nên đơn không tạo
// shipment mới khi đang có 1 shipment trong các trạng thái này.
const ACTIVE_STATUSES: ShipmentStatus[] = [
  'Chờ điều xe',
  'Đang giao',
  'Giao thất bại',
];

const DISPATCHER_ROLE = 'Điều phối viên';
const DRIVER_ROLE = 'Tài xế';

function copyShipment(shipment: Shipment): Shipment {
  return JSON.parse(JSON.stringify(shipment)) as Shipment;
}

function requireNonEmpty(value: unknown, message: string): string {
  if (typeof value !== 'string' || value.trim() === '') {
    throw new BadRequestException(message);
  }
  return value;
}

function requireRole(caller: Caller, role: string, action: string): void {
  if (!caller.roles.includes(role)) {
    throw new ConflictException(`${action} cần vai ${role}.`);
  }
}

// Quản lý vòng đời shipment: tạo, điều xe, giao hàng, giao thất bại, hủy.
// Mỗi sự kiện shipment kéo theo chuyển trạng thái đơn qua
// OrdersService.transitionForShipment (điều xe: Chờ điều xe -> Đang giao,
// giao hàng: Đang giao -> Đã giao, giao thất bại: Đang giao -> Chờ điều
// xe); hủy shipment không đổi trạng thái đơn. Người gọi lấy từ token
// Keycloak, không nhận actor/role từ body.
@Injectable()
export class ShipmentsService implements OnModuleInit {
  private nextNumber = 1001;

  // Store là tham số tùy chọn, mặc định bộ nhớ: kiểm thử đơn vị không cần
  // truyền gì thêm. Khi chạy trong NestJS, mô-đun tiêm kho Postgres.
  // OrdersService do OrdersModule export, ShipmentsModule lấy qua
  // forwardRef (xem OrdersModule); ngược lại phía đơn chỉ đọc shipment qua
  // cổng ORDER_SHIPMENT_GATE, không qua service này, nên mức service
  // không có vòng lặp.
  constructor(
    private readonly orders: OrdersService,
    private readonly audit: AuditService,
    private readonly workflow: WorkflowService,
    @Optional()
    @Inject(SHIPMENT_STORE)
    private readonly store: ShipmentStore = new InMemoryShipmentStore(),
    // Xe phục vụ điều xe tùy chọn: có khi chạy qua mô-đun (ShipmentsModule
    // nhập VehiclesModule), không có khi dựng service bằng tay trong kiểm
    // thử. Khi không có, điều xe bị chặn vì không kiểm tra được xe thật.
    @Optional()
    private readonly vehicles?: VehiclesService,
    // Tài xế phục vụ điều xe và kiểm tra quyền sở hữu tùy chọn: có khi
    // chạy qua mô-đun (ShipmentsModule nhập DriversModule), không có khi
    // dựng service bằng tay trong kiểm thử. Khi không có, điều xe, giao
    // hàng và giao thất bại đều bị chặn vì không kiểm tra được tài xế thật.
    @Optional()
    private readonly drivers?: DriversService,
    // Sự kiện giao hàng tự động tùy chọn: có khi chạy qua mô-đun
    // (ShipmentsModule nhập DeliveryEventsModule), không có khi dựng
    // service bằng tay trong kiểm thử. Khi không có, điều xe, giao hàng
    // và giao thất bại vẫn chạy bình thường, chỉ không ghi sự kiện tự
    // động: sự kiện là nhật ký, không phải rào chắn.
    @Optional()
    private readonly deliveryEvents?: DeliveryEventsService,
    // Dịch vụ file tùy chọn: có khi chạy qua module, không có khi dựng
    // service bằng tay trong test. Khi có, deliver có thể nhận file id
    // bằng chứng thay vì chuỗi proofPhotoKey.
    @Optional()
    private readonly storage?: StorageService,
    // Instance workflow tùy chọn: dùng để lấy đúng definition version mà
    // đơn đã pin, không đánh giá theo version active mới.
    @Optional()
    private readonly instances?: WorkflowInstanceService,
  ) {}

  // Tiếp tục số thứ tự từ kho: đã có GH-1001 thì shipment mới là GH-1002,
  // không quay về GH-1001 sau khi khởi động lại.
  async onModuleInit(): Promise<void> {
    const shipments = await this.store.list();
    this.nextNumber = computeNextNumber(
      shipments.map((shipment) => shipment.id),
      'GH',
    );
  }

  async create(
    input: CreateShipmentInput,
    caller: Caller,
    // Thời điểm ghi cho bản ghi: chỉ đường seed lịch sử dùng để lùi
    // thời gian, vắng thì lấy thời điểm hiện tại.
    opts?: { at?: string },
  ): Promise<Shipment> {
    const orderId = requireNonEmpty(
      input.orderId,
      'orderId là bắt buộc, dạng chuỗi.',
    );
    requireRole(caller, DISPATCHER_ROLE, 'Tạo shipment');
    // Đơn không tồn tại thì OrdersService ném 404; đơn sai trạng thái và
    // đơn đã có shipment đang chạy đều là 409, không ghi audit vì đây là
    // lỗi lúc tạo, giống đơn trùng idempotencyKey ở OrdersService.
    const order = await this.orders.findOne(orderId);
    if (order.state !== 'Chờ điều xe') {
      throw new ConflictException(
        `Đơn ${orderId} đang ở trạng thái "${order.state}", chỉ tạo shipment khi đơn ở "Chờ điều xe".`,
      );
    }
    const existing = await this.store.findByOrderId(orderId);
    const active = existing.find((item) =>
      ACTIVE_STATUSES.includes(item.status),
    );
    if (active) {
      throw new ConflictException(
        `Đơn ${orderId} đã có shipment đang hoạt động (${active.id}, trạng thái "${active.status}").`,
      );
    }
    const now = opts?.at ?? new Date().toISOString();
    const shipment: Shipment = {
      id: `GH-${String(this.nextNumber++).padStart(4, '0')}`,
      orderId,
      status: 'Chờ điều xe',
      driverId: null,
      vehicleId: null,
      proofPhotoKey: null,
      proofPhotoFileId: null,
      history: [
        {
          from: null,
          to: 'Chờ điều xe',
          by: caller.username,
          role: caller.roles[0] ?? '',
          at: now,
        },
      ],
      createdAt: now,
      updatedAt: now,
    };
    await this.store.save(shipment);
    await this.audit.append({
      actor: caller.username,
      role: caller.roles[0] ?? '',
      action: 'shipment.created',
      at: now,
      // Audit log dùng chung trường orderId cho mã thực thể nghiệp vụ.
      orderId,
      from: null,
      to: 'Chờ điều xe',
      detail: `Đơn ${orderId}.`,
    });
    return copyShipment(shipment);
  }

  async get(id: string): Promise<Shipment> {
    const shipment = await this.store.findById(id);
    if (!shipment) {
      throw new NotFoundException(`Không tìm thấy shipment ${id}.`);
    }
    return copyShipment(shipment);
  }

  async list(
    filters: {
      orderId?: string;
      status?: ShipmentStatus;
    } = {},
  ): Promise<Shipment[]> {
    const shipments = await this.store.list();
    return shipments.filter(
      (shipment) =>
        (filters.orderId === undefined ||
          shipment.orderId === filters.orderId) &&
        (filters.status === undefined || shipment.status === filters.status),
    );
  }

  // Đọc shipment theo người gọi: tài xế thuần chỉ thấy shipment của mình;
  // các vai nội bộ khác thấy đầy đủ.
  async listForCaller(
    filters: {
      orderId?: string;
      status?: ShipmentStatus;
    },
    caller: Caller,
  ): Promise<Shipment[]> {
    const shipments = await this.list(filters);
    if (!isDriverOnly(caller.roles)) {
      return shipments;
    }
    const driver = this.drivers
      ? await this.drivers.findByUsername(caller.username)
      : null;
    if (!driver) {
      return [];
    }
    return shipments.filter((shipment) => shipment.driverId === driver.id);
  }

  async getForCaller(id: string, caller: Caller): Promise<Shipment> {
    const shipment = await this.get(id);
    if (!isDriverOnly(caller.roles)) {
      return shipment;
    }
    const driver = this.drivers
      ? await this.drivers.findByUsername(caller.username)
      : null;
    if (!driver || shipment.driverId !== driver.id) {
      throw new ForbiddenException(
        `Tài xế ${caller.username} không được xem shipment ${id} của tài xế khác.`,
      );
    }
    return shipment;
  }

  // Kiểm tra trước khi đổi shipment: đơn phải ở đúng trạng thái nguồn và
  // chuyển sang trạng thái đích phải hợp lệ theo định nghĩa. Chặn sớm để
  // shipment chưa đổi mà đơn đã không theo được. Vai người gọi kiểm kèm
  // theo định nghĩa, trừ giao thất bại: tài xế báo cáo không có vai Điều
  // phối viên theo định nghĩa nên chỉ kiểm chuyển có tồn tại, vai đã kiểm
  // ở quy tắc shipment. Rào chắn bằng chứng shipment (đã điều xe, có ảnh)
  // kiểm ở lúc chuyển đơn, sau khi shipment đã lưu.
  private async precheckOrderMove(
    orderId: string,
    to: string,
    caller: Caller,
    skipRoleCheck: boolean,
    deny: (reason: string) => Promise<never>,
  ): Promise<void> {
    const order = await this.orders.findOne(orderId);
    const instance = this.instances
      ? await this.instances.findByBusinessKey('order-flow', orderId)
      : null;
    const check = this.workflow.canTransition(
      'order-flow',
      order.state,
      to,
      skipRoleCheck ? undefined : caller.roles,
      instance?.definitionVersion,
    );
    if (!check.allowed) {
      await deny(
        `Đơn ${orderId} đang ở trạng thái "${order.state}", không chuyển sang "${to}" được: ${check.reason ?? 'chuyển trạng thái không được phép.'}`,
      );
    }
  }

  // Kiểm tra xe ở giai đoạn pre-check: xe phải có thật và đang sẵn sàng.
  // Không có thì VehiclesService ném 404, không ghi audit denied vì đây
  // là tham chiếu thiếu, giống đơn không tồn tại lúc tạo shipment. Xe sai
  // trạng thái thì 409 và ghi audit denied qua deny. Mô-đun xe vắng mặt
  // (chỉ gặp khi dựng service bằng tay) thì chặn luôn bằng 409 trực tiếp:
  // đó là lỗi nối mô-đun, không phải lỗi nghiệp vụ nên không ghi audit
  // denied; khối throw này cũng để TypeScript thu hẹp kiểu vehicles.
  private async requireReadyVehicle(
    vehicleId: string,
    deny: (reason: string) => Promise<never>,
  ): Promise<Vehicle> {
    const vehicles = this.vehicles;
    if (vehicles === undefined) {
      throw new ConflictException(
        `Không kiểm tra được xe ${vehicleId} vì mô-đun xe chưa được nối.`,
      );
    }
    const vehicle = await vehicles.get(vehicleId);
    if (vehicle.status !== 'Sẵn sàng') {
      await deny(
        `Xe ${vehicleId} đang ở trạng thái "${vehicle.status}", chỉ điều xe đang sẵn sàng được.`,
      );
    }
    return vehicle;
  }

  // Đổi trạng thái xe do shipment kéo theo, sau khi shipment và đơn đã
  // xong. requireReadyVehicle đã chặn khi mô-đun xe vắng mặt nên tới đây
  // vehicles luôn có; toán tử ?. chỉ để TypeScript chấp nhận tham số tùy
  // chọn, không phải để bỏ qua âm thầm.
  private async markVehicleBusy(vehicleId: string): Promise<void> {
    await this.vehicles?.markBusy(vehicleId);
  }

  private async markVehicleAvailable(vehicleId: string): Promise<void> {
    await this.vehicles?.markAvailable(vehicleId);
  }

  // Kiểm tra tài xế ở giai đoạn pre-check: tài xế phải có thật và đang
  // sẵn sàng. Không có thì DriversService ném 404, không ghi audit denied
  // vì đây là tham chiếu thiếu, giống xe không tồn tại và đơn không tồn
  // tại lúc tạo shipment. Tài xế sai trạng thái thì 409 và ghi audit
  // denied qua deny. Mô-đun tài xế vắng mặt (chỉ gặp khi dựng service
  // bằng tay) thì chặn luôn bằng 409 trực tiếp: đó là lỗi nối mô-đun,
  // không phải lỗi nghiệp vụ nên không ghi audit denied; khối throw này
  // cũng để TypeScript thu hẹp kiểu drivers.
  private async requireReadyDriver(
    driverId: string,
    deny: (reason: string) => Promise<never>,
  ): Promise<Driver> {
    const drivers = this.drivers;
    if (drivers === undefined) {
      throw new ConflictException(
        `Không kiểm tra được tài xế ${driverId} vì mô-đun tài xế chưa được nối.`,
      );
    }
    const driver = await drivers.get(driverId);
    if (driver.status !== 'Sẵn sàng') {
      await deny(
        `Tài xế ${driverId} đang ở trạng thái "${driver.status}", chỉ điều tài xế đang sẵn sàng được.`,
      );
    }
    return driver;
  }

  // Kiểm tra quyền sở hữu ở giao hàng và giao thất bại: tài xế của
  // shipment phải đúng là người gọi. Tài xế không có trong kho, shipment
  // chưa giao cho ai, hoặc người gọi không phải tài xế của shipment đều
  // chặn 409 và ghi audit denied (fail-closed). Mô-đun tài xế vắng mặt
  // (chỉ gặp khi dựng service bằng tay) thì chặn luôn bằng 409 trực tiếp
  // như ở requireReadyDriver. Thông báo từ chối tính trước vào biến rồi
  // mới gọi deny một lần, để TypeScript thu hẹp kiểu driver chắc chắn.
  private async requireShipmentDriver(
    shipment: Shipment,
    caller: Caller,
    deny: (reason: string) => Promise<never>,
  ): Promise<Driver> {
    const drivers = this.drivers;
    if (drivers === undefined) {
      throw new ConflictException(
        `Không kiểm tra được tài xế của shipment ${shipment.id} vì mô-đun tài xế chưa được nối.`,
      );
    }
    const driverId = shipment.driverId;
    const driver: Driver | null =
      driverId === null ? null : await drivers.findById(driverId);
    let denied: string | null = null;
    if (driver === null) {
      denied =
        driverId === null
          ? `Shipment ${shipment.id} chưa giao cho tài xế nào.`
          : `Không tìm thấy tài xế ${driverId} của shipment ${shipment.id}.`;
    } else if (driver.username !== caller.username) {
      denied = `Tài xế của shipment ${shipment.id} là ${driver.username}, không phải ${caller.username}.`;
    }
    if (denied !== null) {
      await deny(denied);
    }
    if (driver === null) {
      // Không tới được đây vì deny đã ném lỗi, chỉ để TypeScript thu hẹp
      // kiểu driver sau khi đã kiểm hết các trường hợp từ chối.
      throw new ConflictException(
        `Không tìm thấy tài xế của shipment ${shipment.id}.`,
      );
    }
    return driver;
  }

  // Đổi trạng thái tài xế do shipment kéo theo, sau khi shipment và đơn đã
  // xong. requireReadyDriver và requireShipmentDriver đã chặn khi mô-đun
  // tài xế vắng mặt nên tới đây drivers luôn có; toán tử ?. chỉ để
  // TypeScript chấp nhận tham số tùy chọn, không phải để bỏ qua âm thầm.
  private async markDriverBusy(driverId: string): Promise<void> {
    await this.drivers?.markBusy(driverId);
  }

  private async markDriverAvailable(driverId: string): Promise<void> {
    await this.drivers?.markAvailable(driverId);
  }

  // Ghi sự kiện tự động theo chuyển shipment, sau khi đơn đã chuyển xong
  // và xe/tài xế đã đổi trạng thái. Mô-đun sự kiện vắng mặt (chỉ gặp khi
  // dựng service bằng tay) thì bỏ qua: sự kiện là nhật ký, không phải
  // rào chắn, nên thiếu nhật ký không chặn được luồng giao hàng. Sự kiện
  // tự động không ghi audit riêng, audit shipment đã bao phủ.
  private async recordAutoEvent(
    shipment: Shipment,
    type: DeliveryEventType,
    by: string,
    role: string,
    note?: string,
    proofPhotoKey?: string,
    // Thời điểm ghi cho bản ghi: chỉ đường seed lịch sử dùng để lùi
    // thời gian, vắng thì lấy thời điểm hiện tại.
    at?: string,
  ): Promise<void> {
    await this.deliveryEvents?.recordAuto(
      {
        shipmentId: shipment.id,
        orderId: shipment.orderId,
        type,
        by,
        role,
        ...(note !== undefined ? { note } : {}),
        ...(proofPhotoKey !== undefined ? { proofPhotoKey } : {}),
      },
      { at },
    );
  }

  async dispatch(
    id: string,
    input: DispatchShipmentInput,
    caller: Caller,
    // Thời điểm ghi cho bản ghi: chỉ đường seed lịch sử dùng để lùi
    // thời gian, vắng thì lấy thời điểm hiện tại.
    opts?: { at?: string },
  ): Promise<Shipment> {
    const driverId = requireNonEmpty(
      input.driverId,
      'Điều xe cần có driverId.',
    );
    const vehicleId = requireNonEmpty(
      input.vehicleId,
      'Điều xe cần có vehicleId.',
    );
    const shipment = await this.get(id);
    const now = opts?.at ?? new Date().toISOString();
    const deny = async (reason: string): Promise<never> => {
      await this.audit.append({
        actor: caller.username,
        role: caller.roles[0] ?? '',
        action: 'shipment.transition.denied',
        at: now,
        orderId: shipment.orderId,
        from: shipment.status,
        to: 'Đang giao',
        detail: reason,
      });
      throw new ConflictException(reason);
    };
    if (
      shipment.status !== 'Chờ điều xe' &&
      shipment.status !== 'Giao thất bại'
    ) {
      await deny(
        `Shipment ${id} đang ở trạng thái "${shipment.status}", không điều xe được.`,
      );
    }
    if (!caller.roles.includes(DISPATCHER_ROLE)) {
      await deny(`Điều xe cần vai ${DISPATCHER_ROLE}.`);
    }
    const vehicle = await this.requireReadyVehicle(vehicleId, deny);
    // Kiểm tra xe trước rồi mới kiểm tra tài xế, để lần điều xe lỗi ở cả
    // hai vẫn báo lỗi xe trước như trước đây.
    const driver = await this.requireReadyDriver(driverId, deny);
    await this.precheckOrderMove(
      shipment.orderId,
      'Đang giao',
      caller,
      false,
      deny,
    );
    const from = shipment.status;
    shipment.status = 'Đang giao';
    shipment.driverId = driverId;
    shipment.vehicleId = vehicleId;
    shipment.updatedAt = now;
    shipment.history.push({
      from,
      to: 'Đang giao',
      by: caller.username,
      role: DISPATCHER_ROLE,
      at: now,
    });
    await this.audit.append({
      actor: caller.username,
      role: DISPATCHER_ROLE,
      action: 'shipment.dispatched',
      at: now,
      orderId: shipment.orderId,
      from,
      to: 'Đang giao',
      detail: `Tài xế ${driverId}, xe ${vehicleId}.`,
    });
    await this.store.save(shipment);
    // Shipment đã lưu thì đơn mới theo được: rào chắn "đã điều xe" ở
    // chuyển đơn đọc trạng thái shipment vừa lưu.
    await this.orders.transitionForShipment(
      shipment.orderId,
      { to: 'Đang giao' },
      caller,
      { at: now },
    );
    // Đơn đã sang Đang giao thì xe mới sang Đang giao.
    await this.markVehicleBusy(vehicle.id);
    // Đơn đã sang Đang giao thì tài xế mới sang Đang giao.
    await this.markDriverBusy(driver.id);
    // Đơn đã sang Đang giao thì ghi sự kiện Nhận đơn.
    await this.recordAutoEvent(
      shipment,
      'Nhận đơn',
      caller.username,
      DISPATCHER_ROLE,
      undefined,
      undefined,
      now,
    );
    return copyShipment(shipment);
  }

  // Điều xe cả đợt trong 1 lần gọi: kiểm tra tài xế + xe sẵn sàng ĐÚNG
  // 1 lần đầu (dùng requireReadyDriver/Vehicle sẵn có), rồi điều từng
  // shipment độc lập (không chung 1 giao dịch): shipment nào lỗi trạng
  // thái hoặc chuyển đơn không được thì ghi vào failed, các shipment còn
  // lại vẫn điều. Chỉ khi có ít nhất 1 shipment điều được thì tài xế +
  // xe mới chuyển sang bận, đúng 1 lần cuối. Lỗi ở bước kiểm tra đầu
  // (sai vai, xe/tài xế không sẵn sàng) thì cả đợt không điều, ném lỗi
  // luôn thay vì ghi failed: đó là lỗi của cả đợt, không phải của từng
  // shipment. Dùng cho điều xe theo đợt, nơi dispatch() từng đơn không
  // làm được vì đơn đầu tiên đã đánh dấu tài xế + xe bận.
  async dispatchBatch(
    ids: string[],
    input: DispatchShipmentInput,
    caller: Caller,
    // Thời điểm ghi cho bản ghi: chỉ đường seed lịch sử dùng để lùi
    // thời gian, vắng thì lấy thời điểm hiện tại.
    opts?: { at?: string },
  ): Promise<{
    dispatched: Shipment[];
    failed: { shipmentId: string; reason: string }[];
  }> {
    const driverId = requireNonEmpty(
      input.driverId,
      'Điều xe cần có driverId.',
    );
    const vehicleId = requireNonEmpty(
      input.vehicleId,
      'Điều xe cần có vehicleId.',
    );
    if (ids.length === 0) {
      throw new BadRequestException('Điều xe theo đợt cần ít nhất 1 shipment.');
    }
    // Shipment đầu tiên lấy orderId để ghi audit denied ở bước kiểm tra
    // đầu; không có thì get ném 404, giống dispatch() từng đơn.
    const first = await this.get(ids[0]);
    const now = opts?.at ?? new Date().toISOString();
    const deny = async (reason: string): Promise<never> => {
      await this.audit.append({
        actor: caller.username,
        role: caller.roles[0] ?? '',
        action: 'shipment.transition.denied',
        at: now,
        orderId: first.orderId,
        from: first.status,
        to: 'Đang giao',
        detail: reason,
      });
      throw new ConflictException(reason);
    };
    if (!caller.roles.includes(DISPATCHER_ROLE)) {
      await deny(`Điều xe cần vai ${DISPATCHER_ROLE}.`);
    }
    const vehicle = await this.requireReadyVehicle(vehicleId, deny);
    // Kiểm tra xe trước rồi mới kiểm tra tài xế, giống dispatch() từng
    // đơn, để lần điều xe lỗi ở cả hai vẫn báo lỗi xe trước.
    const driver = await this.requireReadyDriver(driverId, deny);
    const dispatched: Shipment[] = [];
    const failed: { shipmentId: string; reason: string }[] = [];
    for (const id of ids) {
      try {
        const shipment = await this.get(id);
        const denyItem = async (reason: string): Promise<never> => {
          await this.audit.append({
            actor: caller.username,
            role: caller.roles[0] ?? '',
            action: 'shipment.transition.denied',
            at: now,
            orderId: shipment.orderId,
            from: shipment.status,
            to: 'Đang giao',
            detail: reason,
          });
          throw new ConflictException(reason);
        };
        if (
          shipment.status !== 'Chờ điều xe' &&
          shipment.status !== 'Giao thất bại'
        ) {
          await denyItem(
            `Shipment ${id} đang ở trạng thái "${shipment.status}", không điều xe được.`,
          );
        }
        await this.precheckOrderMove(
          shipment.orderId,
          'Đang giao',
          caller,
          false,
          denyItem,
        );
        const from = shipment.status;
        shipment.status = 'Đang giao';
        shipment.driverId = driverId;
        shipment.vehicleId = vehicleId;
        shipment.updatedAt = now;
        shipment.history.push({
          from,
          to: 'Đang giao',
          by: caller.username,
          role: DISPATCHER_ROLE,
          at: now,
        });
        await this.audit.append({
          actor: caller.username,
          role: DISPATCHER_ROLE,
          action: 'shipment.dispatched',
          at: now,
          orderId: shipment.orderId,
          from,
          to: 'Đang giao',
          detail: `Tài xế ${driverId}, xe ${vehicleId}.`,
        });
        await this.store.save(shipment);
        // Shipment đã lưu thì đơn mới theo được: rào chắn "đã điều xe"
        // ở chuyển đơn đọc trạng thái shipment vừa lưu.
        await this.orders.transitionForShipment(
          shipment.orderId,
          { to: 'Đang giao' },
          caller,
          { at: now },
        );
        // Đơn đã sang Đang giao thì ghi sự kiện Nhận đơn.
        await this.recordAutoEvent(
          shipment,
          'Nhận đơn',
          caller.username,
          DISPATCHER_ROLE,
          undefined,
          undefined,
          now,
        );
        dispatched.push(copyShipment(shipment));
      } catch (error) {
        failed.push({
          shipmentId: id,
          reason:
            error instanceof Error
              ? error.message
              : `Không điều được shipment ${id}.`,
        });
      }
    }
    // Chỉ khi có ít nhất 1 shipment điều được thì tài xế + xe mới sang
    // bận, đúng 1 lần cuối cho cả đợt.
    if (dispatched.length > 0) {
      await this.markVehicleBusy(vehicle.id);
      await this.markDriverBusy(driver.id);
    }
    return { dispatched, failed };
  }

  async deliver(
    id: string,
    input: DeliverShipmentInput,
    caller: Caller,
    // Thời điểm ghi cho bản ghi: chỉ đường seed lịch sử dùng để lùi
    // thời gian, vắng thì lấy thời điểm hiện tại.
    opts?: { at?: string },
  ): Promise<Shipment> {
    const shipment = await this.get(id);
    const now = opts?.at ?? new Date().toISOString();
    let proofPhotoKey =
      typeof input.proofPhotoKey === 'string'
        ? input.proofPhotoKey.trim()
        : '';
    const proofPhotoFileId =
      typeof input.proofPhotoFileId === 'string'
        ? input.proofPhotoFileId.trim()
        : '';
    const deny = async (reason: string): Promise<never> => {
      await this.audit.append({
        actor: caller.username,
        role: caller.roles[0] ?? '',
        action: 'shipment.transition.denied',
        at: now,
        orderId: shipment.orderId,
        from: shipment.status,
        to: 'Đã giao',
        detail: reason,
      });
      throw new ConflictException(reason);
    };
    if (proofPhotoFileId !== '') {
      if (!this.storage) {
        await deny(
          'Chưa nối dịch vụ file nên không kiểm tra được proofPhotoFileId.',
        );
      }
      try {
        const file = await this.storage!.getProofPhotoForOrder(
          proofPhotoFileId,
          shipment.orderId,
        );
        proofPhotoKey = file.objectKey;
      } catch (error) {
        await deny(
          error instanceof Error
            ? error.message
            : `File bằng chứng ${proofPhotoFileId} không hợp lệ.`,
        );
      }
    } else if (proofPhotoKey === '') {
      await deny(
        'Giao hàng cần proofPhotoFileId (file đã upload) hoặc proofPhotoKey.',
      );
    }
    if (shipment.status !== 'Đang giao') {
      await deny(
        `Shipment ${id} đang ở trạng thái "${shipment.status}", không giao hàng được.`,
      );
    }
    if (!caller.roles.includes(DRIVER_ROLE)) {
      await deny(`Giao hàng cần vai ${DRIVER_ROLE}.`);
    }
    // Chỉ đúng tài xế được giao cho shipment mới giao hàng được.
    await this.requireShipmentDriver(shipment, caller, deny);
    await this.precheckOrderMove(
      shipment.orderId,
      'Đã giao',
      caller,
      false,
      deny,
    );
    const from = shipment.status;
    shipment.status = 'Đã giao';
    shipment.proofPhotoKey = proofPhotoKey;
    shipment.proofPhotoFileId =
      proofPhotoFileId !== '' ? proofPhotoFileId : null;
    shipment.updatedAt = now;
    shipment.history.push({
      from,
      to: 'Đã giao',
      by: caller.username,
      role: DRIVER_ROLE,
      at: now,
    });
    await this.audit.append({
      actor: caller.username,
      role: DRIVER_ROLE,
      action: 'shipment.delivered',
      at: now,
      orderId: shipment.orderId,
      from,
      to: 'Đã giao',
      detail: `Bằng chứng ${proofPhotoKey}${
        proofPhotoFileId !== '' ? ` (file ${proofPhotoFileId})` : ''
      }.`,
    });
    await this.store.save(shipment);
    // Shipment đã lưu thì đơn mới theo được: rào chắn "có ảnh bằng chứng"
    // ở chuyển đơn đọc trạng thái và proofPhotoKey vừa lưu.
    await this.orders.transitionForShipment(
      shipment.orderId,
      { to: 'Đã giao' },
      caller,
      { at: now },
    );
    // Đơn đã sang Đã giao thì trả xe về Sẵn sàng.
    if (shipment.vehicleId !== null) {
      await this.markVehicleAvailable(shipment.vehicleId);
    }
    // Đơn đã sang Đã giao thì trả tài xế về Sẵn sàng.
    if (shipment.driverId !== null) {
      await this.markDriverAvailable(shipment.driverId);
    }
    // Đơn đã sang Đã giao thì ghi sự kiện Đã giao kèm bằng chứng.
    await this.recordAutoEvent(
      shipment,
      'Đã giao',
      caller.username,
      DRIVER_ROLE,
      undefined,
      proofPhotoKey,
      now,
    );
    return copyShipment(shipment);
  }

  async fail(
    id: string,
    input: FailShipmentInput,
    caller: Caller,
    // Thời điểm ghi cho bản ghi: chỉ đường seed lịch sử dùng để lùi
    // thời gian, vắng thì lấy thời điểm hiện tại.
    opts?: { at?: string },
  ): Promise<Shipment> {
    const reason = requireNonEmpty(
      input.reason,
      'Đánh dấu giao thất bại cần có lý do.',
    );
    const shipment = await this.get(id);
    const now = opts?.at ?? new Date().toISOString();
    const deny = async (denyReason: string): Promise<never> => {
      await this.audit.append({
        actor: caller.username,
        role: caller.roles[0] ?? '',
        action: 'shipment.transition.denied',
        at: now,
        orderId: shipment.orderId,
        from: shipment.status,
        to: 'Giao thất bại',
        detail: denyReason,
      });
      throw new ConflictException(denyReason);
    };
    if (shipment.status !== 'Đang giao') {
      await deny(
        `Shipment ${id} đang ở trạng thái "${shipment.status}", không đánh dấu giao thất bại được.`,
      );
    }
    if (
      !caller.roles.includes(DRIVER_ROLE) &&
      !caller.roles.includes(DISPATCHER_ROLE)
    ) {
      await deny(
        `Đánh dấu giao thất bại cần vai ${DRIVER_ROLE} hoặc ${DISPATCHER_ROLE}.`,
      );
    }
    // Chỉ kiểm tra quyền sở hữu khi người gọi là tài xế: tài xế chỉ báo
    // thất bại cho shipment giao cho mình. Điều phối viên báo thất bại
    // cho shipment bất kỳ nên không kiểm tra.
    if (caller.roles.includes(DRIVER_ROLE)) {
      await this.requireShipmentDriver(shipment, caller, deny);
    }
    await this.precheckOrderMove(
      shipment.orderId,
      'Chờ điều xe',
      caller,
      true,
      deny,
    );
    const from = shipment.status;
    shipment.status = 'Giao thất bại';
    shipment.updatedAt = now;
    shipment.history.push({
      from,
      to: 'Giao thất bại',
      by: caller.username,
      role: caller.roles[0] ?? '',
      at: now,
      reason,
    });
    await this.audit.append({
      actor: caller.username,
      role: caller.roles[0] ?? '',
      action: 'shipment.failed',
      at: now,
      orderId: shipment.orderId,
      from,
      to: 'Giao thất bại',
      detail: `Lý do: ${reason}`,
    });
    await this.store.save(shipment);
    // Đơn quay lại Chờ điều xe là hệ quả của báo cáo thất bại, không phải
    // quyết định của Điều phối viên, nên chuyển đơn cũng do người báo cáo
    // kéo theo (ghi audit với người báo cáo làm actor).
    await this.orders.transitionForShipment(
      shipment.orderId,
      { to: 'Chờ điều xe', reason },
      caller,
      { at: now },
    );
    // Đơn đã quay lại Chờ điều xe thì trả xe về Sẵn sàng, để điều xe lại
    // được phép đổi xe khác.
    if (shipment.vehicleId !== null) {
      await this.markVehicleAvailable(shipment.vehicleId);
    }
    // Đơn đã quay lại Chờ điều xe thì trả tài xế về Sẵn sàng, để điều xe
    // lại được phép đổi tài xế khác.
    if (shipment.driverId !== null) {
      await this.markDriverAvailable(shipment.driverId);
    }
    // Đơn đã quay lại Chờ điều xe thì ghi sự kiện Giao thất bại kèm lý do.
    await this.recordAutoEvent(
      shipment,
      'Giao thất bại',
      caller.username,
      caller.roles[0] ?? '',
      reason,
      undefined,
      now,
    );
    return copyShipment(shipment);
  }

  async cancel(
    id: string,
    input: CancelShipmentInput,
    caller: Caller,
  ): Promise<Shipment> {
    const reason = requireNonEmpty(
      input.reason,
      'Hủy shipment cần có lý do.',
    );
    const shipment = await this.get(id);
    const deny = async (denyReason: string): Promise<never> => {
      await this.audit.append({
        actor: caller.username,
        role: caller.roles[0] ?? '',
        action: 'shipment.transition.denied',
        orderId: shipment.orderId,
        from: shipment.status,
        to: 'Đã hủy',
        detail: denyReason,
      });
      throw new ConflictException(denyReason);
    };
    if (shipment.status !== 'Chờ điều xe') {
      await deny(
        `Shipment ${id} đang ở trạng thái "${shipment.status}", không hủy được.`,
      );
    }
    if (!caller.roles.includes(DISPATCHER_ROLE)) {
      await deny(`Hủy shipment cần vai ${DISPATCHER_ROLE}.`);
    }
    const from = shipment.status;
    const now = new Date().toISOString();
    shipment.status = 'Đã hủy';
    shipment.updatedAt = now;
    shipment.history.push({
      from,
      to: 'Đã hủy',
      by: caller.username,
      role: DISPATCHER_ROLE,
      at: now,
      reason,
    });
    await this.audit.append({
      actor: caller.username,
      role: DISPATCHER_ROLE,
      action: 'shipment.cancelled',
      orderId: shipment.orderId,
      from,
      to: 'Đã hủy',
      detail: `Lý do: ${reason}`,
    });
    await this.store.save(shipment);
    return copyShipment(shipment);
  }

  // Hủy mọi shipment đang chạy của 1 đơn theo ticket đã duyệt (đơn sắp
  // bị hủy/hoàn): 'Chờ điều xe' và 'Đang giao' đều sang 'Đã hủy', trả
  // tài xế và xe về Sẵn sàng khi đang giao. Không qua cancel() thường
  // vì cancel() chỉ nhận 'Chờ điều xe' và cần vai Điều phối viên; ở đây
  // quyền đến từ ticket đã duyệt, người áp là Quản lý/Quản trị viên.
  // Không dùng fail(): fail() ghi sự kiện 'Giao thất bại' và đưa đơn về
  // 'Chờ điều xe', trong khi đơn sắp bị hủy, không quay lại hàng đợi
  // điều xe. Shipment 'Giao thất bại' là lần giao đã kết thúc nên giữ
  // nguyên làm lịch sử. Không ghi sự kiện giao hàng ('Đã hủy' không có
  // trong DeliveryEventType); audit 'shipment.cancelled' là bằng chứng.
  // Idempotent: gọi lại sau khi đã hủy thì không còn shipment đang
  // chạy, trả về rỗng.
  async cancelForOrder(
    orderId: string,
    reason: string,
    caller: Caller,
  ): Promise<Shipment[]> {
    const shipments = await this.store.findByOrderId(orderId);
    const now = new Date().toISOString();
    const cancelled: Shipment[] = [];
    for (const shipment of shipments) {
      if (shipment.status !== 'Chờ điều xe' && shipment.status !== 'Đang giao') {
        continue;
      }
      const from = shipment.status;
      shipment.status = 'Đã hủy';
      shipment.updatedAt = now;
      shipment.history.push({
        from,
        to: 'Đã hủy',
        by: caller.username,
        role: caller.roles[0] ?? '',
        at: now,
        reason,
      });
      await this.audit.append({
        actor: caller.username,
        role: caller.roles[0] ?? '',
        action: 'shipment.cancelled',
        orderId: shipment.orderId,
        from,
        to: 'Đã hủy',
        detail: `Lý do: ${reason}`,
      });
      await this.store.save(shipment);
      if (from === 'Đang giao') {
        if (shipment.vehicleId) {
          await this.markVehicleAvailable(shipment.vehicleId);
        }
        if (shipment.driverId) {
          await this.markDriverAvailable(shipment.driverId);
        }
      }
      cancelled.push(copyShipment(shipment));
    }
    return cancelled;
  }
}
