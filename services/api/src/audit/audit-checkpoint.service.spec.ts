// SPDX-License-Identifier: Apache-2.0
import { AuditService } from './audit.service';
import {
  InMemoryCheckpointSink,
  type AuditCheckpointSink,
} from './audit-checkpoint.sink';
import { InMemoryAuditCheckpointStore } from './audit-checkpoint.store';
import { AuditCheckpointService } from './audit-checkpoint.service';

function buildService(sink: AuditCheckpointSink = new InMemoryCheckpointSink()) {
  const audit = new AuditService();
  const store = new InMemoryAuditCheckpointStore();
  return {
    audit,
    store,
    sink,
    checkpoints: new AuditCheckpointService(audit, store, sink),
  };
}

describe('AuditCheckpointService', () => {
  it('tạo checkpoint, list và verify khớp object + chuỗi', async () => {
    const { audit, checkpoints } = buildService();
    await audit.append({
      actor: 'seed',
      role: 'Quản trị viên',
      action: 'order.created',
      orderId: 'DH-1',
    });
    const checkpoint = await checkpoints.create('demo.admin');
    expect(checkpoint.seq).toBe(1);
    expect(checkpoint.checked).toBe(1);
    expect(checkpoint.objectKey).toContain('audit-checkpoints/');
    expect(checkpoint.sha256).toMatch(/^[0-9a-f]{64}$/);
    expect(checkpoint.replicaKey).toBe(checkpoint.objectKey);
    const listed = await checkpoints.list();
    expect(listed).toHaveLength(1);
    const result = await checkpoints.verify(checkpoint.id);
    expect(result.valid).toBe(true);
    expect(result.objectMatches).toBe(true);
    expect(result.replicaMatches).toBe(true);
    expect(result.chainValid).toBe(true);
  });

  it('phát hiện object checkpoint bị sửa', async () => {
    const objects = new Map<string, unknown>();
    const replicas = new Map<string, unknown>();
    const sink: AuditCheckpointSink = {
      ensure: async () => undefined,
      put: async (key, value) => {
        objects.set(key, JSON.parse(JSON.stringify(value)));
      },
      putReplica: async (key, value) => {
        replicas.set(key, JSON.parse(JSON.stringify(value)));
        return key;
      },
      get: async (key) => {
        if (!objects.has(key)) throw new Error('missing');
        return objects.get(key);
      },
      getReplica: async (key) => {
        if (!replicas.has(key)) throw new Error('missing');
        return replicas.get(key);
      },
    };
    const { audit, checkpoints } = buildService(sink);
    await audit.append({
      actor: 'seed',
      role: 'Quản trị viên',
      action: 'order.created',
      orderId: 'DH-1',
    });
    const checkpoint = await checkpoints.create('demo.admin');
    const object = objects.get(checkpoint.objectKey) as {
      hash: string;
    };
    object.hash = '0'.repeat(64);
    const result = await checkpoints.verify(checkpoint.id);
    expect(result.valid).toBe(false);
    expect(result.objectMatches).toBe(false);
  });

  it('phát hiện replica checkpoint bị sửa', async () => {
    const objects = new Map<string, unknown>();
    const replicas = new Map<string, unknown>();
    const sink: AuditCheckpointSink = {
      ensure: async () => undefined,
      put: async (key, value) => {
        objects.set(key, JSON.parse(JSON.stringify(value)));
      },
      putReplica: async (key, value) => {
        replicas.set(key, JSON.parse(JSON.stringify(value)));
        return key;
      },
      get: async (key) => {
        if (!objects.has(key)) throw new Error('missing');
        return objects.get(key);
      },
      getReplica: async (key) => {
        if (!replicas.has(key)) throw new Error('missing');
        return replicas.get(key);
      },
    };
    const { audit, checkpoints } = buildService(sink);
    await audit.append({
      actor: 'seed',
      role: 'Quản trị viên',
      action: 'order.created',
      orderId: 'DH-1',
    });
    const checkpoint = await checkpoints.create('demo.admin');
    const replica = replicas.get(checkpoint.replicaKey as string) as {
      hash: string;
    };
    replica.hash = '1'.repeat(64);
    const result = await checkpoints.verify(checkpoint.id);
    expect(result.valid).toBe(false);
    expect(result.objectMatches).toBe(true);
    expect(result.replicaMatches).toBe(false);
  });

  it('từ chối khi chưa có audit hoặc limit sai', async () => {
    const { checkpoints } = buildService();
    await expect(checkpoints.create('demo.admin')).rejects.toThrow(
      'Chưa có bản ghi audit',
    );
    await expect(checkpoints.list(0)).rejects.toThrow('limit phải là');
  });
});
