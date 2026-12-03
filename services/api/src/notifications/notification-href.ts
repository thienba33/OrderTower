// SPDX-License-Identifier: Apache-2.0

const MAX_INTERNAL_HREF_LENGTH = 500;

// Chỉ cho phép đường dẫn nội bộ của app. Chặn scheme (javascript:, data:),
// protocol-relative (//host), backslash và ký tự điều khiển để citation/link
// không thể bị dùng làm stored link injection.
export function isSafeInternalHref(value: unknown): value is string {
  if (typeof value !== 'string' || value !== value.trim()) {
    return false;
  }
  const href = value;
  if (href.length === 0 || href.length > MAX_INTERNAL_HREF_LENGTH) {
    return false;
  }
  if (!href.startsWith('/') || href.startsWith('//')) {
    return false;
  }
  if (/[\\\s\u0000-\u001f\u007f]/.test(href)) {
    return false;
  }
  return true;
}

export function safeInternalHref(value: unknown, fallback: string): string {
  return isSafeInternalHref(value) ? value : fallback;
}
