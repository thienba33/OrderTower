// SPDX-License-Identifier: Apache-2.0
import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import type { CoreAuditIngest } from '../core-client/core-client.service';
import { CoreClientService } from '../core-client/core-client.service';
import { DbService } from '../db/db.service';

export interface AuditOutboxPublishResult {
  published: number;
  retried: number;
  failed: number;
}

interface AuditOutboxRow {
  id: number | string;
  payload: Record<string, unknown>;
  attempts: number;
  max_attempts: number;
}

// Publisher chạy trong OMS: đọc oms.audit_outbox và đẩy sang core-api.
// Dùng sourceEventId âm để không trùng id outbox nội bộ (dương) của core.
@Injectable()
export class AuditOutboxPublisher implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(AuditOutboxPublisher.name);
  private timer?: NodeJS.Timeout;

  constructor(
    private readonly db: DbService,
    private readonly core: CoreClientService,
  ) {}

  onModuleInit(): void {
    if (
      process.env.NODE_ENV === 'test' ||
      process.env.AUDIT_MODE !== 'outbox' ||
      process.env.DB_APP_ROLE !== 'oms'
    ) {
      return;
    }
    const raw = Number(process.env.AUDIT_OUTBOX_INTERVAL_MS ?? 5000);
    if (!Number.isFinite(raw) || raw < 1000) {
      throw new Error(
        `AUDIT_OUTBOX_INTERVAL_MS không hợp lệ: "${process.env.AUDIT_OUTBOX_INTERVAL_MS}".`,
      );
    }
    this.timer = setInterval(() => {
      void this.publishPending(100).catch((error: unknown) => {
        this.logger.error(
          `Publish audit outbox lỗi: ${
            error instanceof Error ? error.message : String(error)
          }`,
        );
      });
    }, raw);
    this.timer.unref?.();
    this.logger.log(`Audit outbox publisher bật: ${raw}ms.`);
  }

  onModuleDestroy(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = undefined;
    }
  }

  async publishPending(limit = 100): Promise<AuditOutboxPublishResult> {
    const pending = await this.db.query(
      `SELECT id, payload, attempts, max_attempts
         FROM audit_outbox
        WHERE status = 'pending'
          AND (next_attempt_at IS NULL OR next_attempt_at <= now())
        ORDER BY id
        LIMIT $1`,
      [limit],
    );
    const rows = pending.rows as AuditOutboxRow[];
    const result: AuditOutboxPublishResult = {
      published: 0,
      retried: 0,
      failed: 0,
    };
    for (const row of rows) {
      try {
        const input = {
          ...row.payload,
          sourceEventId: -Number(row.id),
        } as unknown as CoreAuditIngest;
        await this.core.ingestAudit(input);
        const updated = await this.db.query(
          `UPDATE audit_outbox
              SET status = 'processed',
                  attempts = attempts + 1,
                  processed_at = now(),
                  next_attempt_at = NULL,
                  last_error = NULL
            WHERE id = $1 AND status = 'pending'`,
          [row.id],
        );
        if ((updated.rowCount ?? 0) > 0) {
          result.published += 1;
        }
      } catch (error) {
        const message =
          error instanceof Error ? error.message : String(error);
        const failed = await this.db.query(
          `UPDATE audit_outbox
              SET attempts = attempts + 1,
                  last_error = $2,
                  status = CASE
                    WHEN attempts + 1 >= max_attempts THEN 'failed'
                    ELSE 'pending'
                  END,
                  next_attempt_at = CASE
                    WHEN attempts + 1 >= max_attempts THEN NULL
                    ELSE now() + make_interval(secs => 30 * (attempts + 1))
                  END
            WHERE id = $1
            RETURNING status`,
          [row.id, message],
        );
        const status = (
          failed.rows[0] as { status?: string } | undefined
        )?.status;
        if (status === 'failed') {
          result.failed += 1;
          this.logger.error(
            `Audit outbox #${row.id} dead-letter: ${message}`,
          );
        } else {
          result.retried += 1;
          this.logger.warn(
            `Audit outbox #${row.id} lỗi, sẽ retry: ${message}`,
          );
        }
      }
    }
    return result;
  }
}
