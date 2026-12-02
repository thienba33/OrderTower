// SPDX-License-Identifier: Apache-2.0
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  OnModuleInit,
  Optional,
  ServiceUnavailableException,
} from '@nestjs/common';
import { createHash } from 'node:crypto';
import { AuditService } from '../audit/audit.service';
import type { Caller } from '../auth/auth.types';
import {
  BUSINESS_ROLE,
  isDriverOnly,
} from '../auth/permissions';
import { computeNextNumber } from '../db/id-counter';
import { DbService } from '../db/db.service';
import { OmsClientService } from '../oms-client/oms-client.service';
import { ClamAvService } from './clamav.service';
import { FILE_STORE, InMemoryFileStore } from './storage.store';
import type { FileStore } from './storage.types';
import {
  FILE_KINDS,
  type FileDownloadUrl,
  type FileFilters,
  type FileKind,
  type RetentionResult,
  type StoredFile,
  type UploadFileInput,
} from './storage.types';
import { InMemoryObjectStorage, OBJECT_STORAGE } from './object-storage';
import type { ObjectStorage } from './storage.types';

export const MAX_FILE_SIZE = 10 * 1024 * 1024;
export const MIN_DOWNLOAD_TTL_SECONDS = 30;
export const MAX_DOWNLOAD_TTL_SECONDS = 3600;
const DEFAULT_DOWNLOAD_TTL_SECONDS = 300;
const MAX_RETENTION_BATCH = 500;
const ALLOWED_MIME = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'application/pdf',
]);

function copyFile(file: StoredFile): StoredFile {
  return JSON.parse(JSON.stringify(file)) as StoredFile;
}

function optionalText(value: unknown): string | null {
  if (typeof value !== 'string') {
    return null;
  }
  const trimmed = value.trim();
  return trimmed === '' ? null : trimmed;
}

function safeName(name: string): string {
  const base = name.split(/[\\/]/).pop() ?? 'file';
  return base.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 120) || 'file';
}

@Injectable()
export class StorageService implements OnModuleInit {
  private readonly logger = new Logger(StorageService.name);
  private nextNumber = 1001;

  constructor(
    @Optional()
    @Inject(FILE_STORE)
    private readonly store: FileStore = new InMemoryFileStore(),
    @Optional()
    @Inject(OBJECT_STORAGE)
    private readonly objects: ObjectStorage = new InMemoryObjectStorage(),
    @Optional()
    private readonly db?: DbService,
    @Optional()
    private readonly clamav?: ClamAvService,
    @Optional()
    private readonly audit?: AuditService,
    @Optional()
    private readonly oms?: OmsClientService,
  ) {}

  async onModuleInit(): Promise<void> {
    const files = await this.store.list();
    this.nextNumber = computeNextNumber(
      files.map((file) => file.id),
      'F',
    );
    try {
      await this.objects.ensureBucket();
    } catch (error) {
      this.logger.error(
        `Không chuẩn bị được bucket object storage: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
    }
  }

  async upload(input: UploadFileInput, caller: Caller): Promise<StoredFile> {
    if (caller.roles.includes(BUSINESS_ROLE.CUSTOMER)) {
      throw new ForbiddenException('Khách hàng không được upload file.');
    }
    if (!FILE_KINDS.includes(input.kind)) {
      throw new BadRequestException(
        `kind phải là một trong: ${FILE_KINDS.join(', ')}.`,
      );
    }
    if (!Buffer.isBuffer(input.buffer) || input.buffer.length === 0) {
      throw new BadRequestException('File rỗng hoặc không đọc được.');
    }
    if (input.buffer.length > MAX_FILE_SIZE) {
      throw new BadRequestException(
        `File vượt quá giới hạn ${MAX_FILE_SIZE} byte.`,
      );
    }
    if (!ALLOWED_MIME.has(input.mime)) {
      throw new BadRequestException(
        `MIME ${input.mime} không được phép; chỉ nhận JPEG/PNG/WebP/PDF.`,
      );
    }
    if (
      caller.roles.includes(BUSINESS_ROLE.DRIVER) &&
      isDriverOnly(caller.roles) &&
      input.kind !== 'proof_photo'
    ) {
      throw new ForbiddenException(
        'Tài xế chỉ được upload ảnh bằng chứng giao hàng.',
      );
    }
    const orderId = optionalText(input.orderId);
    if (input.kind === 'proof_photo' && orderId === null) {
      throw new BadRequestException(
        'Ảnh bằng chứng giao hàng cần orderId.',
      );
    }
    if (orderId !== null) {
      await this.assertOrderExists(orderId);
      if (isDriverOnly(caller.roles)) {
        await this.assertDriverOwnsOrder(orderId, caller.username);
      }
    }
    const id = `F-${String(this.nextNumber++).padStart(4, '0')}`;
    const requestedDocumentId = optionalText(input.documentId);
    let documentId = id;
    let version = 1;
    let previousCurrent: StoredFile | undefined;
    if (requestedDocumentId !== null) {
      const versions = await this.store.findByDocument(requestedDocumentId);
      if (versions.length === 0) {
        throw new BadRequestException(
          `Không tìm thấy tài liệu ${requestedDocumentId} để tạo phiên bản mới.`,
        );
      }
      const current = versions.find((item) => item.isCurrent) ?? versions[versions.length - 1];
      if (current.orderId !== orderId || current.kind !== input.kind) {
        throw new BadRequestException(
          `Tài liệu ${requestedDocumentId} thuộc đơn/loại khác, không tạo phiên bản được.`,
        );
      }
      documentId = requestedDocumentId;
      version = Math.max(...versions.map((item) => item.version)) + 1;
      previousCurrent = versions.find((item) => item.isCurrent);
    }
    const now = new Date().toISOString();
    const objectKey = `files/${input.kind}/${orderId ?? 'general'}/${id}-${safeName(
      input.originalName,
    )}`;
    const sha256 = createHash('sha256').update(input.buffer).digest('hex');
    await this.objects.put(objectKey, input.buffer, input.mime);
    const scan = this.clamav
      ? await this.clamav.scan(input.buffer)
      : { status: 'clean' as const, signature: null, note: 'Không có ClamAV' };
    if (scan.status === 'error' && process.env.CLAMAV_REQUIRED === 'true') {
      await this.objects.delete(objectKey);
      throw new ServiceUnavailableException(
        `Không kiểm dịch được file: ${scan.note}`,
      );
    }
    const file: StoredFile = {
      id,
      documentId,
      version,
      isCurrent: true,
      ownerId: caller.userId,
      ownerUsername: caller.username,
      orderId,
      kind: input.kind,
      title: optionalText(input.title) ?? input.originalName,
      category: optionalText(input.category),
      objectKey,
      originalName: input.originalName,
      mime: input.mime,
      size: input.buffer.length,
      sha256,
      status: scan.status === 'infected' ? 'infected' : 'clean',
      scanNote: scan.note,
      createdAt: now,
      scannedAt: now,
      deletedAt: null,
      deleteReason: null,
    };
    if (previousCurrent) {
      previousCurrent.isCurrent = false;
      await this.store.save(previousCurrent);
    }
    await this.store.save(file);
    await this.audit?.append({
      actor: caller.username,
      role: caller.roles[0] ?? '',
      action: 'file.uploaded',
      orderId: orderId ?? id,
      from: null,
      to: file.status,
      detail: `${file.kind} ${file.id} (${documentId} v${version}), ${file.originalName}, sha256 ${file.sha256}`,
    });
    if (file.status === 'infected') {
      throw new BadRequestException(
        `File chứa mã độc (${scan.signature ?? scan.note}); đã cách ly, không tải được.`,
      );
    }
    return copyFile(file);
  }

  async listForCaller(
    filters: FileFilters,
    caller: Caller,
  ): Promise<StoredFile[]> {
    let files = await this.store.list();
    if (!filters.includeDeleted) {
      files = files.filter((file) => file.status !== 'deleted');
    }
    if (filters.orderId !== undefined) {
      files = files.filter((file) => file.orderId === filters.orderId);
    }
    if (filters.kind !== undefined) {
      files = files.filter((file) => file.kind === filters.kind);
    }
    if (filters.status !== undefined) {
      files = files.filter((file) => file.status === filters.status);
    }
    if (filters.documentId !== undefined) {
      files = files.filter((file) => file.documentId === filters.documentId);
    }
    if (filters.latestOnly) {
      files = files.filter((file) => file.isCurrent);
    }
    if (isDriverOnly(caller.roles)) {
      const allowed = await this.allowedOrderIds(caller.username);
      files = files.filter(
        (file) => file.orderId !== null && allowed.has(file.orderId),
      );
    }
    return files.sort((a, b) => a.id.localeCompare(b.id)).map(copyFile);
  }

  async getForCaller(id: string, caller: Caller): Promise<StoredFile> {
    const file = await this.requireFile(id);
    if (isDriverOnly(caller.roles)) {
      const allowed = await this.allowedOrderIds(caller.username);
      if (file.orderId === null || !allowed.has(file.orderId)) {
        throw new ForbiddenException(
          `Tài xế ${caller.username} không được xem file ${id}.`,
        );
      }
    }
    return copyFile(file);
  }

  async contentForCaller(
    id: string,
    caller: Caller,
  ): Promise<{ file: StoredFile; body: Buffer }> {
    const file = await this.getForCaller(id, caller);
    if (file.status === 'deleted') {
      throw new NotFoundException(`File ${id} đã bị xóa.`);
    }
    if (file.status === 'infected') {
      throw new ConflictException(`File ${id} bị cách ly do nhiễm mã độc.`);
    }
    if (file.status !== 'clean') {
      throw new ConflictException(`File ${id} chưa sẵn sàng để tải.`);
    }
    try {
      const object = await this.objects.get(file.objectKey);
      return { file, body: object.body };
    } catch {
      throw new NotFoundException(`Không tìm thấy object của file ${id}.`);
    }
  }

  // ShipmentsService dùng để xác nhận file bằng chứng thuộc đúng đơn và
  // đã sạch trước khi cho giao hàng.
  // Ký URL tải ngắn hạn để trình duyệt tải trực tiếp từ S3/SeaweedFS, không
  // truyền nội dung file qua API. Quyền đọc vẫn kiểm tra theo caller trước.
  async createDownloadUrl(
    id: string,
    caller: Caller,
    expiresSeconds = DEFAULT_DOWNLOAD_TTL_SECONDS,
  ): Promise<FileDownloadUrl> {
    if (
      !Number.isInteger(expiresSeconds) ||
      expiresSeconds < MIN_DOWNLOAD_TTL_SECONDS ||
      expiresSeconds > MAX_DOWNLOAD_TTL_SECONDS
    ) {
      throw new BadRequestException(
        `expires phải là số nguyên từ ${MIN_DOWNLOAD_TTL_SECONDS} đến ${MAX_DOWNLOAD_TTL_SECONDS} giây.`,
      );
    }
    const file = await this.getForCaller(id, caller);
    if (file.status === 'deleted') {
      throw new NotFoundException(`File ${id} đã bị xóa.`);
    }
    if (file.status === 'infected') {
      throw new ConflictException(`File ${id} bị cách ly do nhiễm mã độc.`);
    }
    if (file.status !== 'clean') {
      throw new ConflictException(`File ${id} chưa sẵn sàng để tải.`);
    }
    const url = await this.objects.presignGet(file.objectKey, expiresSeconds);
    await this.audit?.append({
      actor: caller.username,
      role: caller.roles[0] ?? '',
      action: 'file.download_url',
      orderId: file.orderId ?? file.id,
      from: null,
      to: file.id,
      detail: `expires=${expiresSeconds}s`,
    });
    return {
      url,
      expiresAt: new Date(Date.now() + expiresSeconds * 1000).toISOString(),
    };
  }

  // Xóa mềm + xóa object theo retention. Chỉ core chạy scheduler này; OMS
  // không có quyền truy cập object storage.
  async applyRetention(
    retentionDays: number,
    limit = 100,
  ): Promise<RetentionResult> {
    if (!Number.isInteger(retentionDays) || retentionDays < 0) {
      throw new BadRequestException(
        'retentionDays phải là số nguyên không âm.',
      );
    }
    if (!Number.isInteger(limit) || limit < 1 || limit > MAX_RETENTION_BATCH) {
      throw new BadRequestException(
        `limit phải là số nguyên từ 1 đến ${MAX_RETENTION_BATCH}.`,
      );
    }
    const result: RetentionResult = {
      scanned: 0,
      deleted: 0,
      objectsDeleted: 0,
    };
    if (retentionDays === 0) {
      return result;
    }
    const cutoff = Date.now() - retentionDays * 24 * 60 * 60 * 1000;
    const files = (await this.store.list())
      .filter((file) => Date.parse(file.createdAt) < cutoff)
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
      .slice(0, limit);
    const now = new Date().toISOString();
    for (const file of files) {
      result.scanned += 1;
      if (file.status !== 'deleted') {
        file.status = 'deleted';
        file.deletedAt = now;
        file.deleteReason = 'retention';
        await this.store.save(file);
        result.deleted += 1;
        await this.audit?.append({
          actor: 'system',
          role: 'system',
          action: 'file.retention_deleted',
          orderId: file.orderId ?? file.id,
          from: null,
          to: file.id,
          detail: `retention=${retentionDays}d`,
        });
      }
      try {
        await this.objects.delete(file.objectKey);
        result.objectsDeleted += 1;
      } catch (error) {
        this.logger.error(
          `Không xóa được object ${file.objectKey} của file ${file.id}: ${
            error instanceof Error ? error.message : String(error)
          }`,
        );
      }
    }
    return result;
  }

  async getProofPhotoForOrder(
    id: string,
    orderId: string,
  ): Promise<StoredFile> {
    const file = await this.requireFile(id);
    if (file.status !== 'clean') {
      throw new BadRequestException(
        `File ${id} đang ở trạng thái "${file.status}", không dùng làm bằng chứng.`,
      );
    }
    if (file.kind !== 'proof_photo') {
      throw new BadRequestException(`File ${id} không phải ảnh bằng chứng.`);
    }
    if (file.orderId !== orderId) {
      throw new BadRequestException(
        `File ${id} thuộc đơn ${file.orderId ?? '-'}, không phải đơn ${orderId}.`,
      );
    }
    return copyFile(file);
  }

  async delete(
    id: string,
    reason: string,
    caller: Caller,
  ): Promise<StoredFile> {
    if (typeof reason !== 'string' || reason.trim() === '') {
      throw new BadRequestException('Xóa file cần có lý do.');
    }
    const file = await this.requireFile(id);
    const canDelete =
      file.ownerUsername === caller.username ||
      caller.roles.includes(BUSINESS_ROLE.ADMIN) ||
      caller.roles.includes(BUSINESS_ROLE.MANAGER);
    if (!canDelete) {
      throw new ForbiddenException(
        `Tài khoản ${caller.username} không được xóa file ${id}.`,
      );
    }
    file.status = 'deleted';
    file.deletedAt = new Date().toISOString();
    file.deleteReason = reason.trim();
    await this.store.save(file);
    await this.audit?.append({
      actor: caller.username,
      role: caller.roles[0] ?? '',
      action: 'file.deleted',
      orderId: file.orderId ?? file.id,
      from: 'clean',
      to: 'deleted',
      detail: `Lý do: ${reason.trim()}`,
    });
    return copyFile(file);
  }

  private async requireFile(id: string): Promise<StoredFile> {
    const file = await this.store.findById(id);
    if (!file) {
      throw new NotFoundException(`Không tìm thấy file ${id}.`);
    }
    return file;
  }

  private async assertOrderExists(orderId: string): Promise<void> {
    if (this.oms && process.env.DB_APP_ROLE !== 'oms') {
      if (!(await this.oms.orderExists(orderId))) {
        throw new BadRequestException(`Không tìm thấy đơn ${orderId}.`);
      }
      return;
    }
    if (!this.db) {
      return;
    }
    const result = await this.db.query(
      'SELECT 1 FROM orders WHERE id = $1 LIMIT 1',
      [orderId],
    );
    if (result.rows.length === 0) {
      throw new BadRequestException(`Không tìm thấy đơn ${orderId}.`);
    }
  }

  private async assertDriverOwnsOrder(
    orderId: string,
    username: string,
  ): Promise<void> {
    if (this.oms && process.env.DB_APP_ROLE !== 'oms') {
      if (!(await this.oms.driverOwnsOrder(orderId, username))) {
        throw new ForbiddenException(
          `Tài xế ${username} không được upload file cho đơn ${orderId}.`,
        );
      }
      return;
    }
    if (!this.db) {
      throw new ConflictException(
        'Chưa nối cơ sở dữ liệu nên không kiểm tra được quyền tài xế.',
      );
    }
    const result = await this.db.query(
      `SELECT 1
         FROM shipments s
         JOIN drivers d ON d.id = s.driver_id
        WHERE s.order_id = $1 AND d.username = $2
        LIMIT 1`,
      [orderId, username],
    );
    if (result.rows.length === 0) {
      throw new ForbiddenException(
        `Tài xế ${username} không được upload file cho đơn ${orderId}.`,
      );
    }
  }

  private async allowedOrderIds(username: string): Promise<Set<string>> {
    if (this.oms && process.env.DB_APP_ROLE !== 'oms') {
      try {
        return new Set(await this.oms.driverOrderIds(username));
      } catch {
        return new Set();
      }
    }
    if (!this.db) {
      return new Set();
    }
    const result = await this.db.query(
      `SELECT DISTINCT s.order_id
         FROM shipments s
         JOIN drivers d ON d.id = s.driver_id
        WHERE d.username = $1`,
      [username],
    );
    return new Set(
      (result.rows as Array<{ order_id: string }>).map((row) => row.order_id),
    );
  }
}
