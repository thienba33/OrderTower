// SPDX-License-Identifier: Apache-2.0

// Đầu vào khi ghi 1 bản ghi audit. seq, prevHash và hash do AuditService tự tính.
export interface NewAuditRecord {
  actor: string;
  role: string;
  action: string;
  orderId: string;
  from?: string | null;
  to?: string | null;
  detail?: string;
  at?: string;
  // Id outbox khi audit được ghi qua outbox (AUDIT_MODE=outbox); dùng để
  // chống ghi trùng khi relay retry. Bản ghi trực tiếp không có trường này.
  sourceEventId?: number;
}

// Bản ghi audit chỉ ghi thêm: hash nối từ hash của bản ghi trước đó.
export interface AuditRecord {
  seq: number;
  at: string;
  actor: string;
  role: string;
  action: string;
  orderId: string;
  from: string | null;
  to: string | null;
  detail: string;
  prevHash: string;
  hash: string;
}

export interface AuditVerifyResult {
  valid: boolean;
  checked: number;
  // Số thứ tự của bản ghi đầu tiên bị hỏng, null khi chuỗi còn nguyên.
  brokenAt: number | null;
}

// Bộ lọc tìm kiếm audit. q tìm gần đúng trên actor/action/orderId/detail;
// actor/action/orderId lọc riêng; from/to là ISO timestamp.
export interface AuditSearchFilters {
  q?: string;
  actor?: string;
  action?: string;
  orderId?: string;
  from?: string;
  to?: string;
  limit?: number;
  offset?: number;
}

export interface AuditSearchResult {
  items: AuditRecord[];
  total: number;
  limit: number;
  offset: number;
}
