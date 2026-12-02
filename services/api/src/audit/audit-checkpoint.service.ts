// SPDX-License-Identifier: Apache-2.0
import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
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

@Injectable()
export class AuditCheckpointService {
  constructor(
    private readonly audit: AuditService,
    @Inject(AUDIT_CHECKPOINT_STORE)
    private readonly store: AuditCheckpointStore = new InMemoryAuditCheckpointStore(),
    @Inject(AUDIT_CHECKPOINT_SINK)
    private readonly sink: AuditCheckpointSink = new InMemoryCheckpointSink(),
  ) {}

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
    await this.sink.put(objectKey, payload);
    return this.store.save({
      seq: latest.seq,
      hash: latest.hash,
      checked: verified.checked,
      objectKey,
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
      objectMatches =
        object !== undefined &&
        Number(object.seq) === checkpoint.seq &&
        object.hash === checkpoint.hash &&
        Number(object.checked) === checkpoint.checked;
    } catch {
      objectMatches = false;
    }
    const chainValid = (await this.audit.verify()).valid;
    return {
      valid: objectMatches && chainValid,
      checkpoint,
      objectMatches,
      chainValid,
    };
  }
}
