// SPDX-License-Identifier: Apache-2.0
import type { InventoryItem } from '../inventory/inventory.types';

export const DEFAULT_LOW_STOCK_THRESHOLD = 10;

export interface InventoryView {
  sku: string;
  name: string;
  unit: string;
  available: number;
  reserved: number;
  onHand: number;
}

export function inventoryView(item: InventoryItem): InventoryView {
  return {
    sku: item.sku,
    name: item.name,
    unit: item.unit,
    available: item.stock,
    reserved: item.reserved,
    onHand: item.stock + item.reserved,
  };
}

export function lowStockThreshold(): number {
  const text = (process.env.ASSISTANT_LOW_STOCK_THRESHOLD ?? '').trim();
  if (text === '') {
    return DEFAULT_LOW_STOCK_THRESHOLD;
  }
  const value = Number(text);
  if (!Number.isFinite(value)) {
    return DEFAULT_LOW_STOCK_THRESHOLD;
  }
  return Math.min(1000, Math.max(0, Math.floor(value)));
}
