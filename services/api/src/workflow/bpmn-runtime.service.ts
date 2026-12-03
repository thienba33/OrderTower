// SPDX-License-Identifier: Apache-2.0
import { randomBytes } from 'node:crypto';
import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Engine, type BpmnEngineExecutionState, type Execution } from 'bpmn-engine';
import type { Caller } from '../auth/auth.types';
import { BpmnService } from './bpmn.service';
import {
  BPMN_RUNTIME_STORE,
  InMemoryBpmnRuntimeStore,
  type BpmnRuntimeStore,
} from './bpmn-runtime.store';
import type {
  BpmnRuntimeInstance,
  BpmnRuntimeRecord,
  BpmnRuntimeStatus,
  BpmnRuntimeTask,
} from './bpmn-runtime.types';
import { WorkflowService } from './workflow.service';

const SNAPSHOT_ATTEMPTS = 100;
const SNAPSHOT_DELAY_MS = 20;

function toPublic(record: BpmnRuntimeRecord): BpmnRuntimeInstance {
  const { state: _state, ...instance } = record;
  return instance;
}

function tasksOf(execution: Execution): BpmnRuntimeTask[] {
  return execution.getPostponed().map((task) => ({
    id: task.id,
    name: task.name ?? task.id,
    type: task.type ?? 'task',
  }));
}

@Injectable()
export class BpmnRuntimeService {
  constructor(
    private readonly bpmn: BpmnService,
    private readonly workflow: WorkflowService,
    @Inject(BPMN_RUNTIME_STORE)
    private readonly store: BpmnRuntimeStore = new InMemoryBpmnRuntimeStore(),
  ) {}

  async start(
    input: {
      definitionId: string;
      version?: string;
      businessKey: string;
      variables?: Record<string, unknown>;
    },
    caller: Caller,
  ): Promise<BpmnRuntimeInstance> {
    if (typeof input.definitionId !== 'string' || input.definitionId.trim() === '') {
      throw new BadRequestException('definitionId là bắt buộc.');
    }
    if (typeof input.businessKey !== 'string' || input.businessKey.trim() === '') {
      throw new BadRequestException('businessKey là bắt buộc.');
    }
    const definition = this.workflow.getDefinition(
      input.definitionId,
      input.version,
    );
    const source = this.bpmn.toXml(definition);
    const id = `BR-${Date.now().toString(36)}-${randomBytes(3).toString('hex')}`;
    const engine = new Engine({ name: id, source });
    let execution: Execution;
    try {
      execution = await engine.execute({
        variables: input.variables ?? {},
      });
    } catch (error) {
      throw new BadRequestException(
        `Không khởi chạy được BPMN runtime: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
    }
    const snapshot = await this.snapshot(engine, execution);
    const state = await engine.getState();
    const record = await this.store.save({
      id,
      definitionId: definition.definitionId,
      version: definition.version,
      businessKey: input.businessKey.trim(),
      status: snapshot.status,
      state,
      tasks: snapshot.tasks,
      createdBy: caller.username,
    });
    return toPublic(record);
  }

  async get(id: string): Promise<BpmnRuntimeInstance> {
    const record = await this.store.findById(id);
    if (!record) {
      throw new NotFoundException(`Không tìm thấy BPMN runtime ${id}.`);
    }
    return toPublic(record);
  }

  async completeTask(
    id: string,
    taskId: string,
    variables: Record<string, unknown> | undefined,
  ): Promise<BpmnRuntimeInstance> {
    const record = await this.store.findById(id);
    if (!record) {
      throw new NotFoundException(`Không tìm thấy BPMN runtime ${id}.`);
    }
    if (record.status !== 'running') {
      throw new ConflictException(
        `BPMN runtime ${id} đang ở trạng thái "${record.status}".`,
      );
    }
    const engine = new Engine().recover(
      record.state as BpmnEngineExecutionState,
    );
    let execution: Execution;
    try {
      execution = await engine.resume({});
    } catch (error) {
      throw new ConflictException(
        `Không khôi phục được BPMN runtime ${id}: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
    }
    const task = execution
      .getPostponed()
      .find((item) => item.id === taskId);
    if (!task) {
      throw new NotFoundException(
        `Không tìm thấy task ${taskId} đang chờ trong runtime ${id}.`,
      );
    }
    try {
      task.signal(variables ?? {});
    } catch (error) {
      throw new ConflictException(
        `Không hoàn thành được task ${taskId}: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
    }
    const snapshot = await this.snapshot(engine, execution, taskId);
    const state = await engine.getState();
    const updated = await this.store.update(
      id,
      state,
      snapshot.tasks,
      snapshot.status,
    );
    return toPublic(updated);
  }

  private async snapshot(
    engine: Engine,
    execution: Execution,
    previousTaskId?: string,
  ): Promise<{ tasks: BpmnRuntimeTask[]; status: BpmnRuntimeStatus }> {
    for (let attempt = 0; attempt < SNAPSHOT_ATTEMPTS; attempt += 1) {
      const tasks = tasksOf(execution);
      const state = await engine.getState();
      const stillHasPrevious =
        previousTaskId !== undefined &&
        tasks.some((task) => task.id === previousTaskId);
      if (!stillHasPrevious || state.state === 'idle') {
        return {
          tasks,
          status: tasks.length > 0 ? 'running' : 'completed',
        };
      }
      await new Promise((resolve) => setTimeout(resolve, SNAPSHOT_DELAY_MS));
    }
    const tasks = tasksOf(execution);
    return {
      tasks,
      status: tasks.length > 0 ? 'running' : 'completed',
    };
  }
}
