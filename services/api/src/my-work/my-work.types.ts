// SPDX-License-Identifier: Apache-2.0

export type MyWorkItemType =
  | 'workflow-task'
  | 'approval'
  | 'ticket'
  | 'assignment'
  | 'bi-recommendation'
  | 'shipment';

export type MyWorkPriority = 'overdue' | 'due-soon' | 'normal';

export interface MyWorkItem {
  type: MyWorkItemType;
  title: string;
  entityId: string;
  status: string;
  priority: MyWorkPriority;
  dueAt: string | null;
  actionLabel: string;
  actionHref: string;
}

export interface MyWorkCounts {
  total: number;
  overdue: number;
  dueSoon: number;
  byType: Record<MyWorkItemType, number>;
}

export interface MyWorkResponse {
  items: MyWorkItem[];
  counts: MyWorkCounts;
}
