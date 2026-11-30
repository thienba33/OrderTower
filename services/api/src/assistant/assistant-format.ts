// SPDX-License-Identifier: Apache-2.0

const VN_DATE_TIME = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Ho_Chi_Minh',
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
});

// Trả về dd/mm/yyyy HH:mm theo giờ Việt Nam. Giữ nguyên chuỗi nếu không parse
// được để không làm mất dữ liệu gốc.
export function formatVnDateTime(
  value: string | null | undefined,
): string | null {
  if (value === null || value === undefined || value.trim() === '') {
    return null;
  }
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return value;
  }
  const parts = VN_DATE_TIME.formatToParts(date);
  const read = (type: string): string =>
    parts.find((part) => part.type === type)?.value ?? '';
  return `${read('day')}/${read('month')}/${read('year')} ${read('hour')}:${read('minute')}`;
}
