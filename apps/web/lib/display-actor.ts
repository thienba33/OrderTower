// SPDX-License-Identifier: Apache-2.0

// Actor hệ thống, không phải người: seed sinh dữ liệu mẫu và tác vụ hệ
// thống (khớp SYSTEM_ACTORS trong services/api/src/bi/bi.compute.ts).
// Chỉ đổi nhãn hiển thị, dữ liệu audit trong DB/API giữ nguyên.
const SYSTEM_ACTORS = ["seed", "system"];

export function isSystemActor(actor: string): boolean {
  return SYSTEM_ACTORS.includes(actor.trim().toLowerCase());
}

// Tên hiển thị của người thực hiện: tài khoản hệ thống hiện "Hệ thống",
// tài khoản người thật giữ nguyên tên đăng nhập.
export function displayActor(actor: string): string {
  return isSystemActor(actor) ? "Hệ thống" : actor;
}
