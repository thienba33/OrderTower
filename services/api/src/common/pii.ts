// SPDX-License-Identifier: Apache-2.0
import type { AddressInput } from '../address/address.types';

// Ẩn số nhà/ngõ ở đầu chuỗi địa chỉ, giữ phần đường/phường/quận/tỉnh để
// vẫn đối soát được nghiệp vụ. Đây là lớp phòng thủ cho các chỗ ghi audit
// hoặc trả dữ liệu công khai; không thay thế engine PII đầy đủ ở Tier 1.
const HOUSE_NUMBER_PATTERN = /^\s*(?:số|so)\s*\d+[a-zA-Z0-9/.-]*\s*,?\s*/iu;
const LEADING_HOUSE_NUMBER_PATTERN = /^\s*\d+[a-zA-Z0-9/.-]*\s*,?\s*/u;

export function maskAddressText(value: string | null | undefined): string {
  if (typeof value !== 'string') {
    return '';
  }
  const trimmed = value.trim();
  if (trimmed === '') {
    return '';
  }
  return trimmed
    .replace(HOUSE_NUMBER_PATTERN, '[đã ẩn số nhà] ')
    .replace(LEADING_HOUSE_NUMBER_PATTERN, '[đã ẩn số nhà] ');
}

export interface MaskedAddressParts {
  province?: string;
  district?: string;
  ward?: string;
}

// Chỉ trả các phần hành chính đủ để khách nhận diện khu vực giao; không
// trả số nhà, tên đường hay chuỗi địa chỉ thô.
export function maskAddressParts(
  address: AddressInput | null | undefined,
): MaskedAddressParts | null {
  if (!address) {
    return null;
  }
  const masked: MaskedAddressParts = {};
  for (const key of ['province', 'district', 'ward'] as const) {
    const value = address[key];
    if (typeof value === 'string' && value.trim() !== '') {
      masked[key] = value.trim();
    }
  }
  return Object.keys(masked).length > 0 ? masked : null;
}
