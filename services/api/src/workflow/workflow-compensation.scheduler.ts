// SPDX-License-Identifier: Apache-2.0
import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { WorkflowCompensationService } from './workflow-compensation.service';

// Chỉ OMS (WORKFLOW_MODE=http) sở hữu hàng đợi compensation; core-api không
// có bảng oms.workflow_compensations và không được chạy scheduler này.
@Injectable()
export class WorkflowCompensationScheduler
  implements OnModuleInit, OnModuleDestroy
{
  private readonly logger = new Logger(WorkflowCompensationScheduler.name);
  private timer?: NodeJS.Timeout;

  constructor(
    private readonly compensations: WorkflowCompensationService,
  ) {}

  onModuleInit(): void {
    if (
      process.env.NODE_ENV === 'test' ||
      process.env.WORKFLOW_MODE !== 'http'
    ) {
      return;
    }
    const raw = Number(process.env.WORKFLOW_COMPENSATION_INTERVAL_MS ?? 5000);
    if (!Number.isFinite(raw) || raw < 1000) {
      throw new Error(
        `WORKFLOW_COMPENSATION_INTERVAL_MS không hợp lệ: "${process.env.WORKFLOW_COMPENSATION_INTERVAL_MS}".`,
      );
    }
    // Chạy ngay một lượt để dọn compensation tồn đọng sau restart, rồi định kỳ.
    void this.runOnce();
    this.timer = setInterval(() => void this.runOnce(), raw);
    this.timer.unref?.();
    this.logger.log(`Bù trừ workflow bật: ${raw}ms.`);
  }

  onModuleDestroy(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = undefined;
    }
  }

  private async runOnce(): Promise<void> {
    try {
      const result = await this.compensations.processDue(20);
      if (
        result.processed > 0 ||
        result.retried > 0 ||
        result.deadLetter > 0
      ) {
        this.logger.log(
          `Bù trừ workflow: xử lý ${result.processed}, retry ${result.retried}, dead ${result.deadLetter}.`,
        );
      }
    } catch (error) {
      this.logger.error(
        `Bù trừ workflow lỗi: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
    }
  }
}
