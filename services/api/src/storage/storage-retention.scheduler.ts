// SPDX-License-Identifier: Apache-2.0
import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { StorageService } from './storage.service';

// Retention chỉ chạy ở core-api nơi giữ object storage và metadata gốc.
// OMS dùng HttpStorageService nên không có quyền xóa object.
@Injectable()
export class StorageRetentionScheduler
  implements OnModuleInit, OnModuleDestroy
{
  private readonly logger = new Logger(StorageRetentionScheduler.name);
  private timer?: NodeJS.Timeout;

  constructor(private readonly storage: StorageService) {}

  onModuleInit(): void {
    if (
      process.env.NODE_ENV === 'test' ||
      process.env.DB_APP_ROLE === 'oms' ||
      process.env.STORAGE_MODE === 'http'
    ) {
      return;
    }
    const days = Number(process.env.FILE_RETENTION_DAYS ?? 0);
    if (!Number.isFinite(days) || days < 0) {
      throw new Error(
        `FILE_RETENTION_DAYS không hợp lệ: "${process.env.FILE_RETENTION_DAYS}".`,
      );
    }
    if (days === 0) {
      this.logger.log('Retention file tắt (FILE_RETENTION_DAYS=0).');
      return;
    }
    const raw = Number(process.env.FILE_RETENTION_INTERVAL_MS ?? 86400000);
    if (!Number.isFinite(raw) || raw < 60000) {
      throw new Error(
        `FILE_RETENTION_INTERVAL_MS không hợp lệ: "${process.env.FILE_RETENTION_INTERVAL_MS}".`,
      );
    }
    void this.runOnce(days);
    this.timer = setInterval(() => void this.runOnce(days), raw);
    this.timer.unref?.();
    this.logger.log(`Retention file bật: ${days} ngày, quét ${raw}ms.`);
  }

  onModuleDestroy(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = undefined;
    }
  }

  private async runOnce(days: number): Promise<void> {
    try {
      const result = await this.storage.applyRetention(days, 100);
      if (result.scanned > 0) {
        this.logger.log(
          `Retention file: quét ${result.scanned}, xóa mềm ${result.deleted}, xóa object ${result.objectsDeleted}.`,
        );
      }
    } catch (error) {
      this.logger.error(
        `Retention file lỗi: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
    }
  }
}
