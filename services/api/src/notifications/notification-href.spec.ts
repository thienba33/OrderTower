// SPDX-License-Identifier: Apache-2.0
import { isSafeInternalHref, safeInternalHref } from './notification-href';

describe('notification-href', () => {
  it('cho phép path nội bộ', () => {
    for (const href of [
      '/orders/DH-1001',
      '/notifications?tab=unread',
      '/warehouse#low-stock',
      '/orders/DH-1001/edit',
    ]) {
      expect(isSafeInternalHref(href)).toBe(true);
      expect(safeInternalHref(href, '/fallback')).toBe(href);
    }
  });

  it('chặn scheme, protocol-relative, backslash, control char', () => {
    for (const href of [
      'javascript:alert(1)',
      'data:text/html,<script>alert(1)</script>',
      'https://evil.example/phish',
      '//evil.example/phish',
      '/\\evil.example',
      '/orders/\nDH-1',
      ' /orders/DH-1',
      '',
      null,
      undefined,
      123,
    ]) {
      expect(isSafeInternalHref(href)).toBe(false);
      expect(safeInternalHref(href, '/fallback')).toBe('/fallback');
    }
  });
});
