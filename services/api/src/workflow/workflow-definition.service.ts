// SPDX-License-Identifier: Apache-2.0
import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { AuditService } from '../audit/audit.service';
import type { Caller } from '../auth/auth.types';
import { OmsClientService } from '../oms-client/oms-client.service';
import { BpmnService } from './bpmn.service';
import {
  WORKFLOW_DEFINITION_STORE,
  type WorkflowDefinitionStore,
} from './workflow-definition.store';
import { WorkflowService } from './workflow.service';
import type { WorkflowDefinition } from './workflow.types';

function nextNumericVersion(versions: string[]): string {
  const numbers = versions
    .map((version) => Number(version))
    .filter((value) => Number.isInteger(value) && value > 0);
  return String(numbers.length > 0 ? Math.max(...numbers) + 1 : 1);
}

@Injectable()
export class WorkflowDefinitionService {
  private readonly logger = new Logger(WorkflowDefinitionService.name);

  constructor(
    private readonly bpmn: BpmnService,
    private readonly workflow: WorkflowService,
    @Inject(WORKFLOW_DEFINITION_STORE)
    private readonly store: WorkflowDefinitionStore,
    private readonly audit: AuditService,
    @Optional()
    private readonly oms?: OmsClientService,
  ) {}

  // Nhập BPMN thành một version JSON mới. Engine hiện tại vẫn chạy state
  // machine JSON; version mới đi qua quy trình deployment approval như file.
  async importBpmn(
    xml: string,
    reason: string | undefined,
    caller: Caller,
  ): Promise<WorkflowDefinition> {
    const definition = this.bpmn.fromXml(xml);
    this.assertValid(definition);

    let existing: string[] = [];
    try {
      existing = this.workflow.listVersions(definition.definitionId);
    } catch (error) {
      if (!(error instanceof NotFoundException)) {
        throw error;
      }
    }
    const requested = definition.version.trim();
    const version =
      requested === '' || requested === 'draft'
        ? nextNumericVersion(existing)
        : requested;
    if (existing.includes(version)) {
      throw new ConflictException(
        `Definition ${definition.definitionId} v${version} đã tồn tại.`,
      );
    }
    definition.version = version;

    const imported = await this.importDefinition(definition, caller, {
      source: 'bpmn',
      reason,
      audit: true,
    });
    if (this.oms && process.env.DB_APP_ROLE !== 'oms') {
      try {
        await this.oms.importWorkflowDefinition(imported, caller);
      } catch (error) {
        this.logger.error(
          `Không đồng bộ được definition ${imported.definitionId} v${imported.version} sang OMS: ${
            error instanceof Error ? error.message : String(error)
          }`,
        );
      }
    }
    return imported;
  }

  // Lưu definition đã chuẩn hóa. Dùng cho import BPMN ở core và đồng bộ sang
  // OMS; nếu version đã có thì trả bản đã lưu để retry idempotent.
  async importDefinition(
    definition: WorkflowDefinition,
    caller: Caller,
    options: { source?: string; reason?: string; audit?: boolean } = {},
  ): Promise<WorkflowDefinition> {
    this.assertValid(definition);
    const existing = await this.store.find(
      definition.definitionId,
      definition.version,
    );
    if (existing) {
      this.registerIfMissing(existing);
      return existing;
    }
    const saved = await this.store.save(
      definition,
      options.source ?? 'bpmn',
      caller.username,
    );
    if (!saved) {
      const stored = await this.store.find(
        definition.definitionId,
        definition.version,
      );
      if (stored) {
        this.registerIfMissing(stored);
        return stored;
      }
      throw new ConflictException(
        `Definition ${definition.definitionId} v${definition.version} đã tồn tại trong DB.`,
      );
    }
    this.registerIfMissing(definition);
    if (options.audit !== false) {
      await this.audit.append({
        actor: caller.username,
        role: caller.roles[0] ?? '',
        action: 'workflow.definition.imported',
        orderId: definition.definitionId,
        from: null,
        to: definition.version,
        detail: `Nguồn ${options.source ?? 'bpmn'}${options.reason ? `: ${options.reason}` : ''}`,
      });
    }
    return definition;
  }

  private registerIfMissing(definition: WorkflowDefinition): void {
    try {
      this.workflow.registerDefinition(definition);
    } catch (error) {
      if (!(error instanceof ConflictException)) {
        throw error;
      }
    }
  }

  private assertValid(definition: WorkflowDefinition): void {
    if (definition.states.length === 0) {
      throw new BadRequestException('BPMN không có trạng thái nào.');
    }
    if (new Set(definition.states).size !== definition.states.length) {
      throw new BadRequestException('BPMN có trạng thái trùng tên.');
    }
    const seen = new Set<string>();
    for (const transition of definition.transitions) {
      if (
        !definition.states.includes(transition.from) ||
        !definition.states.includes(transition.to)
      ) {
        throw new BadRequestException(
          `Transition ${transition.from} → ${transition.to} tham chiếu trạng thái không tồn tại.`,
        );
      }
      if (!transition.role.trim() || !transition.guard.trim()) {
        throw new BadRequestException(
          `Transition ${transition.from} → ${transition.to} cần role và guard.`,
        );
      }
      const key = `${transition.from}->${transition.to}`;
      if (seen.has(key)) {
        throw new BadRequestException(`Transition ${key} bị trùng.`);
      }
      seen.add(key);
    }
  }
}
