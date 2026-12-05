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

const DISPATCHER: Caller = {
  userId: 'u-dispatcher',
  username: 'demo.dispatcher',
  roles: ['Điều phối viên'],
};

const WAREHOUSE: Caller = {
  userId: 'u-warehouse',
  username: 'demo.warehouse-staff',
  roles: ['Nhân viên kho'],
};

const CSKH: Caller = {
  userId: 'u-cskh',
  username: 'demo.customer-service',
  roles: ['Nhân viên chăm sóc khách hàng'],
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
        orderId: 'DH-1001',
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
      {
        id: 'YC-1',
        type: 'Giao trễ',
        status: 'Mới',
        customer: 'Nguyễn Văn A',
        handler: 'admin',
        createdBy: 'demo.customer-service',
      },
      {
        id: 'YC-2',
        type: 'Giao trễ',
        status: 'Đã đóng',
        customer: 'Trần B',
        handler: 'admin',
        createdBy: 'demo.customer-service',
      },
      {
        id: 'YC-3',
        type: 'Giao trễ',
        status: 'Mới',
        customer: 'Lê C',
        handler: 'demo.cskh-2',
        createdBy: 'demo.cskh-2',
      },
    ]);
    db.query.mockResolvedValue({
      rows: [
        { id: 'BI-1', title: 'Nhập thêm NM-25', status: 'Chờ duyệt' },
      ],
    });
    shipments.listForCaller.mockResolvedValue([]);

    const result = await service.list(ADMIN);

    // DH-1002 không có phân công cho admin nên workflow-task của nó bị lọc;
    // YC-3 không phải của admin nên ticket của nó cũng bị lọc.
    expect(result.counts).toEqual({
      total: 5,
      overdue: 1,
      dueSoon: 0,
      byType: {
        'workflow-task': 1,
        approval: 1,
        ticket: 1,
        assignment: 1,
        'bi-recommendation': 1,
        shipment: 0,
      },
    });
    expect(result.items[0].priority).toBe('overdue');
    expect(JSON.stringify(result)).not.toContain('DH-1002');
    expect(JSON.stringify(result)).not.toContain('YC-3');
    expect(JSON.stringify(result)).not.toContain('Nguyễn Văn A');
    expect(JSON.stringify(result)).not.toContain('090');
    expect(shipments.listForCaller).not.toHaveBeenCalled();
  });

  it('nhân viên kho chỉ thấy workflow-task của đơn đã giao cho mình', async () => {
    const { service, tasks, assignments } = build();
    tasks.list.mockResolvedValue([
      task(),
      task({
        id: 'task-2',
        instanceId: 'instance-2',
        businessKey: 'DH-1002',
      }),
      task({
        id: 'task-3',
        instanceId: 'instance-3',
        businessKey: 'DH-1003',
      }),
    ]);
    assignments.list.mockResolvedValue([
      {
        id: 'as-1',
        orderId: 'DH-1001',
        kind: 'warehouse',
        status: 'Chờ xử lý',
      },
      {
        id: 'as-2',
        orderId: 'DH-1003',
        kind: 'warehouse',
        status: 'Đang xử lý',
      },
    ]);

    const result = await service.list(WAREHOUSE);

    expect(result.counts.byType['workflow-task']).toBe(2);
    expect(result.counts.byType.assignment).toBe(2);
    expect(JSON.stringify(result)).not.toContain('DH-1002');
  });

  it('nhân viên cskh chỉ thấy ticket mình xử lý, mình tạo, hoặc chờ duyệt', async () => {
    const { service, tasks, assignments, tickets } = build();
    tasks.list.mockResolvedValue([]);
    assignments.list.mockResolvedValue([]);
    tickets.list.mockResolvedValue([
      {
        id: 'YC-1',
        type: 'Giao trễ',
        status: 'Mới',
        handler: 'demo.customer-service',
        createdBy: 'demo.cskh-2',
      },
      {
        id: 'YC-2',
        type: 'Giao trễ',
        status: 'Mới',
        handler: 'demo.cskh-2',
        createdBy: 'demo.cskh-2',
      },
      {
        id: 'YC-3',
        type: 'Đổi địa chỉ',
        status: 'Mới',
        handler: 'Chưa gán',
        createdBy: 'demo.customer-service',
      },
      {
        id: 'YC-4',
        type: 'Hủy đơn',
        status: 'Chờ duyệt',
        handler: 'Chưa gán',
        createdBy: 'seed',
      },
      {
        id: 'YC-5',
        type: 'Giao trễ',
        status: 'Đã đóng',
        handler: 'demo.customer-service',
        createdBy: 'demo.cskh-2',
      },
    ]);

    const result = await service.list(CSKH);

    expect(result.counts.byType.ticket).toBe(2);
    expect(JSON.stringify(result)).toContain('YC-1');
    expect(JSON.stringify(result)).toContain('YC-3');
    expect(JSON.stringify(result)).not.toContain('YC-2');
    expect(JSON.stringify(result)).not.toContain('YC-4');
    expect(JSON.stringify(result)).not.toContain('YC-5');
  });

  it('quản trị viên thấy ticket chờ duyệt dù không phải người xử lý', async () => {
    const { service, tasks, assignments, tickets, approvals, db } = build();
    tasks.list.mockResolvedValue([]);
    assignments.list.mockResolvedValue([]);
    approvals.list.mockResolvedValue([]);
    db.query.mockResolvedValue({ rows: [] });
    tickets.list.mockResolvedValue([
      {
        id: 'YC-4',
        type: 'Hủy đơn',
        status: 'Chờ duyệt',
        handler: 'Chưa gán',
        createdBy: 'seed',
      },
    ]);

    const result = await service.list(ADMIN);

    expect(result.counts.byType.ticket).toBe(1);
  });

  it('điều phối viên thấy 1 dòng gộp đơn chờ điều xe, không thấy phê duyệt', async () => {
    const { service, tasks, approvals, assignments, tickets } = build();
    tasks.list.mockResolvedValue([
      task({ currentState: 'Chờ điều xe', slaState: 'due-soon' }),
      task({
        id: 'task-2',
        instanceId: 'instance-2',
        businessKey: 'DH-1002',
        currentState: 'Chờ điều xe',
      }),
      task({
        id: 'task-3',
        instanceId: 'instance-3',
        businessKey: 'DH-1003',
        currentState: 'Chờ kho',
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
    assignments.list.mockResolvedValue([]);
    tickets.list.mockResolvedValue([]);

    const result = await service.list(DISPATCHER);

    expect(result.counts.byType.approval).toBe(0);
    expect(result.counts.byType['workflow-task']).toBe(1);
    expect(result.counts.total).toBe(1);
    const grouped = result.items[0];
    expect(grouped.title).toBe('Cần điều phối - 2 đơn chờ điều xe');
    expect(grouped.actionHref).toBe('/dispatch-waves');
    expect(grouped.priority).toBe('due-soon');
    expect(JSON.stringify(result)).not.toContain('DH-1003');
  });

  it('điều phối viên không có đơn chờ điều xe thì việc của tôi trống', async () => {
    const { service, tasks, approvals, assignments, tickets } = build();
    tasks.list.mockResolvedValue([
      task({ currentState: 'Chờ kho' }),
    ]);
    approvals.list.mockResolvedValue([]);
    assignments.list.mockResolvedValue([]);
    tickets.list.mockResolvedValue([]);

    const result = await service.list(DISPATCHER);

    expect(result.counts.total).toBe(0);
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
