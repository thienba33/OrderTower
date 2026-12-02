// SPDX-License-Identifier: Apache-2.0
import type { Order } from '../orders/orders.types';
import {
  doneOrderIds,
  sortPriorityRows,
  toDisplayRow,
  toPriorityRow,
  type CallLogLike,
} from './telesale-priority';

const NOW = Date.parse('2026-11-28T10:00:00+07:00');

function makeOrder(overrides: Partial<Order> = {}): Order {
  return {
    id: 'DH-1001',
    idempotencyKey: 'key-1',
    customer: 'Hộ nước mắm A',
    phone: '0901234567',
    items: [{ sku: 'NM-40', quantity: 1 }],
    total: 142000,
    deadline: null,
    channelId: null,
    customerId: null,
    addressTrust: 100,
    addressLatitude: null,
    addressLongitude: null,
    addressLevel: 'Tin cậy cao',
    routedToCskhAt: null,
    workflowInstanceId: 'wf-1',
    state: 'Mới tạo',
    history: [],
    createdAt: '2026-11-28T09:00:00.000Z',
    updatedAt: '2026-11-28T09:00:00.000Z',
    ...overrides,
  };
}

describe('toPriorityRow', () => {
  it('đơn quá hạn là ứng viên, lý do quá SLA, ETA quá hạn, etaMinutes -1', () => {
    const row = toPriorityRow(
      makeOrder({ deadline: '2026-11-28T08:00:00+07:00' }),
      NOW,
    );
    expect(row).toMatchObject({
      orderId: 'DH-1001',
      reason: 'Quá SLA giao hẹn',
      suggestion: 'Gọi trước 08:00',
      eta: 'Quá hạn',
      etaMinutes: -1,
    });
  });

  it('đơn sắp quá hạn trong 24 giờ là ứng viên, ETA tính theo mốc giao', () => {
    const row = toPriorityRow(
      makeOrder({ deadline: '2026-11-28T15:30:00+07:00' }),
      NOW,
    );
    expect(row).toMatchObject({
      reason: 'Sắp quá SLA giao hẹn',
      suggestion: 'Gọi trước 15:30',
      eta: '5h30',
      etaMinutes: 330,
    });
  });

  it('đơn tin cậy thấp là ứng viên dù mốc giao còn xa, lý do tin cậy thấp lên trước', () => {
    const row = toPriorityRow(
      makeOrder({
        deadline: '2026-12-05T10:00:00+07:00',
        addressTrust: 40,
      }),
      NOW,
    );
    expect(row).toMatchObject({
      reason: 'Địa chỉ độ tin cậy thấp',
      suggestion: 'Xác nhận địa chỉ',
      etaMinutes: expect.any(Number),
    });
    expect((row as { etaMinutes: number }).etaMinutes).toBeGreaterThan(0);
  });

  it('đơn tin cậy thấp không có mốc giao vẫn là ứng viên, ETA -', () => {
    const row = toPriorityRow(
      makeOrder({ deadline: null, addressTrust: 20 }),
      NOW,
    );
    expect(row).toMatchObject({
      reason: 'Địa chỉ độ tin cậy thấp',
      eta: '-',
      etaMinutes: null,
    });
  });

  it('đơn giá trị cao sắp quá hạn thì lý do là giá trị cao (trước SLA)', () => {
    const row = toPriorityRow(
      makeOrder({
        deadline: '2026-11-28T12:00:00+07:00',
        total: 500000,
      }),
      NOW,
    );
    expect(row).toMatchObject({
      reason: 'Đơn giá trị cao',
      suggestion: 'Xác nhận COD',
    });
  });

  it('đơn mốc giao còn xa và tin cậy đủ thì không phải ứng viên', () => {
    expect(
      toPriorityRow(
        makeOrder({ deadline: '2026-12-05T10:00:00+07:00' }),
        NOW,
      ),
    ).toBeNull();
  });

  it('đơn chưa tách địa chỉ (tin cậy null, không lỗi) hạn xa thì KHÔNG còn là ứng viên', () => {
    expect(
      toPriorityRow(
        makeOrder({
          deadline: '2026-12-05T10:00:00+07:00',
          addressTrust: null,
        }),
        NOW,
      ),
    ).toBeNull();
  });

  it('đơn lỗi phân tách là ứng viên dù mốc giao còn xa, lý do lỗi tách lên trước', () => {
    const row = toPriorityRow(
      makeOrder({
        deadline: '2026-12-05T10:00:00+07:00',
        addressTrust: null,
        address: {
          raw: 'Phường Không Có, Hà Nội',
          splitError: {
            code: 'ward-not-in-province',
            message: "Phường 'Phường Không Có' không có trong tỉnh 'Hà Nội'.",
          },
        },
      }),
      NOW,
    );
    expect(row).toMatchObject({
      reason: 'Lỗi phân tách',
      suggestion: 'Gọi xác nhận địa chỉ',
      etaMinutes: expect.any(Number),
    });
  });

  it('đơn lỗi phân tách mà tin cậy cũng thấp thì lý do lỗi tách lên trước tin cậy thấp', () => {
    const row = toPriorityRow(
      makeOrder({
        deadline: '2026-12-05T10:00:00+07:00',
        addressTrust: 40,
        address: {
          raw: 'Phường Không Có, Hà Nội',
          splitError: {
            code: 'ward-not-found',
            message: 'Không xác định được phường/xã.',
          },
        },
      }),
      NOW,
    );
    expect(row).toMatchObject({ reason: 'Lỗi phân tách' });
  });

  it('splitError null (đã xóa lỗi) thì không tính là lỗi tách', () => {
    expect(
      toPriorityRow(
        makeOrder({
          deadline: '2026-12-05T10:00:00+07:00',
          address: { raw: 'Số 1 phố Hàng Bè, Hà Nội', splitError: null },
        }),
        NOW,
      ),
    ).toBeNull();
  });

  it('đơn đang Chờ chia là ứng viên dù mốc giao còn xa và tin cậy đủ, lý do chờ chia', () => {
    const row = toPriorityRow(
      makeOrder({
        deadline: '2026-12-05T10:00:00+07:00',
        routedToCskhAt: '2026-11-28T09:30:00.000Z',
      }),
      NOW,
    );
    expect(row).toMatchObject({
      reason: 'Chờ chia cho CSKH',
      suggestion: 'Chia cho CSKH',
    });
  });

  it('đơn Chờ chia mà đã quá hạn thì lý do SLA lên trước lý do chờ chia', () => {
    const row = toPriorityRow(
      makeOrder({
        deadline: '2026-11-28T08:00:00+07:00',
        routedToCskhAt: '2026-11-28T09:30:00.000Z',
      }),
      NOW,
    );
    expect(row).toMatchObject({ reason: 'Quá SLA giao hẹn' });
  });

  it('đơn đã Hoàn hoặc Hủy thì không phải ứng viên', () => {
    expect(
      toPriorityRow(
        makeOrder({
          deadline: '2026-11-28T08:00:00+07:00',
          state: 'Hoàn',
        }),
        NOW,
      ),
    ).toBeNull();
    expect(
      toPriorityRow(
        makeOrder({
          deadline: '2026-11-28T08:00:00+07:00',
          state: 'Hủy',
        }),
        NOW,
      ),
    ).toBeNull();
  });

  it('đơn đã kết thúc mà đang Chờ chia vẫn loại (đã kết thúc thắng)', () => {
    expect(
      toPriorityRow(
        makeOrder({
          deadline: '2026-12-05T10:00:00+07:00',
          addressTrust: null,
          routedToCskhAt: '2026-11-28T09:30:00.000Z',
          state: 'Hủy',
        }),
        NOW,
      ),
    ).toBeNull();
  });
});

describe('toDisplayRow', () => {
  it('đơn không phải ứng viên vẫn tính được hàng hiển thị (lý do -, gợi ý nhắc nhận hàng)', () => {
    const row = toDisplayRow(
      makeOrder({ deadline: '2026-12-05T10:00:00+07:00' }),
      NOW,
    );
    expect(row).toMatchObject({
      orderId: 'DH-1001',
      reason: '-',
      suggestion: 'Nhắc nhận hàng',
    });
  });

  it('đơn lỗi phân tách thì lý do lỗi tách, dù không phải ứng viên SLA', () => {
    const row = toDisplayRow(
      makeOrder({
        deadline: '2026-12-05T10:00:00+07:00',
        addressTrust: null,
        address: {
          raw: 'Phường Không Có, Hà Nội',
          splitError: {
            code: 'ward-not-in-province',
            message: "Phường 'Phường Không Có' không có trong tỉnh 'Hà Nội'.",
          },
        },
      }),
      NOW,
    );
    expect(row).toMatchObject({
      reason: 'Lỗi phân tách',
      suggestion: 'Gọi xác nhận địa chỉ',
    });
  });

  it('đơn chưa tách (tin cậy null, không lỗi) thì lý do -, không còn lý do chưa tách', () => {
    const row = toDisplayRow(
      makeOrder({ deadline: '2026-12-05T10:00:00+07:00', addressTrust: null }),
      NOW,
    );
    expect(row).toMatchObject({
      reason: '-',
      suggestion: 'Nhắc nhận hàng',
    });
  });

  it('đơn đang Chờ chia thì lý do chờ chia khi không có lý do nào mạnh hơn', () => {
    const row = toDisplayRow(
      makeOrder({
        deadline: '2026-12-05T10:00:00+07:00',
        routedToCskhAt: '2026-11-28T09:30:00.000Z',
      }),
      NOW,
    );
    expect(row).toMatchObject({
      reason: 'Chờ chia cho CSKH',
      suggestion: 'Chia cho CSKH',
    });
  });

  it('đơn đã kết thúc thì không có hàng hiển thị', () => {
    expect(
      toDisplayRow(makeOrder({ state: 'Hoàn' }), NOW),
    ).toBeNull();
  });
});

describe('sortPriorityRows', () => {
  it('quá hạn lên trước, không có mốc giao xuống cuối', () => {
    const overdue = toPriorityRow(
      makeOrder({ id: 'DH-1', deadline: '2026-11-28T08:00:00+07:00' }),
      NOW,
    ) as NonNullable<ReturnType<typeof toPriorityRow>>;
    const soon = toPriorityRow(
      makeOrder({ id: 'DH-2', deadline: '2026-11-28T12:00:00+07:00' }),
      NOW,
    ) as NonNullable<ReturnType<typeof toPriorityRow>>;
    const noDeadline = toPriorityRow(
      makeOrder({ id: 'DH-3', deadline: null, addressTrust: 20 }),
      NOW,
    ) as NonNullable<ReturnType<typeof toPriorityRow>>;
    const sorted = sortPriorityRows([noDeadline, soon, overdue]);
    expect(sorted.map((row) => row.orderId)).toEqual(['DH-1', 'DH-2', 'DH-3']);
  });
});

describe('doneOrderIds', () => {
  function makeLog(overrides: Partial<CallLogLike> = {}): CallLogLike {
    return {
      id: 'CG-0001',
      orderId: 'DH-1001',
      result: 'Thành công',
      createdAt: '2026-11-28T10:00:00.000Z',
      ...overrides,
    };
  }

  it('kết quả Thành công/Thất bại/Không nghe máy đều loại đơn khỏi hàng đợi', () => {
    const done = doneOrderIds([
      makeLog({ orderId: 'DH-1', result: 'Thành công' }),
      makeLog({ orderId: 'DH-2', result: 'Thất bại', id: 'CG-0002' }),
      makeLog({ orderId: 'DH-3', result: 'Không nghe máy', id: 'CG-0003' }),
    ]);
    expect([...done].sort()).toEqual(['DH-1', 'DH-2', 'DH-3']);
  });

  it('kết quả gần nhất là Hẹn gọi lại thì đơn ở lại hàng đợi', () => {
    const done = doneOrderIds([
      makeLog({ orderId: 'DH-1', result: 'Hẹn gọi lại' }),
    ]);
    expect(done.has('DH-1')).toBe(false);
  });

  it('đơn chưa từng gọi thì không có trong tập đã gọi xong', () => {
    const done = doneOrderIds([
      makeLog({ orderId: 'DH-1', result: 'Thành công' }),
    ]);
    expect(done.has('DH-2')).toBe(false);
    expect(doneOrderIds([])).toEqual(new Set());
  });

  it('2 cuộc gọi thì kết quả gần nhất mới quyết định: Thành công rồi Hẹn gọi lại thì ở lại', () => {
    const done = doneOrderIds([
      makeLog({ id: 'CG-0001', createdAt: '2026-11-28T10:00:00.000Z', result: 'Thành công' }),
      makeLog({ id: 'CG-0002', createdAt: '2026-11-28T11:00:00.000Z', result: 'Hẹn gọi lại' }),
    ]);
    expect(done.has('DH-1001')).toBe(false);
  });

  it('2 cuộc gọi thì kết quả gần nhất mới quyết định: Hẹn gọi lại rồi Thành công thì loại', () => {
    const done = doneOrderIds([
      makeLog({ id: 'CG-0001', createdAt: '2026-11-28T10:00:00.000Z', result: 'Hẹn gọi lại' }),
      makeLog({ id: 'CG-0002', createdAt: '2026-11-28T11:00:00.000Z', result: 'Thành công' }),
    ]);
    expect(done.has('DH-1001')).toBe(true);
  });
});
