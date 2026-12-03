// SPDX-License-Identifier: Apache-2.0
import {
  BadRequestException,
  Body,
  Controller,
  Post,
  UseGuards,
} from '@nestjs/common';
import { InternalTokenGuard } from '../auth/internal-token.guard';
import { Public } from '../auth/public.decorator';
import { DbService } from '../db/db.service';

function text(value: unknown, field: string): string {
  if (typeof value !== 'string' || value.trim() === '') {
    throw new BadRequestException(`${field} phải là chuỗi không rỗng.`);
  }
  return value;
}

// Endpoint nội bộ cho core-api đọc dữ liệu OMS (workflow task, storage check).
// Bảo vệ bằng INTERNAL_API_TOKEN; không lộ route qua UI.
@Controller('internal/orders')
@Public()
@UseGuards(InternalTokenGuard)
export class InternalOrdersController {
  constructor(private readonly db: DbService) {}

  @Post('exists')
  async exists(
    @Body() body: Record<string, unknown>,
  ): Promise<{ exists: boolean }> {
    const orderId = text((body ?? {}).orderId, 'orderId');
    const result = await this.db.query(
      'SELECT 1 FROM orders WHERE id = $1 LIMIT 1',
      [orderId],
    );
    return { exists: result.rows.length > 0 };
  }

  @Post('deadlines')
  async deadlines(): Promise<{
    items: Array<{ id: string; deadline: string }>;
  }> {
    const result = await this.db.query(
      'SELECT id, deadline FROM orders WHERE deadline IS NOT NULL',
    );
    return {
      items: (result.rows as Array<{ id: string; deadline: unknown }>).map(
        (row) => ({
          id: row.id,
          deadline:
            row.deadline instanceof Date
              ? row.deadline.toISOString()
              : String(row.deadline),
        }),
      ),
    };
  }

  @Post('driver-ids')
  async driverIds(
    @Body() body: Record<string, unknown>,
  ): Promise<{ orderIds: string[] }> {
    const username = text((body ?? {}).username, 'username');
    const result = await this.db.query(
      `SELECT DISTINCT s.order_id
         FROM shipments s
         JOIN drivers d ON d.id = s.driver_id
        WHERE d.username = $1`,
      [username],
    );
    return {
      orderIds: (result.rows as Array<{ order_id: string }>).map(
        (row) => row.order_id,
      ),
    };
  }

  @Post('driver-owns')
  async driverOwns(
    @Body() body: Record<string, unknown>,
  ): Promise<{ owns: boolean }> {
    const payload = body ?? {};
    const orderId = text(payload.orderId, 'orderId');
    const username = text(payload.username, 'username');
    const result = await this.db.query(
      `SELECT 1
         FROM shipments s
         JOIN drivers d ON d.id = s.driver_id
        WHERE s.order_id = $1 AND d.username = $2
        LIMIT 1`,
      [orderId, username],
    );
    return { owns: result.rows.length > 0 };
  }
}
