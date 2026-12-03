// SPDX-License-Identifier: Apache-2.0
import {
  Controller,
  ForbiddenException,
  Get,
  Param,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import type { AuthenticatedRequest } from '../auth/auth.types';
import {
  AUDIT_READ_ROLES,
  AUDIT_VERIFY_ROLES,
} from '../auth/permissions';
import { Roles } from '../auth/roles.decorator';
import { AuditCheckpointService } from './audit-checkpoint.service';
import type {
  AuditCheckpoint,
  AuditCheckpointVerifyResult,
} from './audit-checkpoint.types';

@Controller('audit/checkpoints')
@Roles(...AUDIT_READ_ROLES)
export class AuditCheckpointController {
  constructor(private readonly checkpoints: AuditCheckpointService) {}

  private assertCore(): void {
    if (process.env.DB_APP_ROLE === 'oms') {
      throw new ForbiddenException(
        'Checkpoint audit chỉ có ở core-api.',
      );
    }
  }

  @Get()
  list(@Query('limit') limit?: string): Promise<AuditCheckpoint[]> {
    this.assertCore();
    return this.checkpoints.list(
      limit === undefined ? undefined : Number(limit),
    );
  }

  @Post()
  @Roles(...AUDIT_VERIFY_ROLES)
  create(@Req() req: AuthenticatedRequest): Promise<AuditCheckpoint> {
    this.assertCore();
    return this.checkpoints.create(req.user.username);
  }

  @Get(':id/verify')
  @Roles(...AUDIT_VERIFY_ROLES)
  verify(
    @Param('id') id: string,
  ): Promise<AuditCheckpointVerifyResult> {
    this.assertCore();
    return this.checkpoints.verify(Number(id));
  }
}
