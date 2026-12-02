// SPDX-License-Identifier: Apache-2.0
import {
  BadRequestException,
  Body,
  Controller,
  ForbiddenException,
  Post,
  UseGuards,
} from '@nestjs/common';
import { InternalTokenGuard } from '../auth/internal-token.guard';
import { Public } from '../auth/public.decorator';
import { TenantContextService } from '../tenant/tenant-context.service';
import { AuditService } from './audit.service';
import type {
  AuditRecord,
  AuditSearchResult,
  AuditVerifyResult,
  NewAuditRecord,
} from './audit.types';

function requiredText(
  body: Record<string, unknown>,
  field: string,
): string {
  const value = body[field];
  if (typeof value !== 'string' || value.trim() === '') {
    throw new BadRequestException(`${field} phải là chuỗi không rỗng.`);
  }
  return value.trim();
}

function optionalText(
  body: Record<string, unknown>,
  field: string,
): string | null {
  const value = body[field];
  if (value === undefined || value === null) {
    return null;
  }
  if (typeof value !== 'string') {
    throw new BadRequestException(`${field} phải là chuỗi hoặc null.`);
  }
  return value;
}

// Endpoint nội bộ cho OMS audit outbox. Không dùng token người dùng; bảo vệ
// bằng INTERNAL_API_TOKEN + NetworkPolicy. Chỉ core-api được nhận ingest.
@Controller('audit')
@Public()
@UseGuards(InternalTokenGuard)
export class AuditIngestController {
  constructor(
    private readonly audit: AuditService,
    private readonly tenant: TenantContextService,
  ) {}

  private assertCore(): void {
    if (process.env.DB_APP_ROLE === 'oms') {
      throw new ForbiddenException(
        'OMS không nhận audit internal; endpoint chỉ dành cho core-api.',
      );
    }
  }

  @Post('ingest')
  async ingest(@Body() body: Record<string, unknown>): Promise<AuditRecord> {
    this.assertCore();
    const payload = body ?? {};
    const sourceEventId = Number(payload.sourceEventId);
    if (
      !Number.isSafeInteger(sourceEventId) ||
      sourceEventId === 0
    ) {
      throw new BadRequestException('sourceEventId phải là số nguyên khác 0.');
    }
    const at = optionalText(payload, 'at');
    if (at !== null && Number.isNaN(Date.parse(at))) {
      throw new BadRequestException('at phải là ISO timestamp hợp lệ.');
    }
    const input: NewAuditRecord = {
      actor: requiredText(payload, 'actor'),
      role: requiredText(payload, 'role'),
      action: requiredText(payload, 'action'),
      orderId: requiredText(payload, 'orderId'),
      from: optionalText(payload, 'from'),
      to: optionalText(payload, 'to'),
      detail: optionalText(payload, 'detail') ?? '',
      ...(at !== null ? { at } : {}),
      sourceEventId,
    };
    const tenantId = optionalText(payload, 'tenantId');
    return this.tenant.run(tenantId, () => this.audit.append(input));
  }

  @Post('internal/list')
  list(): Promise<AuditRecord[]> {
    this.assertCore();
    return this.audit.getAll();
  }

  @Post('internal/search')
  search(
    @Body() body: Record<string, unknown>,
  ): Promise<AuditSearchResult> {
    this.assertCore();
    const payload = body ?? {};
    const text = (field: string): string | undefined =>
      typeof payload[field] === 'string'
        ? (payload[field] as string)
        : undefined;
    const number = (field: string): number | undefined =>
      typeof payload[field] === 'number'
        ? (payload[field] as number)
        : undefined;
    return this.audit.search({
      ...(text('q') !== undefined ? { q: text('q') } : {}),
      ...(text('actor') !== undefined ? { actor: text('actor') } : {}),
      ...(text('action') !== undefined ? { action: text('action') } : {}),
      ...(text('orderId') !== undefined ? { orderId: text('orderId') } : {}),
      ...(text('from') !== undefined ? { from: text('from') } : {}),
      ...(text('to') !== undefined ? { to: text('to') } : {}),
      ...(number('limit') !== undefined ? { limit: number('limit') } : {}),
      ...(number('offset') !== undefined ? { offset: number('offset') } : {}),
    });
  }

  @Post('internal/verify')
  verify(): Promise<AuditVerifyResult> {
    this.assertCore();
    return this.audit.verify();
  }
}
