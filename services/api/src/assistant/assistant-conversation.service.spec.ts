// SPDX-License-Identifier: Apache-2.0
import type { Caller } from '../auth/auth.types';
import type { DbService } from '../db/db.service';
import { AssistantConversationService } from './assistant-conversation.service';

const caller: Caller = {
  userId: 'u-admin',
  username: 'demo.admin',
  roles: ['Quản trị viên'],
};
const conversationId = '11111111-1111-4111-8111-111111111111';

describe('AssistantConversationService', () => {
  it('tạo hội thoại mới khi chưa có id', async () => {
    const db = {
      query: jest.fn(async () => ({ rows: [] })),
      withTransaction: jest.fn(),
    } as unknown as DbService;
    const service = new AssistantConversationService(db);

    const result = await service.getOrCreate(caller);

    expect(result.conversationId).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
    );
    expect(result.turns).toEqual([]);
    expect(db.query).toHaveBeenCalledWith(
      expect.stringContaining('INSERT INTO assistant_conversations'),
      expect.arrayContaining([result.conversationId, caller.userId]),
    );
  });

  it('đọc hội thoại cũ theo user', async () => {
    const db = {
      query: jest.fn(async () => ({
        rows: [{ turns: [{ role: 'user', content: 'Xin chào' }] }],
      })),
      withTransaction: jest.fn(),
    } as unknown as DbService;
    const service = new AssistantConversationService(db);

    const result = await service.getOrCreate(caller, conversationId);

    expect(result.conversationId).toBe(conversationId);
    expect(result.turns).toEqual([{ role: 'user', content: 'Xin chào' }]);
    expect(db.query).toHaveBeenCalledWith(
      expect.stringContaining('user_id = $2'),
      [conversationId, caller.userId],
    );
  });

  it('append redact PII, trim 20 lượt và update đúng user', async () => {
    const existing = Array.from({ length: 20 }, (_, index) => ({
      role: index % 2 === 0 ? 'user' : 'assistant',
      content: `turn-${index}`,
    }));
    const update = jest.fn(
      async (_sql: string, _params?: unknown[]) => ({ rows: [] }),
    );
    const db = {
      query: jest.fn(),
      withTransaction: jest.fn(async (fn) =>
        fn({
          query: jest.fn(async (sql: string, params?: unknown[]) => {
            if (sql.includes('SELECT turns')) {
              return { rows: [{ turns: existing }] };
            }
            return update(sql, params);
          }),
        }),
      ),
    } as unknown as DbService;
    const service = new AssistantConversationService(db);

    await service.append(
      caller,
      conversationId,
      { role: 'user', content: 'Gọi 0901234501' },
      { role: 'assistant', content: 'Đã ghi nhận.' },
    );

    expect(update).toHaveBeenCalledTimes(1);
    const params = update.mock.calls[0][1] as unknown[];
    const stored = JSON.parse(params[2] as string) as Array<{
      role: string;
      content: string;
    }>;
    expect(stored).toHaveLength(20);
    expect(stored.at(-2)?.content).toBe('Gọi [SĐT]');
    expect(stored.at(-1)?.content).toBe('Đã ghi nhận.');
  });
});
