// SPDX-License-Identifier: Apache-2.0
import { AssistantService } from './assistant.service';
import type { ApprovalService } from '../approvals/approval.service';
import type { ArchiveService } from '../archive/archive.service';
import type { AuditService } from '../audit/audit.service';
import type { Caller } from '../auth/auth.types';
import type { BiService } from '../bi/bi.service';
import type { DbService } from '../db/db.service';
import type { InventoryService } from '../inventory/inventory.service';
import type { NotificationsService } from '../notifications/notification.service';
import type { WorkflowTaskService } from '../workflow/task.service';
import type { CloudflareAiService } from './cloudflare-ai.service';

const caller: Caller = {
  userId: 'u-admin',
  username: 'demo.admin',
  roles: ['Quản trị viên'],
};

function task(orderId: string, slaState: 'overdue' | 'due-soon') {
  return {
    id: `WF-${orderId}`,
    instanceId: `WF-${orderId}`,
    definitionId: 'order-flow',
    definitionVersion: '2',
    businessKey: orderId,
    currentState: 'Chờ kho',
    availableTransitions: [],
    dueAt: '2026-11-27T08:00:00.000Z',
    slaState,
    ageMinutes: 60,
    updatedAt: '2026-11-27T07:00:00.000Z',
  };
}

function makeService(aiChat: () => Promise<string | null>) {
  const db = {
    query: jest.fn(async () => ({
      rows: [
        { state: 'Chờ kho', count: 12 },
        { state: 'Hoàn', count: 64 },
      ],
    })),
  } as unknown as DbService;
  const workflow = {
    list: jest.fn(async () => [
      task('DH-1001', 'overdue'),
      task('DH-1002', 'due-soon'),
    ]),
  } as unknown as WorkflowTaskService;
  const approvals = {
    list: jest.fn(async () => [
      {
        id: 'AP-1001',
        type: 'order.edit.closed',
        subjectId: 'DH-1001',
        reason: 'Sửa đơn',
        requestedBy: 'demo.dispatcher',
        requestedAt: '2026-11-27T08:00:00.000Z',
        status: 'pending',
        decidedBy: null,
        decidedAt: null,
        decisionReason: null,
        appliedAt: null,
      },
    ]),
  } as unknown as ApprovalService;
  const bi = {
    listRecommendations: jest.fn(async () => [
      {
        id: 'DX-1001',
        anomalyKey: 'ton-kho-sap-het:NM-25',
        type: 'ton-kho-sap-het',
        sku: 'NM-25',
        channelId: null,
        title: 'SKU sắp hết',
        action: 'Nhập thêm',
        reason: 'Tồn kho thấp',
        inputs: {},
        status: 'Chờ duyệt',
        decidedBy: null,
        decidedAt: null,
        decisionReason: null,
        createdAt: '2026-11-27T08:00:00.000Z',
        updatedAt: '2026-11-27T08:00:00.000Z',
      },
    ]),
  } as unknown as BiService;
  const notifications = {
    list: jest.fn(async () => ({
      items: [
        {
          id: 1,
          type: 'sla.overdue',
          title: 'Task quá hạn',
          body: 'Đơn quá hạn',
          entityType: 'order',
          entityId: 'DH-1001',
          actionHref: '/orders/DH-1001',
          audienceRole: 'Nhân viên kho',
          audienceUser: null,
          readAt: null,
          createdAt: '2026-11-27T08:00:00.000Z',
        },
      ],
      unreadCount: 1,
    })),
  } as unknown as NotificationsService;
  const inventory = {
    list: jest.fn(async () => [
      { sku: 'NM-25', name: 'Nệm', unit: 'cái', unitPrice: 100, stock: 3, reserved: 1 },
    ]),
  } as unknown as InventoryService;
  const archive = {
    summary: jest.fn(async () => ({
      ordersInOltp: 112,
      archivedOrders: 77,
      runCount: 2,
      coldBytes: 16557,
      lastRun: { id: 'AR-1002' },
    })),
  } as unknown as ArchiveService;
  const audit = { append: jest.fn(async () => ({})) } as unknown as AuditService;
  const ai = {
    enabled: true,
    modelName: '@cf/meta/llama-3.3-70b-instruct-fp8-fast',
    chat: jest.fn(aiChat),
  } as unknown as CloudflareAiService;

  return new AssistantService(
    db,
    workflow,
    approvals,
    bi,
    notifications,
    inventory,
    archive,
    audit,
    ai,
  );
}

describe('AssistantService', () => {
  it('dùng AI và lọc citation bịa', async () => {
    const service = makeService(async () =>
      JSON.stringify({
        answer: 'Đơn DH-1001 đang quá hạn và cần kho xử lý.',
        citationIds: ['order:DH-1001', 'order:DH-9999'],
      }),
    );

    const result = await service.query(caller, {
      question: 'Đơn nào đang quá hạn?',
    });

    expect(result.mode).toBe('ai');
    expect(result.answer).toContain('DH-1001');
    expect(result.citations.map((item) => item.id)).toEqual(['order:DH-1001']);
    expect(result.model).toContain('llama-3.3');
  });

  it('fallback luật khi AI tắt/lỗi và vẫn có citation', async () => {
    const service = makeService(async () => null);

    const result = await service.query(caller, {
      question: 'Đơn nào quá hạn?',
    });

    expect(result.mode).toBe('rules');
    expect(result.answer).toContain('task quá hạn');
    expect(result.citations.some((item) => item.id === 'order:DH-1001')).toBe(
      true,
    );
  });

  it('trả lời duyệt và tồn kho bằng luật', async () => {
    const service = makeService(async () => null);

    const approval = await service.query(caller, {
      question: 'Có gì đang chờ duyệt?',
    });
    expect(approval.answer).toContain('AP-1001');
    expect(approval.citations.some((item) => item.id === 'approval:AP-1001')).toBe(
      true,
    );

    const stock = await service.query(caller, {
      question: 'SKU nào sắp hết hàng?',
    });
    expect(stock.answer).toContain('NM-25');
    expect(stock.citations.some((item) => item.id === 'inventory:NM-25')).toBe(
      true,
    );
  });

  it('chặn câu hỏi quá ngắn', async () => {
    const service = makeService(async () => null);
    await expect(service.query(caller, { question: 'a' })).rejects.toThrow(
      'question',
    );
  });
});
