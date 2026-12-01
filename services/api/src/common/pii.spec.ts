// SPDX-License-Identifier: Apache-2.0
import { maskAddressParts, maskAddressText } from './pii';

describe('PII địa chỉ', () => {
  it('ẩn số nhà ở đầu chuỗi, giữ phần đường/phường/tỉnh', () => {
    expect(
      maskAddressText('Số 12 phố Hàng Bè, Phường Hai Bà Trưng, Hà Nội'),
    ).toBe('[đã ẩn số nhà] phố Hàng Bè, Phường Hai Bà Trưng, Hà Nội');
    expect(
      maskAddressText('12 Ngõ 34 Đường Lê Lợi, Phường Hàng Bài, Hà Nội'),
    ).toBe('[đã ẩn số nhà] Ngõ 34 Đường Lê Lợi, Phường Hàng Bài, Hà Nội');
  });

  it('không làm thay đổi chuỗi không có số nhà', () => {
    expect(maskAddressText('Phường Hàng Bài, Hà Nội')).toBe(
      'Phường Hàng Bài, Hà Nội',
    );
    expect(maskAddressText('')).toBe('');
    expect(maskAddressText(null)).toBe('');
  });

  it('chỉ trả phần hành chính, bỏ số nhà/tên đường/chuỗi thô', () => {
    expect(
      maskAddressParts({
        street: 'Số 12 phố Hàng Bè',
        ward: 'Phường Hai Bà Trưng',
        district: 'Quận Hoàn Kiếm',
        province: 'Hà Nội',
        raw: 'Số 12 phố Hàng Bè, Phường Hai Bà Trưng, Hà Nội',
      }),
    ).toEqual({
      ward: 'Phường Hai Bà Trưng',
      district: 'Quận Hoàn Kiếm',
      province: 'Hà Nội',
    });
  });

  it('trả null khi không có phần hành chính', () => {
    expect(maskAddressParts(null)).toBeNull();
    expect(maskAddressParts({ raw: 'Số 12 phố Hàng Bè' })).toBeNull();
    expect(maskAddressParts({ street: 'Số 12 phố Hàng Bè' })).toBeNull();
  });
});
