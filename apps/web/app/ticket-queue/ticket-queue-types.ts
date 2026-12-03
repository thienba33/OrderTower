// SPDX-License-Identifier: Apache-2.0

// Hình API của ticket hủy/hoàn trong hàng chờ duyệt: dùng lại ApiTicket
// của màn Chăm sóc khách hàng (đã có đủ trường quyết định: decidedBy,
// decidedAt, decisionReason). Màn này chỉ hiện ticket hủy/hoàn (loại
// trong APPROVAL_TICKET_TYPES), ticket luồng cũ không vào hàng chờ duyệt.
export type { ApiTicket } from "../customer-care/customer-care-types";
import type { ApiTicket } from "../customer-care/customer-care-types";

// Trạng thái đích áp lên đơn theo loại ticket.
export function ticketApplyTarget(ticket: ApiTicket): "Hủy" | "Hoàn" {
  return ticket.type === "Hủy đơn" ? "Hủy" : "Hoàn";
}

// Nhãn nút áp trên 1 ticket đã duyệt.
export function ticketApplyLabel(ticket: ApiTicket): string {
  return ticket.type === "Hủy đơn" ? "Áp hủy đơn" : "Áp hoàn hàng";
}
