// SPDX-License-Identifier: Apache-2.0
import { redactPii } from './assistant-redaction';

describe('assistant PII redaction', () => {
  it('che số điện thoại Việt Nam', () => {
    expect(redactPii('Gọi 0901234501 nhé')).toBe('Gọi [SĐT] nhé');
    expect(redactPii('SĐT +84 901 234 567')).toBe('SĐT [SĐT]');
    expect(redactPii('SĐT 0901 234 567')).toBe('SĐT [SĐT]');
  });

  it('che email', () => {
    expect(redactPii('Gửi a.b+c@example.com')).toBe('Gửi [EMAIL]');
  });

  it('không phá mã đơn và ngày', () => {
    const text = 'Đơn DH-1009 hạn 26/11/2026 22:38';
    expect(redactPii(text)).toBe(text);
  });
});
