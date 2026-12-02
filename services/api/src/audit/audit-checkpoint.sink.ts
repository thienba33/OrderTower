// SPDX-License-Identifier: Apache-2.0
import type { ObjectStorage } from '../storage/storage.types';

export const AUDIT_CHECKPOINT_SINK = 'AUDIT_CHECKPOINT_SINK';

export interface AuditCheckpointSink {
  put(key: string, value: unknown): Promise<void>;
  get(key: string): Promise<unknown>;
}

export class ObjectStorageCheckpointSink implements AuditCheckpointSink {
  constructor(private readonly objects: ObjectStorage) {}

  async put(key: string, value: unknown): Promise<void> {
    await this.objects.put(
      key,
      Buffer.from(JSON.stringify(value)),
      'application/json',
    );
  }

  async get(key: string): Promise<unknown> {
    const object = await this.objects.get(key);
    return JSON.parse(object.body.toString('utf8')) as unknown;
  }
}

export class InMemoryCheckpointSink implements AuditCheckpointSink {
  private readonly objects = new Map<string, unknown>();

  async put(key: string, value: unknown): Promise<void> {
    this.objects.set(key, JSON.parse(JSON.stringify(value)) as unknown);
  }

  async get(key: string): Promise<unknown> {
    if (!this.objects.has(key)) {
      throw new Error(`Không tìm thấy checkpoint ${key}.`);
    }
    return JSON.parse(JSON.stringify(this.objects.get(key))) as unknown;
  }
}
