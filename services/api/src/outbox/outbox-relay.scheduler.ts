// SPDX-License-Identifier: Apache-2.0
import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { OutboxService } from './outbox.service';

// core-api không nạp AutomationScheduler (module OMS), nên cần relay riêng
// để consume audit.record và các event khác. OMS đã có AutomationScheduler;
// relay ở OMS bỏ qua audit event để core xử lý.
@Injectable()
export class OutboxRelayScheduler implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(OutboxRelayScheduler.name);
  private timer?: NodeJS.Timeout;

  constructor(private readonly outbox: OutboxService) {}

  onModuleInit(): void {
    if (process.env.NODE_ENV === 'test' || process.env.DB_APP_ROLE === 'oms') {
      return;
    }
    const raw = Number(process.env.CORE_OUTBOX_INTERVAL_MS ?? 5000);
    if (!Number.isFinite(raw) || raw < 1000) {
      throw new Error(
        `CORE_OUTBOX_INTERVAL_MS không hợp lệ: "${process.env.CORE_OUTBOX_INTERVAL_MS}".`,
      );
    }
    this.timer = setInterval(() => {
      void this.outbox.relay(100).catch((error: unknown) => {
        this.logger.error(
          `Relay outbox lỗi: ${error instanceof Error ? error.message : String(error)}`,
        );
      });
    }, raw);
    this.timer.unref?.();
    this.logger.log(`Outbox relay core bật: ${raw}ms.`);
  }

  onModuleDestroy(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = undefined;
    }
  }
}
