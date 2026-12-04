// SPDX-License-Identifier: Apache-2.0
import { Injectable } from '@nestjs/common';
import {
  ApprovalService,
  APPROVER_ROLES,
} from '../approvals/approval.service';
import { AssignmentsService } from '../assignments/assignment.service';
import {
  APPROVAL_READ_ROLES,
  ASSIGNMENT_READ_ROLES,
  BI_READ_ROLES,
  SHIPMENT_READ_ROLES,
  TICKET_READ_ROLES,
  WORKFLOW_READ_ROLES,
  isDriverOnly,
} from '../auth/permissions';
import type { Caller } from '../auth/auth.types';
import { DbService } from '../db/db.service';
import { ShipmentsService } from '../shipments/shipment.service';
import { TicketsService } from '../tickets/tickets.service';
import { WorkflowTaskService } from '../workflow/task.service';
import type { WorkflowTask } from '../workflow/task.types';
import type {
  MyWorkCounts,
  MyWorkItem,
  MyWorkItemType,
  MyWorkPriority,
  MyWorkResponse,
} from './my-work.types';

const PRIORITY_RANK: Record<MyWorkPriority, number> = {
  overdue: 0,
  'due-soon': 1,
  normal: 2,
};

const OPEN_ASSIGNMENT_STATUSES: ReadonlySet<string> = new Set([
  'Chờ xử lý',
  'Đang xử lý',
]);

const CLOSED_TICKET_STATUSES: ReadonlySet<string> = new Set([
  'Đã đóng',
  'Từ chối',
]);

const EMPTY_BY_TYPE: Record<MyWorkItemType, number> = {
  'workflow-task': 0,
  approval: 0,
  ticket: 0,
  assignment: 0,
  'bi-recommendation': 0,
  shipment: 0,
};

function hasAnyRole(
  roles: readonly string[],
  allowed: readonly string[],
): boolean {
  return roles.some((role) => allowed.includes(role));
}

function dueSortKey(value: string | null): string {
  return value ?? '9999-12-31T23:59:59.999Z';
}

function taskItem(task: WorkflowTask, driverOnly: boolean): MyWorkItem {
  return {
    type: 'workflow-task',
    title: `Đơn ${task.businessKey} - ${task.currentState}`,
    entityId: task.instanceId,
    status: task.currentState,
    priority: task.slaState,
    dueAt: task.dueAt,
    actionLabel: 'Xử lý',
    actionHref: driverOnly
      ? '/driver'
      : `/orders/${encodeURIComponent(task.businessKey)}`,
  };
}

@Injectable()
export class MyWorkService {
  constructor(
    private readonly tasks: WorkflowTaskService,
    private readonly approvals: ApprovalService,
    private readonly assignments: AssignmentsService,
    private readonly tickets: TicketsService,
    private readonly db: DbService,
    private readonly shipments: ShipmentsService,
  ) {}

  async list(caller: Caller): Promise<MyWorkResponse> {
    const can = (allowed: readonly string[]): boolean =>
      hasAnyRole(caller.roles, allowed);
    const driverOnly = isDriverOnly(caller.roles);

    const [tasks, approvals, assignments, tickets, recommendations, shipments] =
      await Promise.all([
        can(WORKFLOW_READ_ROLES)
          ? this.tasks.list(caller, { limit: 500 })
          : Promise.resolve([]),
        can(APPROVAL_READ_ROLES)
          ? this.approvals.list({ status: 'pending' })
          : Promise.resolve([]),
        can(ASSIGNMENT_READ_ROLES)
          ? this.assignments.list({ assignedTo: caller.username })
          : Promise.resolve([]),
        can(TICKET_READ_ROLES)
          ? this.tickets.list()
          : Promise.resolve([]),
        can(BI_READ_ROLES)
          ? this.listPendingRecommendations()
          : Promise.resolve([]),
        driverOnly && can(SHIPMENT_READ_ROLES)
          ? this.shipments.listForCaller({}, caller)
          : Promise.resolve([]),
      ]);

    const isApprover = hasAnyRole(caller.roles, APPROVER_ROLES);
    // Phương án B: workflow-task chỉ hiện đơn đã giao cho mình (phân công
    // đang mở). Tài xế giữ luật riêng trong task.service (lọc theo đơn
    // mình phụ trách) nên không lọc thêm ở đây. Lấy limit 500 để lọc theo
    // phân công không bị cắt mất đơn đã giao cho mình.
    const assignedOrderIds = new Set(
      assignments
        .filter((assignment) =>
          OPEN_ASSIGNMENT_STATUSES.has(assignment.status),
        )
        .map((assignment) => assignment.orderId),
    );
    const myTasks = driverOnly
      ? tasks
      : tasks.filter((task) => assignedOrderIds.has(task.businessKey));

    const items: MyWorkItem[] = [];

    for (const task of myTasks) {
      items.push(taskItem(task, driverOnly));
    }

    // Điều phối viên: gộp đơn chờ điều xe thành 1 dòng, bấm sang màn Điều
    // xe thay vì liệt kê từng đơn (điều phối viên không có phân công theo
    // đơn nên workflow-task riêng lẻ vốn đã trống).
    if (hasAnyRole(caller.roles, ['Điều phối viên'])) {
      const awaitingDispatch = tasks.filter(
        (task) => task.currentState === 'Chờ điều xe',
      );
      if (awaitingDispatch.length > 0) {
        const priority: MyWorkItem['priority'] = awaitingDispatch.some(
          (task) => task.slaState === 'overdue',
        )
          ? 'overdue'
          : awaitingDispatch.some((task) => task.slaState === 'due-soon')
            ? 'due-soon'
            : 'normal';
        const dueDates = awaitingDispatch
          .map((task) => task.dueAt)
          .filter((dueAt): dueAt is string => dueAt !== null)
          .sort();
        items.push({
          type: 'workflow-task',
          title: `Cần điều phối - ${awaitingDispatch.length} đơn chờ điều xe`,
          entityId: 'dispatch-queue',
          status: 'Chờ điều xe',
          priority,
          dueAt: dueDates[0] ?? null,
          actionLabel: 'Điều xe',
          actionHref: '/dispatch-waves',
        });
      }
    }

    for (const approval of approvals) {
      // Phê duyệt chỉ hiện với người có quyền quyết (Quản lý/Quản trị
      // viên); người khác xem hàng chờ ở màn Phê duyệt.
      if (!isApprover) {
        continue;
      }
      items.push({
        type: 'approval',
        title: `${approval.type} - ${approval.subjectId}`,
        entityId: approval.id,
        status: 'Chờ duyệt',
        priority: 'normal',
        dueAt: null,
        actionLabel: 'Duyệt',
        actionHref: '/workspace/approvals',
      });
    }

    for (const assignment of assignments) {
      if (!OPEN_ASSIGNMENT_STATUSES.has(assignment.status)) {
        continue;
      }
      items.push({
        type: 'assignment',
        title: `${
          assignment.kind === 'warehouse' ? 'Đóng gói' : 'Telesale'
        } - ${assignment.orderId}`,
        entityId: assignment.id,
        status: assignment.status,
        priority: 'normal',
        dueAt: null,
        actionLabel: 'Mở',
        actionHref:
          assignment.kind === 'warehouse'
            ? '/warehouse'
            : '/customer-care',
      });
    }

    for (const ticket of tickets) {
      if (CLOSED_TICKET_STATUSES.has(ticket.status)) {
        continue;
      }
      // Ticket chỉ hiện khi mình là người xử lý (handler), mình tạo, hoặc
      // ticket đang chờ duyệt và mình có quyền duyệt (Quản lý/Quản trị
      // viên). Ticket chưa gán thì xem ở màn CSKH, không vào Việc của tôi.
      const myTicket =
        ticket.handler === caller.username ||
        ticket.createdBy === caller.username;
      const awaitingMyDecision =
        ticket.status === 'Chờ duyệt' && isApprover;
      if (!myTicket && !awaitingMyDecision) {
        continue;
      }
      items.push({
        type: 'ticket',
        title: `${ticket.type} - ${ticket.id}`,
        entityId: ticket.id,
        status: ticket.status,
        priority: 'normal',
        dueAt: null,
        actionLabel: 'Mở',
        actionHref:
          ticket.status === 'Chờ duyệt' ? '/ticket-queue' : '/customer-care',
      });
    }

    for (const recommendation of recommendations) {
      if (recommendation.status !== 'Chờ duyệt') {
        continue;
      }
      items.push({
        type: 'bi-recommendation',
        title: recommendation.title,
        entityId: recommendation.id,
        status: recommendation.status,
        priority: 'normal',
        dueAt: null,
        actionLabel: 'Xem',
        actionHref: '/workspace/analytics',
      });
    }

    for (const shipment of shipments) {
      if (shipment.status === 'Đã giao' || shipment.status === 'Đã hủy') {
        continue;
      }
      items.push({
        type: 'shipment',
        title: `Chuyến ${shipment.id} - ${shipment.orderId}`,
        entityId: shipment.id,
        status: shipment.status,
        priority: 'normal',
        dueAt: null,
        actionLabel: 'Mở',
        actionHref: '/driver',
      });
    }

    items.sort(
      (a, b) =>
        PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority] ||
        dueSortKey(a.dueAt).localeCompare(dueSortKey(b.dueAt)) ||
        a.type.localeCompare(b.type) ||
        a.entityId.localeCompare(b.entityId),
    );

    const byType: Record<MyWorkItemType, number> = { ...EMPTY_BY_TYPE };
    for (const item of items) {
      byType[item.type] += 1;
    }
    const counts: MyWorkCounts = {
      total: items.length,
      overdue: items.filter((item) => item.priority === 'overdue').length,
      dueSoon: items.filter((item) => item.priority === 'due-soon').length,
      byType,
    };

    return { items, counts };
  }

  // Đọc read-only từ bảng BI để không import BiModule (controller BI đã
  // thuộc insight-api; OMS không được expose lại /api/bi).
  private async listPendingRecommendations(): Promise<
    Array<{ id: string; title: string; status: string }>
  > {
    const result = await this.db.query(
      `SELECT id, title, status
       FROM bi_recommendations
       WHERE status = 'Chờ duyệt'
       ORDER BY created_at DESC
       LIMIT 50`,
    );
    return result.rows as Array<{
      id: string;
      title: string;
      status: string;
    }>;
  }
}
