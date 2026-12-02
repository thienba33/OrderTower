// SPDX-License-Identifier: Apache-2.0
import { ConflictException, Injectable, Optional } from '@nestjs/common';
import {
  AssignmentsService,
  CallLogsService,
} from '../assignments/assignment.service';
import type { Assignment } from '../assignments/assignment.types';
import { AuditService } from '../audit/audit.service';
import type { Caller } from '../auth/auth.types';
import { CskhAgentStatusService } from '../cskh-agent-status/cskh-agent-status.service';
import { OrdersService } from '../orders/orders.service';
import {
  doneOrderIds,
  sortPriorityRows,
  toDisplayRow,
  toPriorityRow,
  type TelesalePriorityRow,
} from './telesale-priority';

const CSKH_ROLE = 'Nhân viên chăm sóc khách hàng';

export interface TelesaleNextResult {
  assignment: Assignment | null;
  order: TelesalePriorityRow | null;
  reason: string;
  // true khi trả về phân đơn Chờ xử lý đã chia sẵn cho người gọi (không
  // tạo mới, không ghi audit mới).
  existing: boolean;
}

// AI chia cuộc gọi cho CSKH (telesale): gợi ý cuộc gọi tiếp theo cho chính
// người gọi, theo đúng luật ưu tiên của bảng telesale ở web. Không có modal
// duyệt theo đợt, vì telesale chia từng cuộc một; người gọi quyết định gọi
// hay bỏ qua từng cuộc.
@Injectable()
export class TelesaleService {
  constructor(
    private readonly orders: OrdersService,
    private readonly assignments: AssignmentsService,
    private readonly audit: AuditService,
    // Tùy chọn: có thì chặn lấy cuộc mới khi người gọi đang 'Tạm dừng',
    // không có thì bỏ qua (test cũ không truyền).
    @Optional()
    private readonly agentStatus?: CskhAgentStatusService | null,
    // Tùy chọn: có thì loại đơn vừa gọi xong khỏi ứng viên (kết quả gần
    // nhất không phải 'Hẹn gọi lại'), không có thì bỏ qua (test cũ và
    // đường gọi không có nhật ký không truyền).
    @Optional()
    private readonly callLogs?: CallLogsService | null,
  ) {}

  // Tự động gán cuộc cho nhân viên đang 'Sẵn sàng' mà chưa cầm cuộc nào:
  // kênh gán thêm, không thay thế nút lấy tay (next). Dùng đúng luật xếp
  // hạng của next(): đơn Chờ chia + đơn chưa tách địa chỉ đều là ứng viên,
  // xếp theo hạn giao gần nhất; đơn đã có phân đơn telesale đang hoạt động
  // thì next() bỏ qua. Trả null (không tạo gì, không báo lỗi) khi không đủ
  // điều kiện tự gán: sai vai, đang 'Tạm dừng'/'Đang gọi', hoặc đang cầm 1
  // phân đơn telesale ở 'Đang xử lý'. Nhân viên đang cầm phân đơn 'Chờ xử
  // lý' thì next() trả luôn phân đơn đó (existing), không tạo mới.
  async autoAssign(caller: Caller): Promise<TelesaleNextResult | null> {
    if (!caller.roles.includes(CSKH_ROLE)) {
      return null;
    }
    if (this.agentStatus) {
      const status = await this.agentStatus.getStatus(caller.username);
      if (status !== 'Sẵn sàng') {
        return null;
      }
    }
    const inProgress = await this.assignments.list({
      kind: 'telesale',
      assignedTo: caller.username,
      status: 'Đang xử lý',
    });
    if (inProgress.length > 0) {
      return null;
    }
    return this.next(caller);
  }

  async next(caller: Caller): Promise<TelesaleNextResult> {
    if (!caller.roles.includes(CSKH_ROLE)) {
      throw new ConflictException(
        `Nhận cuộc gọi tiếp theo cần vai ${CSKH_ROLE}.`,
      );
    }
    const now = Date.now();

    // Người gọi đang 'Tạm dừng' thì không nhận cuộc mới, kể cả phân đơn
    // Chờ xử lý đã chia sẵn: trả null để web hiện đúng lý do.
    if (this.agentStatus) {
      const status = await this.agentStatus.getStatus(caller.username);
      if (status === 'Tạm dừng') {
        return {
          assignment: null,
          order: null,
          reason: 'Bạn đang tạm dừng nhận cuộc gọi.',
          existing: false,
        };
      }
    }

    // 1. Người gọi đang có phân đơn telesale ở Chờ xử lý thì trả luôn phân
    // đơn đó (đơn đã chia cho mình mà chưa gọi), không tạo mới, không ghi
    // audit mới vì không có thay đổi trạng thái nào.
    const pending = await this.assignments.list({
      kind: 'telesale',
      assignedTo: caller.username,
      status: 'Chờ xử lý',
    });
    if (pending.length > 0) {
      const assignment = pending[0];
      const order = await this.orders.findOne(assignment.orderId);
      const row = toDisplayRow(order, now);
      return {
        assignment,
        order: row,
        reason: row?.reason ?? 'Đã chia cho bạn, chưa gọi.',
        existing: true,
      };
    }

    // 2. Không có thì lấy đơn ưu tiên đầu tiên chưa có phân đơn telesale
    // đang hoạt động, tạo phân đơn telesale cho chính người gọi. Đơn vừa
    // gọi xong (kết quả gần nhất không phải 'Hẹn gọi lại') thì đánh hoàn
    // thành, không nhảy lại: loại khỏi ứng viên. Đơn có kết quả gần nhất
    // là 'Hẹn gọi lại' thì ở lại hàng đợi cho lần gọi sau; đơn chưa từng
    // gọi thì không ảnh hưởng. autoAssign ủy quyền toàn bộ cho next()
    // nên tự gán cũng loại trừ theo đúng luật này.
    const allOrders = await this.orders.list();
    const activeTelesale = await this.assignments.list({
      kind: 'telesale',
    });
    const activeOrderIds = new Set(
      activeTelesale
        .filter(
          (item) =>
            item.status === 'Chờ xử lý' || item.status === 'Đang xử lý',
        )
        .map((item) => item.orderId),
    );
    const doneIds =
      this.callLogs === undefined || this.callLogs === null
        ? new Set<string>()
        : doneOrderIds(await this.callLogs.list());
    const ranked = sortPriorityRows(
      allOrders
        .filter(
          (order) =>
            !activeOrderIds.has(order.id) && !doneIds.has(order.id),
        )
        .map((order) => toPriorityRow(order, now))
        .filter((row): row is TelesalePriorityRow => row !== null),
    );
    if (ranked.length === 0) {
      return {
        assignment: null,
        order: null,
        reason: 'Đã hết đơn cần ưu tiên gọi.',
        existing: false,
      };
    }
    const row = ranked[0];
    const assignment = await this.assignments.createTelesaleSelf(
      row.orderId,
      caller,
    );
    await this.audit.append({
      actor: caller.username,
      role: caller.roles[0] ?? '',
      action: 'ai-next-call.created',
      orderId: row.orderId,
      from: null,
      to: 'Chờ xử lý',
      detail: `AI gợi ý cuộc gọi tiếp theo cho ${caller.username}: ${row.reason}, ETA ${row.eta}.`,
    });
    return {
      assignment,
      order: row,
      reason: row.reason,
      existing: false,
    };
  }
}
