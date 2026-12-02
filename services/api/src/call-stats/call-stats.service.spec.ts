// SPDX-License-Identifier: Apache-2.0
import type { CallLogsService } from '../assignments/assignment.service';
import type { CallLog } from '../assignments/assignment.types';
import {
  computeCallStats,
  isValidDateString,
  todayVnDate,
  vnDateKey,
} from './call-stats';
import { CallStatsService } from './call-stats.service';

function makeLog(overrides: Partial<CallLog> & { id: string }): CallLog {
  return {
    assignmentId: 'PC-1001',
    orderId: 'DH-1001',
    caller: 'lan',
    result: 'Thành công',
    durationSeconds: 60,
    note: null,
    orderAction: 'none',
    orderActionDetail: null,
    cancelApprovalId: null,
    createdAt: '2026-12-02T10:00:00+07:00',
    ...overrides,
  };
}

function buildService(logs: CallLog[]): CallStatsService {
  const fake = { list: async () => [...logs] };
  return new CallStatsService(fake as unknown as CallLogsService);
}

describe('call-stats (ngày Việt Nam, đếm theo kết quả, nhóm theo nhân viên)', () => {
  it('đếm đúng theo kết quả và thời lượng trung bình đúng', async () => {
    const service = buildService([
      makeLog({ id: 'CG-1001', result: 'Thành công', durationSeconds: 60 }),
      makeLog({ id: 'CG-1002', result: 'Thành công', durationSeconds: 120 }),
      makeLog({ id: 'CG-1003', result: 'Thất bại', durationSeconds: 30 }),
      makeLog({ id: 'CG-1004', result: 'Không nghe máy', durationSeconds: 0 }),
      makeLog({ id: 'CG-1005', result: 'Hẹn gọi lại', durationSeconds: 90 }),
    ]);
    const stats = await service.getStats('2026-12-02');
    expect(stats.date).toBe('2026-12-02');
    expect(stats.day).toEqual({
      total: 5,
      success: 2,
      failed: 1,
      noAnswer: 1,
      callback: 1,
      // (60 + 120 + 30 + 0 + 90) / 5 = 60.
      avgDurationSeconds: 60,
      avgWaitSeconds: null,
    });
  });

  it('thời lượng trung bình làm tròn giây', () => {
    const stats = computeCallStats(
      [
        makeLog({ id: 'CG-1001', durationSeconds: 100 }),
        makeLog({ id: 'CG-1002', durationSeconds: 101 }),
      ],
      '2026-12-02',
    );
    // 201 / 2 = 100.5, làm tròn lên 101.
    expect(stats.day.avgDurationSeconds).toBe(101);
  });

  it('nhóm theo nhân viên đúng, xếp theo tổng số cuộc giảm dần', async () => {
    const service = buildService([
      makeLog({ id: 'CG-1001', caller: 'lan', result: 'Thành công', durationSeconds: 60 }),
      makeLog({ id: 'CG-1002', caller: 'lan', result: 'Thất bại', durationSeconds: 120 }),
      makeLog({ id: 'CG-1003', caller: 'hoa', result: 'Thành công', durationSeconds: 30 }),
      makeLog({ id: 'CG-1004', caller: 'hoa', result: 'Thành công', durationSeconds: 30 }),
      makeLog({ id: 'CG-1005', caller: 'hoa', result: 'Không nghe máy', durationSeconds: 0 }),
    ]);
    const stats = await service.getStats('2026-12-02');
    expect(stats.byAgent).toEqual([
      {
        caller: 'hoa',
        total: 3,
        success: 2,
        failed: 0,
        noAnswer: 1,
        callback: 0,
        avgDurationSeconds: 20,
        avgWaitSeconds: null,
      },
      {
        caller: 'lan',
        total: 2,
        success: 1,
        failed: 1,
        noAnswer: 0,
        callback: 0,
        avgDurationSeconds: 90,
        avgWaitSeconds: null,
      },
    ]);
  });

  it('chỉ tính log đúng ngày Việt Nam, log ngày khác và log sai thời gian thì bỏ', async () => {
    const service = buildService([
      // 00:30 giờ Việt Nam ngày 02/12, nhưng vẫn là 01/12 theo UTC:
      // tính theo ngày Việt Nam thì vẫn là ngày 02/12.
      makeLog({ id: 'CG-1001', createdAt: '2026-12-02T00:30:00+07:00' }),
      makeLog({ id: 'CG-1002', createdAt: '2026-12-01T23:30:00+07:00' }),
      makeLog({ id: 'CG-1003', createdAt: '2026-12-03T00:30:00+07:00' }),
      makeLog({ id: 'CG-1004', createdAt: 'khong-phai-ngay' }),
    ]);
    const stats = await service.getStats('2026-12-02');
    expect(stats.day.total).toBe(1);
    expect(stats.byAgent).toHaveLength(1);
  });

  it('ngày không có cuộc gọi thì trả toàn số 0 chứ không lỗi', async () => {
    const service = buildService([
      makeLog({ id: 'CG-1001', createdAt: '2026-12-01T10:00:00+07:00' }),
    ]);
    const stats = await service.getStats('2026-12-02');
    expect(stats).toEqual({
      date: '2026-12-02',
      day: {
        total: 0,
        success: 0,
        failed: 0,
        noAnswer: 0,
        callback: 0,
        avgDurationSeconds: 0,
        avgWaitSeconds: null,
      },
      byAgent: [],
      waitNote: expect.any(String),
    });
  });

  it('thời gian chờ chưa tính được: avgWaitSeconds null kèm ghi chú', async () => {
    const service = buildService([makeLog({ id: 'CG-1001' })]);
    const stats = await service.getStats('2026-12-02');
    expect(stats.day.avgWaitSeconds).toBeNull();
    expect(stats.waitNote).toContain('Chưa tính được thời gian chờ');
  });

  it('không truyền ngày thì lấy hôm nay theo giờ Việt Nam', async () => {
    const service = buildService([]);
    const stats = await service.getStats();
    expect(stats.date).toBe(todayVnDate());
  });

  it('ngày sai dạng hoặc không có thật thì báo 400', async () => {
    const service = buildService([]);
    await expect(service.getStats('02/12/2026')).rejects.toThrow(
      'không đúng dạng YYYY-MM-DD',
    );
    await expect(service.getStats('2026-02-30')).rejects.toThrow(
      'không đúng dạng YYYY-MM-DD',
    );
  });

  it('isValidDateString: đúng dạng và đúng ngày mới nhận', () => {
    expect(isValidDateString('2026-12-02')).toBe(true);
    expect(isValidDateString('2026-02-30')).toBe(false);
    expect(isValidDateString('02/12/2026')).toBe(false);
    expect(isValidDateString('2026-13-01')).toBe(false);
  });

  it('vnDateKey dùng giờ Việt Nam, không dùng UTC', () => {
    expect(vnDateKey('2026-12-02T00:30:00+07:00')).toBe('2026-12-02');
    expect(vnDateKey('2026-12-01T23:30:00+07:00')).toBe('2026-12-01');
    expect(vnDateKey('khong-phai-ngay')).toBeNull();
  });
});
