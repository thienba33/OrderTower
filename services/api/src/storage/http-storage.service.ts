// SPDX-License-Identifier: Apache-2.0
import { Injectable, Optional } from '@nestjs/common';
import type { Caller } from '../auth/auth.types';
import { CoreClientService } from '../core-client/core-client.service';
import { TenantContextService } from '../tenant/tenant-context.service';
import type {
  FileDownloadUrl,
  FileFilters,
  StoredFile,
  UploadFileInput,
} from './storage.types';

// StorageService cho OMS: metadata/file đi qua core-api; OMS không đọc/ghi
// trực tiếp core.files, không giữ object key ngoài dữ liệu trả về.
@Injectable()
export class HttpStorageService {
  constructor(
    private readonly core: CoreClientService,
    @Optional() private readonly tenant?: TenantContextService,
  ) {}

  async onModuleInit(): Promise<void> {
    // Bucket/ClamAV do core quản lý.
  }

  async upload(input: UploadFileInput, caller: Caller): Promise<StoredFile> {
    return this.core.uploadFile(
      input,
      caller,
      caller.tenantId ?? this.tenant?.getTenantId(),
    );
  }

  async listForCaller(
    filters: FileFilters,
    caller: Caller,
  ): Promise<StoredFile[]> {
    return this.core.listFiles(filters, caller);
  }

  async getForCaller(id: string, caller: Caller): Promise<StoredFile> {
    return this.core.getFile(id, caller);
  }

  async contentForCaller(
    id: string,
    caller: Caller,
  ): Promise<{ file: StoredFile; body: Buffer }> {
    return this.core.fileContent(id, caller);
  }

  async createDownloadUrl(
    id: string,
    caller: Caller,
    expiresSeconds?: number,
  ): Promise<FileDownloadUrl> {
    return this.core.fileDownloadUrl(id, caller, expiresSeconds);
  }

  async getProofPhotoForOrder(
    fileId: string,
    orderId: string,
  ): Promise<StoredFile> {
    return this.core.getProofPhoto(
      fileId,
      orderId,
      this.tenant?.getTenantId(),
    );
  }

  async delete(
    id: string,
    reason: string,
    caller: Caller,
  ): Promise<StoredFile> {
    return this.core.deleteFile(id, reason, caller);
  }
}
