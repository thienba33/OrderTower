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
import type { Queryable } from '../db/db.types';
import { computeNextNumber } from '../db/id-counter';
import { IdSequenceService } from '../db/id-sequence';
import type {
  StartInstanceInput,
  TransitionInstanceInput,
  WorkflowInstance,
  WorkflowInstanceStatus,
  WorkflowInstanceStore,
} from './instance.types';
import { WorkflowTransitionDeniedError } from './instance.types';
import { WORKFLOW_INSTANCE_STORE } from './instance.store';
import { WorkflowService } from './workflow.service';

function copyInstance(instance: WorkflowInstance): WorkflowInstance {
  return JSON.parse(JSON.stringify(instance)) as WorkflowInstance;
}

// Quản lý vòng đời instance: bắt đầu, chuyển trạng thái, tạm dừng, tiếp tục,
// kết thúc. Mọi sự kiện đều ghi audit. Trạng thái luồng chỉ đổi qua đây,
// không ai được sửa trực tiếp currentState từ bên ngoài. Người gọi (caller)
// lấy từ token Keycloak, không nhận actor/role từ body.
@Injectable()
export class WorkflowInstanceService implements OnModuleInit {
  private nextNumber = 1001;

  constructor(
    private readonly workflow: WorkflowService,
    private readonly audit: AuditService,
    @Inject(WORKFLOW_INSTANCE_STORE)
    private readonly store: WorkflowInstanceStore,
    // Bộ đếm DB cho WF-*; optional để unit test dựng service thủ công vẫn
    // dùng bộ đếm trong bộ nhớ.
    @Optional()
    private readonly idSequence?: IdSequenceService,
  ) {}

  // Tiếp tục số thứ tự từ kho: instance đã có WF-1001 thì instance mới là
  // WF-1002, không quay về WF-1001 sau khi khởi động lại.
  async onModuleInit(): Promise<void> {
    const instances = await this.store.list();
    this.nextNumber = computeNextNumber(
      instances.map((instance) => instance.id),
      'WF',
    );
  }

  async start(
    input: StartInstanceInput,
    caller: Caller,
    // Thời điểm ghi cho bản ghi: chỉ đường seed lịch sử dùng để lùi
    // thời gian, vắng thì lấy thời điểm hiện tại. client dùng để tạo
    // instance trong cùng transaction với đơn.
    opts?: { at?: string; client?: Queryable },
  ): Promise<WorkflowInstance> {
    if (typeof input.definitionId !== 'string' || input.definitionId.trim() === '') {
      throw new BadRequestException('definitionId là bắt buộc, dạng chuỗi.');
    }
    if (typeof input.businessKey !== 'string' || input.businessKey.trim() === '') {
      throw new BadRequestException('businessKey là bắt buộc, dạng chuỗi.');
    }
    if (
      input.context !== undefined &&
      (typeof input.context !== 'object' ||
        input.context === null ||
        Array.isArray(input.context))
    ) {
      throw new BadRequestException('context phải là 1 object khi có.');
    }
    const definition = this.workflow.getDefinition(input.definitionId);
    if (
      await this.store.findByBusinessKey(
        input.definitionId,
        input.businessKey,
        opts?.client,
      )
    ) {
      throw new ConflictException(
        `Đã có instance của luồng "${input.definitionId}" cho businessKey "${input.businessKey}".`,
      );
    }
    const now = opts?.at ?? new Date().toISOString();
    const initialState = this.workflow.getInitialState(input.definitionId);
    const nextNumber = this.idSequence
      ? await this.idSequence.next(
          'workflow:WF',
          this.nextNumber,
          opts?.client,
        )
      : this.nextNumber;
    this.nextNumber = nextNumber + 1;
    const instance: WorkflowInstance = {
      id: `WF-${String(nextNumber).padStart(4, '0')}`,
      definitionId: definition.definitionId,
      definitionVersion: definition.version,
      businessKey: input.businessKey,
      currentState: initialState,
      status: 'active',
      context: input.context ? { ...input.context } : {},
      history: [
        {
          from: null,
          to: initialState,
          by: caller.username,
          role: caller.roles[0] ?? '',
          at: now,
        },
      ],
      createdAt: now,
      updatedAt: now,
    };
    await this.store.save(instance, opts?.client);
    await this.audit.append(
      {
        actor: caller.username,
        role: caller.roles[0] ?? '',
        action: 'workflow.instance.started',
        at: now,
        // Audit log dùng chung trường orderId cho mã thực thể nghiệp vụ.
        orderId: input.businessKey,
        from: null,
        to: initialState,
        detail: `Luồng ${definition.definitionId} v${definition.version}.`,
      },
      opts?.client,
    );
    return copyInstance(instance);
  }

  async get(
    id: string,
    client?: Queryable,
    forUpdate = false,
  ): Promise<WorkflowInstance> {
    const instance = await this.store.findById(id, client, forUpdate);
    if (!instance) {
      throw new NotFoundException(`Không tìm thấy workflow instance ${id}.`);
    }
    return instance;
  }

  async findByBusinessKey(
    definitionId: string,
    businessKey: string,
    client?: Queryable,
    forUpdate = false,
  ): Promise<WorkflowInstance | null> {
    return this.store.findByBusinessKey(
      definitionId,
      businessKey,
      client,
      forUpdate,
    );
  }

  async list(filters: {
    definitionId?: string;
    businessKey?: string;
    status?: WorkflowInstanceStatus;
  }): Promise<WorkflowInstance[]> {
    const instances = await this.store.list();
    return instances.filter(
      (instance) =>
        (filters.definitionId === undefined ||
          instance.definitionId === filters.definitionId) &&
        (filters.businessKey === undefined ||
          instance.businessKey === filters.businessKey) &&
        (filters.status === undefined || instance.status === filters.status),
    );
  }

  // skipRoleCheck chỉ dùng cho chuyển đơn theo sự kiện shipment: vai đã
  // kiểm ở quy tắc shipment (điều xe cần Điều phối viên, giao hàng cần
  // Tài xế, giao thất bại cần 1 trong 2), còn chuyển đơn chỉ là hệ quả.
  // Endpoint chuyển instance trực tiếp không bao giờ bỏ kiểm tra vai.
  async transition(
    id: string,
    input: TransitionInstanceInput,
    caller: Caller,
    options?: {
      skipRoleCheck?: boolean;
      // Thời điểm ghi cho bản ghi: chỉ đường seed lịch sử dùng để lùi
      // thời gian, vắng thì lấy thời điểm hiện tại.
      at?: string;
      // client dùng để đọc/ghi instance + audit trong transaction của đơn.
      client?: Queryable;
      // deferDenialAudit: transaction ngoài sẽ rollback; service ngoài ghi
      // audit denial sau khi rollback để không giữ khóa hàng.
      deferDenialAudit?: boolean;
    },
  ): Promise<WorkflowInstance> {
    if (typeof input.to !== 'string' || input.to.trim() === '') {
      throw new BadRequestException('to là bắt buộc, dạng chuỗi.');
    }
    const instance = await this.get(id, options?.client, true);
    const now = options?.at ?? new Date().toISOString();
    const deny = async (reason: string): Promise<never> => {
      if (options?.deferDenialAudit) {
        throw new WorkflowTransitionDeniedError(reason);
      }
      await this.audit.append(
        {
          actor: caller.username,
          role: caller.roles[0] ?? '',
          action: 'workflow.instance.transition.denied',
          at: now,
          orderId: instance.businessKey,
          from: instance.currentState,
          to: input.to,
          detail: reason,
        },
        options?.client,
      );
      throw new ConflictException(reason);
    };
    if (instance.status !== 'active') {
      await deny(
        `Instance ${id} đang ở trạng thái "${instance.status}", không chuyển được.`,
      );
    }
    const check = this.workflow.canTransition(
      instance.definitionId,
      instance.currentState,
      input.to,
      options?.skipRoleCheck ? undefined : caller.roles,
      instance.definitionVersion,
    );
    if (!check.allowed) {
      await deny(check.reason ?? 'Chuyển trạng thái không được phép.');
    }
    const from = instance.currentState;
    // Vai ghi vào lịch sử là vai được phép chuyển theo định nghĩa.
    const role = check.requiredRole ?? caller.roles[0] ?? '';
    instance.currentState = input.to;
    instance.updatedAt = now;
    if (
      this.workflow.isTerminalState(
        instance.definitionId,
        input.to,
        instance.definitionVersion,
      )
    ) {
      instance.status = 'completed';
    }
    instance.history.push({
      from,
      to: input.to,
      by: caller.username,
      role,
      at: now,
      ...(input.reason ? { reason: input.reason } : {}),
      ...(input.handling ? { handling: input.handling } : {}),
    });
    const detailParts: string[] = [];
    if (input.handling) {
      detailParts.push(`Hướng xử lý: ${input.handling}`);
    }
    if (input.reason) {
      detailParts.push(`Lý do: ${input.reason}`);
    }
    await this.audit.append(
      {
        actor: caller.username,
        role,
        action: 'workflow.instance.transition',
        at: now,
        orderId: instance.businessKey,
        from,
        to: input.to,
        detail: detailParts.join('; '),
      },
      options?.client,
    );
    await this.store.save(instance, options?.client);
    return copyInstance(instance);
  }

  // Bù trừ khi OMS không lưu được order sau khi transition đã commit ở core.
  // Chỉ lùi đúng 1 bước và chỉ khi trạng thái hiện tại khớp expectedTo.
  async revertTransition(
    id: string,
    expectedTo: string,
    caller: Caller,
    reason?: string,
  ): Promise<WorkflowInstance> {
    const instance = await this.get(id);
    if (instance.status !== 'active' && instance.status !== 'completed') {
      throw new ConflictException(
        `Instance ${id} đang ở trạng thái "${instance.status}", không bù trừ được.`,
      );
    }
    if (instance.currentState !== expectedTo) {
      throw new ConflictException(
        `Instance ${id} đang ở "${instance.currentState}", không phải "${expectedTo}".`,
      );
    }
    const last = instance.history[instance.history.length - 1];
    if (!last || last.to !== expectedTo || last.from === null) {
      throw new ConflictException(
        `Không tìm thấy bước chuyển "${expectedTo}" để bù trừ.`,
      );
    }
    const now = new Date().toISOString();
    instance.currentState = last.from;
    instance.status = 'active';
    instance.updatedAt = now;
    instance.history.pop();
    await this.store.save(instance);
    await this.audit.append({
      actor: caller.username,
      role: caller.roles[0] ?? '',
      action: 'workflow.instance.transition.reverted',
      at: now,
      orderId: instance.businessKey,
      from: expectedTo,
      to: last.from,
      detail: reason ?? '',
    });
    return copyInstance(instance);
  }

  async suspend(
    id: string,
    caller: Caller,
    reason?: string,
  ): Promise<WorkflowInstance> {
    if (reason !== undefined && typeof reason !== 'string') {
      throw new BadRequestException('reason phải là dạng chuỗi khi có.');
    }
    const instance = await this.get(id);
    if (instance.status !== 'active') {
      throw new ConflictException(
        `Instance ${id} đang ở trạng thái "${instance.status}", không tạm dừng được.`,
      );
    }
    const now = new Date().toISOString();
    instance.status = 'suspended';
    instance.updatedAt = now;
    instance.history.push({
      from: instance.currentState,
      to: instance.currentState,
      by: caller.username,
      role: caller.roles[0] ?? '',
      at: now,
      ...(reason ? { reason } : {}),
    });
    await this.audit.append({
      actor: caller.username,
      role: caller.roles[0] ?? '',
      action: 'workflow.instance.suspended',
      orderId: instance.businessKey,
      from: instance.currentState,
      to: instance.currentState,
      detail: reason ?? '',
    });
    await this.store.save(instance);
    return copyInstance(instance);
  }

  async resume(id: string, caller: Caller): Promise<WorkflowInstance> {
    const instance = await this.get(id);
    if (instance.status !== 'suspended') {
      throw new ConflictException(
        `Instance ${id} đang ở trạng thái "${instance.status}", không tiếp tục được.`,
      );
    }
    const now = new Date().toISOString();
    instance.status = 'active';
    instance.updatedAt = now;
    instance.history.push({
      from: instance.currentState,
      to: instance.currentState,
      by: caller.username,
      role: caller.roles[0] ?? '',
      at: now,
    });
    await this.audit.append({
      actor: caller.username,
      role: caller.roles[0] ?? '',
      action: 'workflow.instance.resumed',
      orderId: instance.businessKey,
      from: instance.currentState,
      to: instance.currentState,
      detail: '',
    });
    await this.store.save(instance);
    return copyInstance(instance);
  }

  // Áp quyết định ngoài định nghĩa workflow (ticket hủy/hoàn đã duyệt):
  // định nghĩa đơn hàng chỉ cho "Hủy" từ "Mới tạo"/"Đã kiểm tra" và
  // "Hoàn" từ "Đã giao", nên transition() (kiểm canTransition theo
  // định nghĩa) luôn từ chối áp ticket cho đơn ở trạng thái khác. Đường
  // này không dùng định nghĩa mà chỉ kiểm 2 điều kiện an toàn: instance
  // đang active và trạng thái đích là trạng thái cuối (không có chuyển
  // ra). Ghi lịch sử + audit y như chuyển thường để đơn và instance
  // không lệch nhau; đơn áp xong thì instance cũng xong (completed).
  // Quyền duyệt/áp nằm ở TicketsService, method này không tự kiểm vai.
  async applyExternalDecision(
    id: string,
    to: string,
    caller: Caller,
    options?: {
      reason?: string;
      handling?: string;
      at?: string;
      client?: Queryable;
    },
  ): Promise<WorkflowInstance> {
    const instance = await this.get(id, options?.client, true);
    const now = options?.at ?? new Date().toISOString();
    if (instance.status !== 'active') {
      throw new ConflictException(
        `Workflow instance ${id} đang ở trạng thái "${instance.status}", không áp được quyết định ngoài.`,
      );
    }
    if (
      !this.workflow.isTerminalState(
        instance.definitionId,
        to,
        instance.definitionVersion,
      )
    ) {
      throw new ConflictException(
        `Không áp được quyết định ngoài sang "${to}" vì trạng thái này không phải trạng thái cuối.`,
      );
    }
    const from = instance.currentState;
    const role = caller.roles[0] ?? '';
    instance.currentState = to;
    instance.status = 'completed';
    instance.updatedAt = now;
    instance.history.push({
      from,
      to,
      by: caller.username,
      role,
      at: now,
      ...(options?.reason ? { reason: options.reason } : {}),
      ...(options?.handling ? { handling: options.handling } : {}),
    });
    await this.audit.append(
      {
        actor: caller.username,
        role,
        action: 'workflow.instance.transition',
        at: now,
        orderId: instance.businessKey,
        from,
        to,
        detail: [
          options?.reason ? `Lý do: ${options.reason}.` : null,
          options?.handling ? `Hướng xử lý: ${options.handling}.` : null,
        ]
          .filter((part): part is string => part !== null)
          .join(' '),
      },
      options?.client,
    );
    await this.store.save(instance, options?.client);
    return copyInstance(instance);
  }

  async terminate(
    id: string,
    caller: Caller,
    reason: string,
  ): Promise<WorkflowInstance> {
    if (typeof reason !== 'string' || reason.trim() === '') {
      throw new BadRequestException('Kết thúc instance cần có lý do.');
    }
    const instance = await this.get(id);
    if (instance.status !== 'active' && instance.status !== 'suspended') {
      throw new ConflictException(
        `Instance ${id} đang ở trạng thái "${instance.status}", không kết thúc được.`,
      );
    }
    const now = new Date().toISOString();
    instance.status = 'terminated';
    instance.updatedAt = now;
    instance.history.push({
      from: instance.currentState,
      to: instance.currentState,
      by: caller.username,
      role: caller.roles[0] ?? '',
      at: now,
      reason,
    });
    await this.audit.append({
      actor: caller.username,
      role: caller.roles[0] ?? '',
      action: 'workflow.instance.terminated',
      orderId: instance.businessKey,
      from: instance.currentState,
      to: instance.currentState,
      detail: `Lý do: ${reason}`,
    });
    await this.store.save(instance);
    return copyInstance(instance);
  }
}
