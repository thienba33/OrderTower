// SPDX-License-Identifier: Apache-2.0
import type { ApprovalService } from '../approvals/approval.service';
import type { AssignmentsService } from '../assignments/assignment.service';
import type { Caller } from '../auth/auth.types';
import type { DbService } from '../db/db.service';
import type { ShipmentsService } from '../shipments/shipment.service';
import type { TicketsService } from '../tickets/tickets.service';
import type { WorkflowTaskService } from '../workflow/task.service';
import type { WorkflowTask } from '../workflow/task.types';
import { MyWorkService } from './my-work.service';

const ADMIN: Caller = {
  userId: 'u-admin',
  username: 'admin',
  roles: ['Quản trị viên'],
};

const DRIVER: Caller = {
  userId: 'u-driver',
  username: 'driver.hoa',
  roles: ['Tài xế'],
};

function task(overrides: Partial<WorkflowTask> = {}): WorkflowTask {
  return {
    id: 'task-1',
    instanceId: 'instance-1',
    definitionId: 'order-flow',
    definitionVersion: '1',
    businessKey: 'DH-1001',
    currentState: 'Chờ kho',
    availableTransitions: [],
    dueAt: null,
    slaState: 'normal',
    ageMinutes: 0,
    updatedAt: '2026-12-03T00:00:00.000Z',
    delegatedFrom: null,
    ...overrides,
  };
}

function build() {
  const tasks = { list: jest.fn() };
  const approvals = { list: jest.fn() };
  const assignments = { list: jest.fn() };
  const tickets = { list: jest.fn() };
  const db = { query: jest.fn() };
  const shipments = { listForCaller: jest.fn() };
  const service = new MyWorkService(
    tasks as unknown as WorkflowTaskService,
    approvals as unknown as ApprovalService,
    assignments as unknown as AssignmentsService,
    tickets as unknown as TicketsService,
    db as unknown as DbService,
    shipments as unknown as ShipmentsService,
  );
  return { service, tasks, approvals, assignments, tickets, db, shipments };
}

describe('MyWorkService', () => {
  it('gom đủ nguồn việc và đếm theo loại cho admin', async () => {
    const { service, tasks, approvals, assignments, tickets, db, shipments } =
      build();
    tasks.list.mockResolvedValue([
      task({ slaState: 'overdue', dueAt: '2026-12-01T00:00:00.000Z' }),
      task({
        id: 'task-2',
        instanceId: 'instance-2',
        businessKey: 'DH-1002',
        slaState: 'due-soon',
      }),
    ]);
    approvals.list.mockResolvedValue([
      {
        id: 'ap-1',
        type: 'customer.restrict',
        subjectId: 'KH-1001',
        status: 'pending',
      },
    ]);
    assignments.list.mockResolvedValue([
      {
        id: 'as-1',
        orderId: 'DH-1003',
        kind: 'warehouse',
        status: 'Chờ xử lý',
      },
      {
        id: 'as-2',
        orderId: 'DH-1004',
        kind: 'warehouse',
        status: 'Hoàn thành',
      },
    ]);
    tickets.list.mockResolvedValue([
      { id: 'YC-1', type: 'Giao trễ', status: 'Mới', customer: 'Nguyễn Văn A' },
      { id: 'YC-2', type: 'Giao trễ', status: 'Đã đóng', customer: 'Trần B' },
    ]);
    db.query.mockResolvedValue({
      rows: [
        { id: 'BI-1', title: 'Nhập thêm NM-25', status: 'Chờ duyệt' },
      ],
    });
    shipments.listForCaller.mockResolvedValue([]);

    const result = await service.list(ADMIN);

    expect(result.counts).toEqual({
      total: 6,
      overdue: 1,
      dueSoon: 1,
      byType: {
        'workflow-task': 2,
        approval: 1,
        ticket: 1,
        assignment: 1,
        'bi-recommendation': 1,
        shipment: 0,
      },
    });
    expect(result.items[0].priority).toBe('overdue');
    expect(result.items[1].priority).toBe('due-soon');
    expect(JSON.stringify(result)).not.toContain('Nguyễn Văn A');
    expect(JSON.stringify(result)).not.toContain('090');
    expect(shipments.listForCaller).not.toHaveBeenCalled();
  });

  it('tài xế chỉ thấy task và chuyến giao của mình', async () => {
    const { service, tasks, approvals, assignments, tickets, db, shipments } =
      build();
    tasks.list.mockResolvedValue([task({ slaState: 'due-soon' })]);
    shipments.listForCaller.mockResolvedValue([
      { id: 'GH-1', orderId: 'DH-1001', status: 'Đang giao' },
      { id: 'GH-2', orderId: 'DH-1002', status: 'Đã giao' },
    ]);

    const result = await service.list(DRIVER);

    expect(result.counts.total).toBe(2);
    expect(result.counts.byType['workflow-task']).toBe(1);
    expect(result.counts.byType.shipment).toBe(1);
    expect(result.counts.byType.approval).toBe(0);
    expect(result.counts.byType.ticket).toBe(0);
    expect(approvals.list).not.toHaveBeenCalled();
    expect(assignments.list).not.toHaveBeenCalled();
    expect(tickets.list).not.toHaveBeenCalled();
    expect(db.query).not.toHaveBeenCalled();
  });
});
