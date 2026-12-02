// SPDX-License-Identifier: Apache-2.0
import {
  BadRequestException,
  ConflictException,
  forwardRef,
  Inject,
  Injectable,
  Logger,
  Optional,
} from '@nestjs/common';
import { TelesaleService } from '../ai-assignments/telesale.service';
import { AuditService } from '../audit/audit.service';
import type { Caller } from '../auth/auth.types';
import {
  CSKH_AGENT_STATUS_STORE,
  InMemoryCskhAgentStatusStore,
} from './cskh-agent-status.store';
import {
  isCskhAgentStatus,
  type CskhAgentStatus,
  type CskhAgentStatusStore,
  type CskhAgentStatusValue,
} from './cskh-agent-status.types';

const CSKH_ROLE = 'Nhân viên chăm sóc khách hàng';

// Trạng thái nhận cuộc gọi của nhân viên CSKH: ai cũng bắt đầu ở 'Sẵn
// sàng' (chưa có dòng thì mặc định vậy, không cần tạo dòng trước). Chỉ
// chính nhân viên CSKH đổi được trạng thái của mình; máy tự chuyển
// 'Sẵn sàng' <-> 'Đang gọi' theo vòng đời cuộc gọi, không đụng 'Tạm dừng'.
@Injectable()
export class CskhAgentStatusService {
  private readonly logger = new Logger(CskhAgentStatusService.name);

  // Store là tham số tùy chọn, mặc định bộ nhớ: kiểm thử đơn vị không cần
  // truyền gì thêm. Khi chạy trong NestJS, mô-đun tiêm kho Postgres.
  // TelesaleService cũng tùy chọn, tiêm bằng forwardRef vì TelesaleService
  // lại cần CskhAgentStatusService để chặn lấy cuộc khi 'Tạm dừng'; vòng
  // lặp chỉ ở mức tiêm phụ thuộc, giống cặp OrdersService -
  // AddressProposalService. Không có TelesaleService (kiểm thử đơn vị cũ)
  // thì đổi trạng thái vẫn chạy, chỉ không tự gán.
  constructor(
    private readonly audit: AuditService,
    @Optional()
    @Inject(CSKH_AGENT_STATUS_STORE)
    private readonly store: CskhAgentStatusStore = new InMemoryCskhAgentStatusStore(),
    @Optional()
    @Inject(forwardRef(() => TelesaleService))
    private readonly telesale?: TelesaleService | null,
  ) {}

  // Tự gán cuộc tiếp theo sau khi nhân viên về 'Sẵn sàng' (đổi trạng thái
  // tay hoặc ghi xong cuộc gọi). Bước thêm, không thay thế nút lấy tay:
  // lỗi ở bước này chỉ ghi log, không làm hỏng thao tác chính (đổi trạng
  // thái / ghi nhật ký đã lưu xong, gọi lại vẫn an toàn vì tự gán là lũy
  // đẳng: phân đơn Chờ xử lý đã có thì trả luôn, không tạo mới).
  private async autoAssignIfReady(caller: Caller): Promise<void> {
    if (!this.telesale) {
      return;
    }
    try {
      await this.telesale.autoAssign(caller);
    } catch (error) {
      this.logger.warn(
        `Tự gán cuộc gọi cho ${caller.username} lỗi: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }

  // Trạng thái hiện tại của 1 nhân viên: chưa có dòng thì 'Sẵn sàng'.
  async getStatus(username: string): Promise<CskhAgentStatusValue> {
    const found = await this.store.findByUsername(username);
    return found?.status ?? 'Sẵn sàng';
  }

  // Trạng thái hiện tại của chính người gọi: chưa có dòng thì 'Sẵn sàng'.
  async getOwn(
    caller: Caller,
  ): Promise<{ username: string; status: CskhAgentStatusValue }> {
    return {
      username: caller.username,
      status: await this.getStatus(caller.username),
    };
  }

  // Nhân viên tự đổi trạng thái của mình: chỉ vai CSKH, chỉ 3 mức.
  async setOwnStatus(
    caller: Caller,
    status: unknown,
  ): Promise<CskhAgentStatus> {
    if (!caller.roles.includes(CSKH_ROLE)) {
      throw new ConflictException(
        `Đổi trạng thái nhận cuộc gọi cần vai ${CSKH_ROLE}.`,
      );
    }
    if (!isCskhAgentStatus(status)) {
      throw new BadRequestException(
        'Trạng thái nhận cuộc gọi chỉ là "Sẵn sàng", "Đang gọi" hoặc "Tạm dừng".',
      );
    }
    const now = new Date().toISOString();
    const record: CskhAgentStatus = {
      username: caller.username,
      status,
      updatedAt: now,
    };
    await this.store.save(record);
    await this.audit.append({
      actor: caller.username,
      role: caller.roles[0] ?? '',
      action: 'cskh-agent-status.changed',
      orderId: caller.username,
      from: null,
      to: status,
      detail: `${caller.username} đổi trạng thái nhận cuộc gọi sang "${status}".`,
    });
    // Về 'Sẵn sàng' mà chưa cầm phân đơn nào thì hệ thống tự gán cuộc chờ
    // có độ ưu tiên cao nhất; 'Tạm dừng'/'Đang gọi' thì autoAssign tự
    // chặn, không tạo gì.
    if (status === 'Sẵn sàng') {
      await this.autoAssignIfReady(caller);
    }
    return { ...record };
  }

  // Bắt đầu gọi: trạng thái thành 'Đang gọi', trừ khi đang 'Tạm dừng'
  // thì giữ nguyên (người tạm dừng không nhận cuộc mới, cuộc đang cầm
  // dở vẫn do họ xử lý). Không đổi gì khi đã 'Đang gọi'.
  async markCalling(username: string, caller: Caller): Promise<void> {
    const current = await this.getStatus(username);
    if (current !== 'Sẵn sàng') {
      return;
    }
    const now = new Date().toISOString();
    await this.store.save({ username, status: 'Đang gọi', updatedAt: now });
    await this.audit.append({
      actor: caller.username,
      role: caller.roles[0] ?? '',
      action: 'cskh-agent-status.calling',
      orderId: username,
      from: 'Sẵn sàng',
      to: 'Đang gọi',
      detail: `${username} bắt đầu gọi.`,
    });
  }

  // Ghi nhật ký xong: trạng thái từ 'Đang gọi' về 'Sẵn sàng' để nhận
  // cuộc tiếp theo. Chỉ đổi khi đang là 'Đang gọi', không đụng 'Tạm
  // dừng' (người tạm dừng ghi xong vẫn tạm dừng).
  async returnToReady(username: string, caller: Caller): Promise<void> {
    const current = await this.getStatus(username);
    if (current !== 'Đang gọi') {
      return;
    }
    const now = new Date().toISOString();
    await this.store.save({ username, status: 'Sẵn sàng', updatedAt: now });
    await this.audit.append({
      actor: caller.username,
      role: caller.roles[0] ?? '',
      action: 'cskh-agent-status.ready',
      orderId: username,
      from: 'Đang gọi',
      to: 'Sẵn sàng',
      detail: `${username} gọi xong, sẵn sàng nhận cuộc tiếp theo.`,
    });
    // Ghi xong vẫn 'Sẵn sàng' thì tự gán cuộc tiếp theo có độ ưu tiên cao
    // nhất, ở phía server qua trạng thái/phân đơn (client vẫn tự nhảy như
    // cũ, lần lấy đó trả luôn phân đơn đã tự gán, không tạo trùng).
    await this.autoAssignIfReady(caller);
  }
}
