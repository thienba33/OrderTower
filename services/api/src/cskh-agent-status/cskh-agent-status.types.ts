// SPDX-License-Identifier: Apache-2.0

// Trạng thái nhận cuộc gọi của 1 nhân viên CSKH: sẵn sàng nhận cuộc mới,
// đang gọi (đang xử lý 1 phân đơn telesale), hoặc tạm dừng nhận cuộc mới.
export type CskhAgentStatusValue = 'Sẵn sàng' | 'Đang gọi' | 'Tạm dừng';

export const CSKH_AGENT_STATUSES: readonly CskhAgentStatusValue[] = [
  'Sẵn sàng',
  'Đang gọi',
  'Tạm dừng',
];

export function isCskhAgentStatus(
  value: unknown,
): value is CskhAgentStatusValue {
  return (
    value === 'Sẵn sàng' || value === 'Đang gọi' || value === 'Tạm dừng'
  );
}

// 1 dòng trạng thái: nhân viên nào, trạng thái nào, đổi lúc nào.
export interface CskhAgentStatus {
  username: string;
  status: CskhAgentStatusValue;
  updatedAt: string;
}

// Lối ra vào kho trạng thái, cùng cách tổ chức như AssignmentStore.
export interface CskhAgentStatusStore {
  save(status: CskhAgentStatus): Promise<void>;
  findByUsername(username: string): Promise<CskhAgentStatus | null>;
}
