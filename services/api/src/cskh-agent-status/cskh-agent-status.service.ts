// SPDX-License-Identifier: Apache-2.0
import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  Optional,
} from '@nestjs/common';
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
  // Store là tham số tùy chọn, mặc định bộ nhớ: kiểm thử đơn vị không cần
  // truyền gì thêm. Khi chạy trong NestJS, mô-đun tiêm kho Postgres.
  constructor(
    private readonly audit: AuditService,
    @Optional()
    @Inject(CSKH_AGENT_STATUS_STORE)
    private readonly store: CskhAgentStatusStore = new InMemoryCskhAgentStatusStore(),
  ) {}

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
  }
}
