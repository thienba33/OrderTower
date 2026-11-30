// SPDX-License-Identifier: Apache-2.0

// Assistant không cần PII thô. Trước khi gửi câu hỏi/lịch sử sang model và
// trước khi trả câu trả lời, che SĐT/email. Không cố che tên/địa chỉ vì context
// nền đã không chứa các trường này; đây là lớp phòng thủ bổ sung.
const EMAIL_PATTERN = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi;
const PHONE_PATTERN = /(?:\+84|0)[\s.-]?(?:\d[\s.-]?){8,9}\d\b/g;

export function redactPii(text: string): string {
  return text
    .replace(EMAIL_PATTERN, '[EMAIL]')
    .replace(PHONE_PATTERN, '[SĐT]');
}
