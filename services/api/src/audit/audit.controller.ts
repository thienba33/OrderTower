// SPDX-License-Identifier: Apache-2.0
import { Controller, Get, Query } from '@nestjs/common';
import {
  AUDIT_READ_ROLES,
  AUDIT_VERIFY_ROLES,
} from '../auth/permissions';
import { Roles } from '../auth/roles.decorator';
import { AuditService } from './audit.service';
import type {
  AuditRecord,
  AuditSearchResult,
  AuditVerifyResult,
} from './audit.types';

@Controller('audit')
export class AuditController {
  constructor(private readonly audit: AuditService) {}

  @Get()
  @Roles(...AUDIT_READ_ROLES)
  async list(): Promise<AuditRecord[]> {
    return this.audit.getAll();
  }

  @Get('search')
  @Roles(...AUDIT_READ_ROLES)
  async search(
    @Query('q') q?: string,
    @Query('actor') actor?: string,
    @Query('action') action?: string,
    @Query('orderId') orderId?: string,
    @Query('from') from?: string,
    @Query('to') to?: string,
    @Query('limit') limit?: string,
    @Query('offset') offset?: string,
  ): Promise<AuditSearchResult> {
    return this.audit.search({
      ...(q !== undefined ? { q } : {}),
      ...(actor !== undefined ? { actor } : {}),
      ...(action !== undefined ? { action } : {}),
      ...(orderId !== undefined ? { orderId } : {}),
      ...(from !== undefined ? { from } : {}),
      ...(to !== undefined ? { to } : {}),
      ...(limit !== undefined ? { limit: Number(limit) } : {}),
      ...(offset !== undefined ? { offset: Number(offset) } : {}),
    });
  }

  // Endpoint kiểm tra chuỗi, dùng cho bài kiểm thử bắt buộc của Issue #17.
  @Get('verify')
  @Roles(...AUDIT_VERIFY_ROLES)
  async verify(): Promise<AuditVerifyResult> {
    return this.audit.verify();
  }
}
