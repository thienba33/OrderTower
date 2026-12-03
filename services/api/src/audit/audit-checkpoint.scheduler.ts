// SPDX-License-Identifier: Apache-2.0
import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { AuditCheckpointService } from './audit-checkpoint.service';

// Checkpoint audit ra object storage là lớp WORM off-site lite: chuỗi trong
// Postgres vẫn là nguồn chính, checkpoint JSON ở S3 giúp phát hiện sửa/xóa
// ngoài DB và giữ bằng chứng độc lập. Chỉ core chạy scheduler.
@Injectable()
export class AuditCheckpointScheduler
  implements OnModuleInit, OnModuleDestroy
{
  private readonly logger = new Logger(AuditCheckpointScheduler.name);
  private timer?: NodeJS.Timeout;

  constructor(private readonly checkpoints: AuditCheckpointService) {}

  onModuleInit(): void {
    if (
      process.env.NODE_ENV === 'test' ||
      process.env.DB_APP_ROLE === 'oms' ||
      process.env.AUDIT_CHECKPOINT_ENABLED === 'false'
    ) {
      return;
    }
    const raw = Number(process.env.AUDIT_CHECKPOINT_INTERVAL_MS ?? 86400000);
    if (!Number.isFinite(raw) || raw < 60000) {
      throw new Error(
        `AUDIT_CHECKPOINT_INTERVAL_MS không hợp lệ: "${process.env.AUDIT_CHECKPOINT_INTERVAL_MS}".`,
      );
    }
    void this.runOnce();
    this.timer = setInterval(() => void this.runOnce(), raw);
    this.timer.unref?.();
    this.logger.log(`Audit checkpoint bật: quét ${raw}ms.`);
  }

  onModuleDestroy(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = undefined;
    }
  }

  private async runOnce(): Promise<void> {
    try {
      const checkpoint = await this.checkpoints.create('system:scheduler');
      this.logger.log(
        `Audit checkpoint #${checkpoint.id} seq=${checkpoint.seq} checked=${checkpoint.checked}.`,
      );
    } catch (error) {
      this.logger.error(
        `Audit checkpoint lỗi: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
    }
  }
}
