// SPDX-License-Identifier: Apache-2.0
import {
  canTransition,
  isDraftExpired,
} from './assistant-write-state';

describe('assistant write state machine', () => {
  it('chỉ cho confirm/cancel từ draft', () => {
    expect(canTransition('draft', 'confirm')).toBe(true);
    expect(canTransition('draft', 'cancel')).toBe(true);
    expect(canTransition('applied', 'confirm')).toBe(false);
    expect(canTransition('cancelled', 'cancel')).toBe(false);
    expect(canTransition('expired', 'confirm')).toBe(false);
  });

  it('phát hiện draft hết hạn', () => {
    expect(
      isDraftExpired('2026-11-30T00:00:00.000Z', Date.parse('2026-11-30T00:00:01Z')),
    ).toBe(true);
    expect(
      isDraftExpired('2026-11-30T00:00:10.000Z', Date.parse('2026-11-30T00:00:01Z')),
    ).toBe(false);
  });
});
