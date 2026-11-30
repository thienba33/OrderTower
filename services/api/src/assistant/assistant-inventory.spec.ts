// SPDX-License-Identifier: Apache-2.0
import { inventoryView, lowStockThreshold } from './assistant-inventory';

describe('assistant inventory helpers', () => {
  const original = process.env.ASSISTANT_LOW_STOCK_THRESHOLD;

  afterEach(() => {
    if (original === undefined) {
      delete process.env.ASSISTANT_LOW_STOCK_THRESHOLD;
    } else {
      process.env.ASSISTANT_LOW_STOCK_THRESHOLD = original;
    }
  });

  it('tách available/reserved/onHand', () => {
    expect(
      inventoryView({
        sku: 'CK-03',
        name: 'Cá khô 300g',
        unit: 'gói',
        unitPrice: 50000,
        stock: 324,
        reserved: 7,
      }),
    ).toEqual({
      sku: 'CK-03',
      name: 'Cá khô 300g',
      unit: 'gói',
      available: 324,
      reserved: 7,
      onHand: 331,
    });
  });

  it('đọc threshold từ env và clamp', () => {
    process.env.ASSISTANT_LOW_STOCK_THRESHOLD = '5';
    expect(lowStockThreshold()).toBe(5);
    process.env.ASSISTANT_LOW_STOCK_THRESHOLD = '-3';
    expect(lowStockThreshold()).toBe(0);
    process.env.ASSISTANT_LOW_STOCK_THRESHOLD = 'abc';
    expect(lowStockThreshold()).toBe(10);
  });
});
