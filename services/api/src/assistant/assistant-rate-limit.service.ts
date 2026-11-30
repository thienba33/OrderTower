// SPDX-License-Identifier: Apache-2.0
import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { DbService } from '../db/db.service';

const LIMIT_PER_WINDOW = 10;
export const ASSISTANT_TENANT_LIMIT_PER_WINDOW = 60;
const WINDOW_MS = 60_000;
const CLEANUP_INTERVAL_MS = 60 * 60_000;

export interface AssistantRateLimitResult {
  allowed: boolean;
  count: number;
  resetAt: Date;
}

@Injectable()
export class AssistantRateLimitService
  implements OnModuleInit, OnModuleDestroy
{
  private readonly logger = new Logger(AssistantRateLimitService.name);
  private cleanupTimer: NodeJS.Timeout | null = null;

  constructor(private readonly db: DbService) {}

  onModuleInit(): void {
    this.cleanupTimer = setInterval(() => {
      void this.cleanup();
    }, CLEANUP_INTERVAL_MS);
    this.cleanupTimer.unref?.();
  }

  onModuleDestroy(): void {
    if (this.cleanupTimer) {
      clearInterval(this.cleanupTimer);
      this.cleanupTimer = null;
    }
  }

  async consume(
    userId: string,
    limit = LIMIT_PER_WINDOW,
  ): Promise<AssistantRateLimitResult> {
    const windowStart = new Date(
      Math.floor(Date.now() / WINDOW_MS) * WINDOW_MS,
    );
    const resetAt = new Date(windowStart.getTime() + WINDOW_MS);
    try {
      const result = await this.db.query(
        `INSERT INTO assistant_rate_limits (user_id, window_start, count)
         VALUES ($1, $2, 1)
         ON CONFLICT (tenant_id, user_id, window_start)
         DO UPDATE SET count = assistant_rate_limits.count + 1
         RETURNING count`,
        [userId, windowStart.toISOString()],
      );
      const count = Number(
        (result.rows[0] as { count?: unknown } | undefined)?.count ?? 1,
      );
      return {
        allowed: count <= limit,
        count,
        resetAt,
      };
    } catch (error) {
      // DB là thành phần core; nếu limiter lỗi tạm thời thì không chặn chat.
      this.logger.warn(
        `Không đọc được rate limit assistant: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
      return { allowed: true, count: 0, resetAt };
    }
  }

  async cleanup(): Promise<void> {
    try {
      await this.db.query(
        `DELETE FROM assistant_rate_limits
         WHERE window_start < now() - interval '1 hour'`,
      );
    } catch (error) {
      this.logger.warn(
        `Không dọn được rate limit assistant: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
    }
  }
}
