// SPDX-License-Identifier: Apache-2.0
import { formatVnDateTime } from './assistant-format';

describe('assistant date formatting', () => {
  it('đổi ISO sang giờ Việt Nam', () => {
    expect(formatVnDateTime('2026-11-26T15:38:55.332Z')).toBe(
      '26/11/2026 22:38',
    );
  });

  it('giữ null và chuỗi không phải ngày', () => {
    expect(formatVnDateTime(null)).toBeNull();
    expect(formatVnDateTime('không rõ')).toBe('không rõ');
  });
});
