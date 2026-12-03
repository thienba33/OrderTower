// SPDX-License-Identifier: Apache-2.0
import { createHash } from 'node:crypto';
import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  OnModuleInit,
} from '@nestjs/common';
import { AuditService } from './audit.service';
import {
  AUDIT_CHECKPOINT_SINK,
  InMemoryCheckpointSink,
  type AuditCheckpointSink,
} from './audit-checkpoint.sink';
import {
  AUDIT_CHECKPOINT_STORE,
  InMemoryAuditCheckpointStore,
  type AuditCheckpointStore,
} from './audit-checkpoint.store';
import type {
  AuditCheckpoint,
  AuditCheckpointVerifyResult,
} from './audit-checkpoint.types';

function sha256(value: string): string {
  return createHash('sha256').update(value).digest('hex');
}

@Injectable()
export class AuditCheckpointService implements OnModuleInit {
  private readonly logger = new Logger(AuditCheckpointService.name);

  constructor(
    private readonly audit: AuditService,
    @Inject(AUDIT_CHECKPOINT_STORE)
    private readonly store: AuditCheckpointStore = new InMemoryAuditCheckpointStore(),
    @Inject(AUDIT_CHECKPOINT_SINK)
    private readonly sink: AuditCheckpointSink = new InMemoryCheckpointSink(),
  ) {}

  async onModuleInit(): Promise<void> {
    try {
      await this.sink.ensure();
    } catch (error) {
      this.logger.warn(
        `Không chuẩn bị được checkpoint sink: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
    }
  }

  async create(createdBy: string): Promise<AuditCheckpoint> {
    const actor = createdBy.trim();
    if (actor === '') {
      throw new BadRequestException('createdBy là bắt buộc.');
    }
    const latest = await this.audit.latest();
    if (!latest) {
      throw new BadRequestException('Chưa có bản ghi audit để tạo checkpoint.');
    }
    const verified = await this.audit.verify();
    if (!verified.valid) {
      throw new ConflictException(
        `Chuỗi audit không hợp lệ tại seq ${verified.brokenAt ?? '?'}.`,
      );
    }
    const at = new Date().toISOString();
    const objectKey = `audit-checkpoints/${at.replace(/[:.]/g, '-')}-${latest.seq}.json`;
    const payload = {
      seq: latest.seq,
      hash: latest.hash,
      checked: verified.checked,
      at,
      createdBy: actor,
    };
    const payloadHash = sha256(JSON.stringify(payload));
    await this.sink.put(objectKey, payload);
    const replicaKey = await this.sink.putReplica(objectKey, payload);
    return this.store.save({
      seq: latest.seq,
      hash: latest.hash,
      checked: verified.checked,
      objectKey,
      replicaKey,
      sha256: payloadHash,
      createdBy: actor,
    });
  }

  async list(limit = 50): Promise<AuditCheckpoint[]> {
    if (!Number.isInteger(limit) || limit < 1 || limit > 200) {
      throw new BadRequestException('limit phải là số nguyên từ 1 đến 200.');
    }
    return this.store.list(limit);
  }

  async verify(id: number): Promise<AuditCheckpointVerifyResult> {
    if (!Number.isInteger(id) || id < 1) {
      throw new BadRequestException('id phải là số nguyên dương.');
    }
    const checkpoint = await this.store.findById(id);
    if (!checkpoint) {
      throw new NotFoundException(`Không tìm thấy checkpoint ${id}.`);
    }
    let objectMatches = false;
    try {
      const object = (await this.sink.get(checkpoint.objectKey)) as
        | Record<string, unknown>
        | undefined;
      const objectHash = sha256(JSON.stringify(object));
      objectMatches =
        object !== undefined &&
        Number(object.seq) === checkpoint.seq &&
        object.hash === checkpoint.hash &&
        Number(object.checked) === checkpoint.checked &&
        (checkpoint.sha256 === '' || objectHash === checkpoint.sha256);
    } catch {
      objectMatches = false;
    }
    let replicaMatches = true;
    if (checkpoint.replicaKey) {
      try {
        const replica = (await this.sink.getReplica(checkpoint.replicaKey)) as
          | Record<string, unknown>
          | undefined;
        replicaMatches =
          replica !== undefined &&
          Number(replica.seq) === checkpoint.seq &&
          replica.hash === checkpoint.hash &&
          Number(replica.checked) === checkpoint.checked &&
          (checkpoint.sha256 === '' ||
            sha256(JSON.stringify(replica)) === checkpoint.sha256);
      } catch {
        replicaMatches = false;
      }
    }
    const chainValid = (await this.audit.verify()).valid;
    return {
      valid: objectMatches && replicaMatches && chainValid,
      checkpoint,
      objectMatches,
      replicaMatches,
      chainValid,
    };
  }
}
