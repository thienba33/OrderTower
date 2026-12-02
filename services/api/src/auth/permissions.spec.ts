// SPDX-License-Identifier: Apache-2.0
import {
  RESTRICTED_FLAG_READ_ROLES,
  TELEMETRY_READ_ROLES,
  TWIN_READ_ROLES,
} from './permissions';

// Khóa luật phân quyền telemetry và cờ hạn chế bằng test: đổi danh sách
// vai ở đây là đổi ai được đọc dữ liệu vận hành, phải sửa test cùng lúc.
describe('permissions', () => {
  it('telemetry readings và NGSI chỉ vai điều hành được đọc (kho, CSKH, tài xế đều không)', () => {
    expect([...TELEMETRY_READ_ROLES].sort()).toEqual(
      ['Điều phối viên', 'Quản lý', 'Quản trị viên'].sort(),
    );
  });

  it('twin cho thêm vai Tài xế qua cổng role (service lọc theo người gọi)', () => {
    expect([...TWIN_READ_ROLES].sort()).toEqual(
      ['Điều phối viên', 'Quản lý', 'Quản trị viên', 'Tài xế'].sort(),
    );
  });

  it('cờ hạn chế: Điều phối viên không có trong luật đọc cấp class (chỉ mở ở cấp method cho GET)', () => {
    expect(RESTRICTED_FLAG_READ_ROLES).not.toContain('Điều phối viên');
    expect([...RESTRICTED_FLAG_READ_ROLES].sort()).toEqual(
      ['Nhân viên chăm sóc khách hàng', 'Quản lý', 'Quản trị viên'].sort(),
    );
  });
});
