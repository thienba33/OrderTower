// SPDX-License-Identifier: Apache-2.0
import type { ObjectStorage } from '../storage/storage.types';

export const AUDIT_CHECKPOINT_SINK = 'AUDIT_CHECKPOINT_SINK';

export interface AuditCheckpointSink {
  ensure(): Promise<void>;
  put(key: string, value: unknown): Promise<void>;
  // Trả key replica nếu có; null nếu chưa cấu hình replica.
  putReplica(key: string, value: unknown): Promise<string | null>;
  get(key: string): Promise<unknown>;
  getReplica(key: string): Promise<unknown>;
}

function immutable(): boolean {
  return process.env.AUDIT_WORM_OBJECT_LOCK === 'true';
}

export class ObjectStorageCheckpointSink implements AuditCheckpointSink {
  constructor(
    private readonly objects: ObjectStorage,
    private readonly replica?: ObjectStorage,
  ) {}

  async ensure(): Promise<void> {
    await this.objects.ensureBucket();
    await this.replica?.ensureBucket();
  }

  async put(key: string, value: unknown): Promise<void> {
    await this.objects.put(
      key,
      Buffer.from(JSON.stringify(value)),
      'application/json',
      { immutable: immutable() },
    );
  }

  async putReplica(key: string, value: unknown): Promise<string | null> {
    if (!this.replica) {
      return null;
    }
    await this.replica.put(
      key,
      Buffer.from(JSON.stringify(value)),
      'application/json',
      { immutable: immutable() },
    );
    return key;
  }

  async get(key: string): Promise<unknown> {
    const object = await this.objects.get(key);
    return JSON.parse(object.body.toString('utf8')) as unknown;
  }

  async getReplica(key: string): Promise<unknown> {
    if (!this.replica) {
      throw new Error('Chưa cấu hình replica object storage.');
    }
    const object = await this.replica.get(key);
    return JSON.parse(object.body.toString('utf8')) as unknown;
  }
}

export class InMemoryCheckpointSink implements AuditCheckpointSink {
  private readonly objects = new Map<string, unknown>();
  private readonly replicas = new Map<string, unknown>();

  async ensure(): Promise<void> {
    // Không cần làm gì.
  }

  async put(key: string, value: unknown): Promise<void> {
    this.objects.set(key, JSON.parse(JSON.stringify(value)) as unknown);
  }

  async putReplica(key: string, value: unknown): Promise<string | null> {
    this.replicas.set(key, JSON.parse(JSON.stringify(value)) as unknown);
    return key;
  }

  async get(key: string): Promise<unknown> {
    if (!this.objects.has(key)) {
      throw new Error(`Không tìm thấy checkpoint ${key}.`);
    }
    return JSON.parse(JSON.stringify(this.objects.get(key))) as unknown;
  }

  async getReplica(key: string): Promise<unknown> {
    if (!this.replicas.has(key)) {
      throw new Error(`Không tìm thấy replica checkpoint ${key}.`);
    }
    return JSON.parse(JSON.stringify(this.replicas.get(key))) as unknown;
  }
}
