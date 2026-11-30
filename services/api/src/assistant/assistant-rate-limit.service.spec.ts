// SPDX-License-Identifier: Apache-2.0
import type { DbService } from '../db/db.service';
import { AssistantRateLimitService } from './assistant-rate-limit.service';

describe('AssistantRateLimitService', () => {
  it('cho phép trong ngưỡng 10/phút', async () => {
    const db = {
      query: jest.fn(async () => ({ rows: [{ count: 1 }] })),
    } as unknown as DbService;
    const service = new AssistantRateLimitService(db);

    const result = await service.consume('demo.dispatcher');

    expect(result.allowed).toBe(true);
    expect(result.count).toBe(1);
    expect(db.query).toHaveBeenCalledWith(
      expect.stringContaining('assistant_rate_limits'),
      expect.arrayContaining(['demo.dispatcher']),
    );
  });

  it('chặn khi vượt 10/phút', async () => {
    const db = {
      query: jest.fn(async () => ({ rows: [{ count: 11 }] })),
    } as unknown as DbService;
    const service = new AssistantRateLimitService(db);

    const result = await service.consume('demo.dispatcher');

    expect(result.allowed).toBe(false);
    expect(result.count).toBe(11);
  });

  it('fail open khi DB lỗi tạm thời', async () => {
    const db = {
      query: jest.fn(async () => {
        throw new Error('db down');
      }),
    } as unknown as DbService;
    const service = new AssistantRateLimitService(db);

    const result = await service.consume('demo.dispatcher');

    expect(result.allowed).toBe(true);
  });

  it('áp dụng ngưỡng riêng cho bucket tenant', async () => {
    const allowedDb = {
      query: jest.fn(async () => ({ rows: [{ count: 60 }] })),
    } as unknown as DbService;
    const allowed = await new AssistantRateLimitService(allowedDb).consume(
      'tenant:default',
      60,
    );
    expect(allowed.allowed).toBe(true);

    const deniedDb = {
      query: jest.fn(async () => ({ rows: [{ count: 61 }] })),
    } as unknown as DbService;
    const denied = await new AssistantRateLimitService(deniedDb).consume(
      'tenant:default',
      60,
    );
    expect(denied.allowed).toBe(false);
  });
});
