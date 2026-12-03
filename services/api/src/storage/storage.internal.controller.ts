// SPDX-License-Identifier: Apache-2.0
import {
  BadRequestException,
  Body,
  Controller,
  ForbiddenException,
  Post,
  UseGuards,
} from '@nestjs/common';
import type { Caller } from '../auth/auth.types';
import { InternalTokenGuard } from '../auth/internal-token.guard';
import { Public } from '../auth/public.decorator';
import { TenantContextService } from '../tenant/tenant-context.service';
import { StorageService } from './storage.service';
import {
  FILE_KINDS,
  type FileFilters,
  type FileKind,
  type StoredFile,
  type UploadFileInput,
} from './storage.types';

function text(value: unknown, field: string): string {
  if (typeof value !== 'string' || value.trim() === '') {
    throw new BadRequestException(`${field} phải là chuỗi không rỗng.`);
  }
  return value;
}

function optionalText(value: unknown): string | null {
  return typeof value === 'string' ? value : null;
}

function callerFrom(body: Record<string, unknown>): Caller {
  const roles = body.roles;
  if (!Array.isArray(roles) || roles.some((role) => typeof role !== 'string')) {
    throw new BadRequestException('roles phải là mảng chuỗi.');
  }
  return {
    userId: text(body.userId, 'userId'),
    username: text(body.username, 'username'),
    roles: roles as string[],
    ...(typeof body.tenantId === 'string' ? { tenantId: body.tenantId } : {}),
  };
}

@Controller('files/internal')
@Public()
@UseGuards(InternalTokenGuard)
export class StorageInternalController {
  constructor(
    private readonly storage: StorageService,
    private readonly tenant: TenantContextService,
  ) {}

  private assertCore(): void {
    if (process.env.DB_APP_ROLE === 'oms') {
      throw new ForbiddenException(
        'OMS không nhận storage internal; endpoint chỉ dành cho core-api.',
      );
    }
  }

  @Post('upload')
  async upload(
    @Body() body: Record<string, unknown>,
  ): Promise<StoredFile> {
    this.assertCore();
    const payload = body ?? {};
    const caller = callerFrom(
      (payload.caller ?? {}) as Record<string, unknown>,
    );
    const raw = (payload.input ?? {}) as Record<string, unknown>;
    const buffer = Buffer.from(text(raw.bufferBase64, 'bufferBase64'), 'base64');
    if (buffer.length === 0) {
      throw new BadRequestException('File rỗng.');
    }
    const kind = text(raw.kind, 'kind');
    if (!FILE_KINDS.includes(kind as FileKind)) {
      throw new BadRequestException('kind không hợp lệ.');
    }
    const input: UploadFileInput = {
      buffer,
      originalName: text(raw.originalName, 'originalName'),
      mime: text(raw.mime, 'mime'),
      size: buffer.length,
      kind: kind as FileKind,
      orderId: optionalText(raw.orderId),
      title: optionalText(raw.title),
      category: optionalText(raw.category),
      documentId: optionalText(raw.documentId),
    };
    const tenantId =
      typeof payload.tenantId === 'string' ? payload.tenantId : caller.tenantId;
    return this.tenant.run(tenantId, () => this.storage.upload(input, caller));
  }

  @Post('list')
  list(@Body() body: Record<string, unknown>): Promise<StoredFile[]> {
    this.assertCore();
    const payload = body ?? {};
    const caller = callerFrom(
      (payload.caller ?? {}) as Record<string, unknown>,
    );
    const filters = (payload.filters ?? {}) as FileFilters;
    return this.tenant.run(caller.tenantId, () =>
      this.storage.listForCaller(filters, caller),
    );
  }

  @Post('get')
  get(@Body() body: Record<string, unknown>): Promise<StoredFile> {
    this.assertCore();
    const payload = body ?? {};
    const caller = callerFrom(
      (payload.caller ?? {}) as Record<string, unknown>,
    );
    const id = text(payload.id, 'id');
    return this.tenant.run(caller.tenantId, () =>
      this.storage.getForCaller(id, caller),
    );
  }

  @Post('content')
  async content(
    @Body() body: Record<string, unknown>,
  ): Promise<{ file: StoredFile; bodyBase64: string }> {
    this.assertCore();
    const payload = body ?? {};
    const caller = callerFrom(
      (payload.caller ?? {}) as Record<string, unknown>,
    );
    const id = text(payload.id, 'id');
    const result = await this.tenant.run(caller.tenantId, () =>
      this.storage.contentForCaller(id, caller),
    );
    return { file: result.file, bodyBase64: result.body.toString('base64') };
  }

  @Post('download-url')
  downloadUrl(
    @Body() body: Record<string, unknown>,
  ): Promise<{ url: string; expiresAt: string }> {
    this.assertCore();
    const payload = body ?? {};
    const caller = callerFrom(
      (payload.caller ?? {}) as Record<string, unknown>,
    );
    const id = text(payload.id, 'id');
    const expires =
      typeof payload.expiresSeconds === 'number'
        ? payload.expiresSeconds
        : undefined;
    return this.tenant.run(caller.tenantId, () =>
      this.storage.createDownloadUrl(id, caller, expires),
    );
  }

  @Post('delete')
  remove(@Body() body: Record<string, unknown>): Promise<StoredFile> {
    this.assertCore();
    const payload = body ?? {};
    const caller = callerFrom(
      (payload.caller ?? {}) as Record<string, unknown>,
    );
    const id = text(payload.id, 'id');
    const reason = optionalText(payload.reason) ?? '';
    return this.tenant.run(caller.tenantId, () =>
      this.storage.delete(id, reason, caller),
    );
  }

  @Post('proof-photo')
  proofPhoto(@Body() body: Record<string, unknown>): Promise<StoredFile> {
    this.assertCore();
    const payload = body ?? {};
    const fileId = text(payload.fileId, 'fileId');
    const orderId = text(payload.orderId, 'orderId');
    const tenantId =
      typeof payload.tenantId === 'string' ? payload.tenantId : undefined;
    return this.tenant.run(tenantId, () =>
      this.storage.getProofPhotoForOrder(fileId, orderId),
    );
  }
}
