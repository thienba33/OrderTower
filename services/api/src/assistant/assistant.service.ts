// SPDX-License-Identifier: Apache-2.0
import {
  BadRequestException,
  HttpException,
  HttpStatus,
  Injectable,
  Logger,
} from '@nestjs/common';
import { ApprovalService } from '../approvals/approval.service';
import type { Approval } from '../approvals/approval.types';
import { ArchiveService } from '../archive/archive.service';
import type { ArchiveSummary } from '../archive/archive.types';
import { AuditService } from '../audit/audit.service';
import type { Caller } from '../auth/auth.types';
import {
  APPROVAL_READ_ROLES,
  ARCHIVE_READ_ROLES,
  BI_READ_ROLES,
  INVENTORY_READ_ROLES,
  WORKFLOW_READ_ROLES,
  hasAnyRole,
} from '../auth/permissions';
import { BiService } from '../bi/bi.service';
import type { Recommendation } from '../bi/bi.types';
import { DbService } from '../db/db.service';
import { InventoryService } from '../inventory/inventory.service';
import type { InventoryItem } from '../inventory/inventory.types';
import { NotificationsService } from '../notifications/notification.service';
import type { Notification } from '../notifications/notification.types';
import { WorkflowTaskService } from '../workflow/task.service';
import type { WorkflowTask } from '../workflow/task.types';
import {
  CloudflareAiService,
  DEFAULT_ASSISTANT_MODEL,
} from './cloudflare-ai.service';
import type {
  AssistantAnswer,
  AssistantCitation,
  AssistantQuestionInput,
} from './assistant.types';

const MAX_QUESTION_LENGTH = 500;
const RATE_LIMIT_PER_MINUTE = 10;
const CONTEXT_LIMIT = 10;

interface OrderCount {
  state: string;
  count: number;
}

interface TaskContext {
  orderId: string;
  state: string;
  slaState: string;
  dueAt: string | null;
  updatedAt: string;
}

interface ApprovalContext {
  id: string;
  type: string;
  subjectId: string;
  requestedAt: string;
}

interface RecommendationContext {
  id: string;
  title: string;
  type: string;
  sku: string | null;
}

interface NotificationContext {
  id: number;
  title: string;
  createdAt: string;
  readAt: string | null;
  actionHref: string | null;
}

interface InventoryContext {
  sku: string;
  name: string;
  stock: number;
  reserved: number;
}

interface AssistantContext {
  counts: OrderCount[];
  tasks: TaskContext[];
  approvals: ApprovalContext[];
  recommendations: RecommendationContext[];
  notifications: NotificationContext[];
  inventory: InventoryContext[];
  archive: {
    archivedOrders: number;
    ordersInOltp: number;
    runCount: number;
    coldBytes: number;
    lastRunId: string | null;
  } | null;
}

function parseJsonObject(text: string): Record<string, unknown> | null {
  const start = text.indexOf('{');
  const end = text.lastIndexOf('}');
  if (start < 0 || end <= start) {
    return null;
  }
  try {
    const parsed: unknown = JSON.parse(text.slice(start, end + 1));
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

function uniqueCitations(items: AssistantCitation[]): AssistantCitation[] {
  const seen = new Set<string>();
  const result: AssistantCitation[] = [];
  for (const item of items) {
    if (seen.has(item.id)) {
      continue;
    }
    seen.add(item.id);
    result.push(item);
  }
  return result;
}

@Injectable()
export class AssistantService {
  private readonly logger = new Logger(AssistantService.name);
  private readonly rate = new Map<string, { count: number; resetAt: number }>();

  constructor(
    private readonly db: DbService,
    private readonly workflowTasks: WorkflowTaskService,
    private readonly approvals: ApprovalService,
    private readonly recommendations: BiService,
    private readonly notifications: NotificationsService,
    private readonly inventory: InventoryService,
    private readonly archive: ArchiveService,
    private readonly audit: AuditService,
    private readonly ai: CloudflareAiService,
  ) {}

  async query(
    caller: Caller,
    input: AssistantQuestionInput,
  ): Promise<AssistantAnswer> {
    const question = this.parseQuestion(input);
    this.checkRate(caller.userId);

    const context = await this.loadContext(caller);
    const citations = this.buildCitations(context);
    const citationMap = new Map(citations.map((item) => [item.id, item]));

    let answer: AssistantAnswer | null = null;
    if (this.ai.enabled) {
      answer = await this.askModel(question, context, citationMap);
    }
    if (!answer) {
      answer = this.ruleAnswer(question, context, citationMap);
    }

    try {
      await this.audit.append({
        actor: caller.username,
        role: caller.roles[0] ?? '',
        action: 'assistant.query',
        orderId: 'assistant',
        from: null,
        to: null,
        detail: `mode=${answer.mode} citations=${answer.citations.length} questionLength=${question.length}`,
      });
    } catch (error) {
      this.logger.warn(
        `Không ghi audit assistant: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
    }

    return answer;
  }

  private parseQuestion(input: AssistantQuestionInput): string {
    if (!input || typeof input !== 'object' || Array.isArray(input)) {
      throw new BadRequestException('body phải là 1 object.');
    }
    const question = input.question;
    if (typeof question !== 'string') {
      throw new BadRequestException('question phải là chuỗi.');
    }
    const trimmed = question.trim();
    if (trimmed.length < 3) {
      throw new BadRequestException('question phải có ít nhất 3 ký tự.');
    }
    if (trimmed.length > MAX_QUESTION_LENGTH) {
      throw new BadRequestException(
        `question không được dài quá ${MAX_QUESTION_LENGTH} ký tự.`,
      );
    }
    return trimmed;
  }

  private checkRate(userId: string): void {
    const now = Date.now();
    const current = this.rate.get(userId);
    if (!current || current.resetAt <= now) {
      this.rate.set(userId, { count: 1, resetAt: now + 60_000 });
      return;
    }
    if (current.count >= RATE_LIMIT_PER_MINUTE) {
      throw new HttpException(
        'Bạn hỏi quá nhanh, thử lại sau 1 phút.',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
    current.count += 1;
  }

  private async loadContext(caller: Caller): Promise<AssistantContext> {
    const [counts, tasks, approvals, recommendations, notifications, inventory, archive] =
      await Promise.all([
        this.loadCounts(),
        this.loadTasks(caller),
        this.loadApprovals(caller),
        this.loadRecommendations(caller),
        this.loadNotifications(caller),
        this.loadInventory(caller),
        this.loadArchive(caller),
      ]);
    return {
      counts,
      tasks,
      approvals,
      recommendations,
      notifications,
      inventory,
      archive,
    };
  }

  private async loadCounts(): Promise<OrderCount[]> {
    try {
      const result = await this.db.query(
        `SELECT state, COUNT(*)::int AS count
           FROM orders
          GROUP BY state
          ORDER BY count DESC, state`,
      );
      return (result.rows as Array<{ state: string; count: number }>).map(
        (row) => ({ state: String(row.state), count: Number(row.count) }),
      );
    } catch (error) {
      this.logger.warn(
        `Không đọc được thống kê đơn: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
      return [];
    }
  }

  private async loadTasks(caller: Caller): Promise<TaskContext[]> {
    if (!hasAnyRole(caller.roles, WORKFLOW_READ_ROLES)) {
      return [];
    }
    try {
      const tasks = await this.workflowTasks.list(caller, {
        limit: 50,
      });
      return tasks
        .filter((task) => task.slaState !== 'normal')
        .sort((a, b) => {
          if (a.slaState !== b.slaState) {
            return a.slaState === 'overdue' ? -1 : 1;
          }
          return (a.dueAt ?? '').localeCompare(b.dueAt ?? '');
        })
        .slice(0, CONTEXT_LIMIT)
        .map((task) => ({
          orderId: task.businessKey,
          state: task.currentState,
          slaState: task.slaState,
          dueAt: task.dueAt,
          updatedAt: task.updatedAt,
        }));
    } catch (error) {
      this.logger.warn(
        `Không đọc được task cho assistant: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
      return [];
    }
  }

  private async loadApprovals(caller: Caller): Promise<ApprovalContext[]> {
    if (!hasAnyRole(caller.roles, APPROVAL_READ_ROLES)) {
      return [];
    }
    try {
      const approvals = await this.approvals.list({ status: 'pending' });
      return approvals.slice(0, CONTEXT_LIMIT).map((approval) => ({
        id: approval.id,
        type: approval.type,
        subjectId: approval.subjectId,
        requestedAt: approval.requestedAt,
      }));
    } catch (error) {
      this.logger.warn(
        `Không đọc được approval cho assistant: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
      return [];
    }
  }

  private async loadRecommendations(
    caller: Caller,
  ): Promise<RecommendationContext[]> {
    if (!hasAnyRole(caller.roles, BI_READ_ROLES)) {
      return [];
    }
    try {
      const recommendations = await this.recommendations.listRecommendations();
      return recommendations
        .filter((item: Recommendation) => item.status === 'Chờ duyệt')
        .slice(0, CONTEXT_LIMIT)
        .map((item) => ({
          id: item.id,
          title: item.title,
          type: item.type,
          sku: item.sku,
        }));
    } catch (error) {
      this.logger.warn(
        `Không đọc được recommendation cho assistant: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
      return [];
    }
  }

  private async loadNotifications(caller: Caller): Promise<NotificationContext[]> {
    try {
      const result = await this.notifications.list(caller, { limit: CONTEXT_LIMIT });
      return result.items.map((item: Notification) => ({
        id: item.id,
        title: item.title,
        createdAt: item.createdAt,
        readAt: item.readAt,
        actionHref: item.actionHref,
      }));
    } catch (error) {
      this.logger.warn(
        `Không đọc được notification cho assistant: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
      return [];
    }
  }

  private async loadInventory(caller: Caller): Promise<InventoryContext[]> {
    if (!hasAnyRole(caller.roles, INVENTORY_READ_ROLES)) {
      return [];
    }
    try {
      const items = await this.inventory.list();
      return items
        .filter((item: InventoryItem) => item.stock <= 10)
        .sort((a, b) => a.stock - b.stock)
        .slice(0, CONTEXT_LIMIT)
        .map((item) => ({
          sku: item.sku,
          name: item.name,
          stock: item.stock,
          reserved: item.reserved,
        }));
    } catch (error) {
      this.logger.warn(
        `Không đọc được tồn kho cho assistant: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
      return [];
    }
  }

  private async loadArchive(
    caller: Caller,
  ): Promise<AssistantContext['archive']> {
    if (!hasAnyRole(caller.roles, ARCHIVE_READ_ROLES)) {
      return null;
    }
    try {
      const summary: ArchiveSummary = await this.archive.summary();
      return {
        archivedOrders: summary.archivedOrders,
        ordersInOltp: summary.ordersInOltp,
        runCount: summary.runCount,
        coldBytes: summary.coldBytes,
        lastRunId: summary.lastRun?.id ?? null,
      };
    } catch (error) {
      this.logger.warn(
        `Không đọc được archive cho assistant: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
      return null;
    }
  }

  private buildCitations(context: AssistantContext): AssistantCitation[] {
    const citations: AssistantCitation[] = [];
    if (context.counts.length > 0) {
      citations.push({
        type: 'summary',
        id: 'summary:orders',
        label: `Tổng ${context.counts.reduce((sum, item) => sum + item.count, 0)} đơn theo trạng thái`,
        href: '/orders',
      });
    }
    for (const task of context.tasks) {
      citations.push({
        type: 'order',
        id: `order:${task.orderId}`,
        label: `Đơn ${task.orderId} · ${task.state} · ${task.slaState}`,
        href: `/orders/${encodeURIComponent(task.orderId)}`,
      });
    }
    for (const approval of context.approvals) {
      citations.push({
        type: 'approval',
        id: `approval:${approval.id}`,
        label: `Duyệt ${approval.id} · ${approval.type} · ${approval.subjectId}`,
        href: '/approval-queue',
      });
    }
    for (const recommendation of context.recommendations) {
      citations.push({
        type: 'recommendation',
        id: `recommendation:${recommendation.id}`,
        label: `Đề xuất ${recommendation.id} · ${recommendation.title}`,
        href: '/bi-dx-score',
      });
    }
    for (const item of context.notifications) {
      citations.push({
        type: 'notification',
        id: `notification:${item.id}`,
        label: `Thông báo: ${item.title}`,
        href: item.actionHref ?? '/notifications',
      });
    }
    for (const item of context.inventory) {
      citations.push({
        type: 'inventory',
        id: `inventory:${item.sku}`,
        label: `Tồn kho ${item.sku} · còn ${item.stock}`,
        href: '/warehouse',
      });
    }
    if (context.archive) {
      citations.push({
        type: 'archive',
        id: 'archive:summary',
        label: `Cold data · ${context.archive.archivedOrders} đơn đã archive`,
        href: '/cold-data',
      });
    }
    return uniqueCitations(citations);
  }

  private async askModel(
    question: string,
    context: AssistantContext,
    citationMap: Map<string, AssistantCitation>,
  ): Promise<AssistantAnswer | null> {
    const system = [
      'Bạn là trợ lý điều hành OrderTower.',
      'Chỉ dùng dữ liệu trong CONTEXT, không bịa ID hay số liệu.',
      'Trả lời tiếng Việt, ngắn gọn, nêu số liệu cụ thể.',
      'Không đưa số điện thoại, địa chỉ, tên khách hàng hoặc PII.',
      'Không đề xuất tự động thực hiện hành động; chỉ giải thích và gợi ý.',
      'Trả về JSON đúng dạng: {"answer":"...","citationIds":["order:DH-1001"]}.',
      'citationIds chỉ được lấy từ CITATIONS.',
    ].join(' ');
    const payload = {
      context,
      citationIds: [...citationMap.keys()],
    };
    const raw = await this.ai.chat(
      [
        { role: 'system', content: system },
        {
          role: 'user',
          content: `CONTEXT:\n${JSON.stringify(payload)}\n\nCÂU HỎI: ${question}`,
        },
      ],
      700,
    );
    if (!raw) {
      return null;
    }
    const parsed = parseJsonObject(raw);
    if (!parsed) {
      return null;
    }
    const answer = parsed.answer;
    const ids = parsed.citationIds;
    if (typeof answer !== 'string' || answer.trim().length < 5) {
      return null;
    }
    const selected = Array.isArray(ids)
      ? uniqueCitations(
          ids
            .filter((id): id is string => typeof id === 'string')
            .map((id) => citationMap.get(id))
            .filter((item): item is AssistantCitation => item !== undefined),
        )
      : [];
    if (selected.length === 0) {
      return null;
    }
    return {
      answer: answer.trim(),
      citations: selected,
      mode: 'ai',
      model: this.ai.modelName ?? DEFAULT_ASSISTANT_MODEL,
      generatedAt: new Date().toISOString(),
    };
  }

  private ruleAnswer(
    question: string,
    context: AssistantContext,
    citationMap: Map<string, AssistantCitation>,
  ): AssistantAnswer {
    const q = question.toLowerCase();
    const lines: string[] = [];
    const picked: AssistantCitation[] = [];
    const add = (id: string): void => {
      const citation = citationMap.get(id);
      if (citation) {
        picked.push(citation);
      }
    };

    const overdue = context.tasks.filter((task) => task.slaState === 'overdue');
    const wantsOverdue = /quá hạn|sla|trễ/.test(q);
    const wantsApproval = /duyệt|phê duyệt|chờ duyệt/.test(q);
    const wantsStock = /tồn kho|sắp hết|kho/.test(q);
    const wantsArchive = /archive|lakehouse|kho lạnh|cold/.test(q);

    if (wantsOverdue) {
      lines.push(`Có ${overdue.length} task quá hạn trong phạm vi bạn xem.`);
      for (const task of overdue.slice(0, 5)) {
        lines.push(
          `- Đơn ${task.orderId}: ${task.state}, hạn ${task.dueAt ?? 'không có'}.`,
        );
        add(`order:${task.orderId}`);
      }
    }
    if (wantsApproval) {
      lines.push(`Có ${context.approvals.length} approval đang chờ duyệt.`);
      for (const approval of context.approvals.slice(0, 5)) {
        lines.push(`- ${approval.id}: ${approval.type} cho ${approval.subjectId}.`);
        add(`approval:${approval.id}`);
      }
      lines.push(
        `Có ${context.recommendations.length} đề xuất BI đang chờ duyệt.`,
      );
      for (const recommendation of context.recommendations.slice(0, 5)) {
        lines.push(`- ${recommendation.id}: ${recommendation.title}.`);
        add(`recommendation:${recommendation.id}`);
      }
    }
    if (wantsStock) {
      lines.push(`Có ${context.inventory.length} SKU tồn kho thấp.`);
      for (const item of context.inventory.slice(0, 5)) {
        lines.push(`- ${item.sku} (${item.name}): còn ${item.stock}.`);
        add(`inventory:${item.sku}`);
      }
    }
    if (wantsArchive && context.archive) {
      lines.push(
        `Cold data có ${context.archive.archivedOrders} đơn đã archive, ${context.archive.runCount} run, ${context.archive.coldBytes} byte.`,
      );
      add('archive:summary');
    }

    if (lines.length === 0) {
      lines.push(
        `Hệ thống đang có ${context.counts.reduce((sum, item) => sum + item.count, 0)} đơn.`,
      );
      lines.push(
        `Task quá hạn: ${overdue.length}; approval chờ: ${context.approvals.length}; đề xuất BI chờ: ${context.recommendations.length}.`,
      );
      for (const count of context.counts.slice(0, 5)) {
        lines.push(`- ${count.state}: ${count.count}`);
      }
      for (const task of overdue.slice(0, 3)) {
        add(`order:${task.orderId}`);
      }
      for (const approval of context.approvals.slice(0, 3)) {
        add(`approval:${approval.id}`);
      }
      for (const recommendation of context.recommendations.slice(0, 3)) {
        add(`recommendation:${recommendation.id}`);
      }
      add('summary:orders');
    }

    if (picked.length === 0) {
      add('summary:orders');
    }
    return {
      answer: lines.join('\n'),
      citations: uniqueCitations(picked),
      mode: 'rules',
      model: null,
      generatedAt: new Date().toISOString(),
    };
  }
}
