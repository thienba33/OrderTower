// SPDX-License-Identifier: Apache-2.0

// Kiểu của tệp định nghĩa luồng, xem services/api/src/workflow/definitions/.
export interface WorkflowTransition {
  from: string;
  to: string;
  // Vai chính của chuyển (giữ lại để tương thích ngược: mọi chuyển cũ chỉ
  // có 1 vai, và các chỗ hiển thị vẫn dùng vai này).
  role: string;
  // Danh sách đầy đủ các vai được làm chuyển này, khi 1 chuyển mở cho
  // nhiều vai. Vắng thì chỉ vai `role` được làm. Khi có thì `role` phải
  // là 1 vai trong danh sách.
  roles?: string[];
  guard: string;
}

// Các vai được làm 1 chuyển: danh sách `roles` khi có, không thì vai đơn.
export function transitionRoles(transition: WorkflowTransition): string[] {
  return transition.roles ?? [transition.role];
}

export interface WorkflowDefinition {
  definitionId: string;
  version: string;
  note?: string;
  states: string[];
  transitions: WorkflowTransition[];
  guards: string[];
  approvals: string[];
}

// Kết quả kiểm tra 1 lần chuyển trạng thái.
export interface TransitionCheck {
  allowed: boolean;
  // Vai đã khớp khi được phép (vai của người gọi, để ghi lịch sử đúng vai
  // đã thực thi khi 1 chuyển mở cho nhiều vai); khi bị từ chối vì sai vai
  // thì là vai chính của chuyển; null khi không có chuyển nào khớp.
  requiredRole: string | null;
  // Lý do từ chối, null khi được phép.
  reason: string | null;
}
