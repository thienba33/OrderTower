// SPDX-License-Identifier: Apache-2.0

import type { CallLog } from '../assignments/assignment.types';

// Thống kê cuộc gọi theo ngày và theo nhân viên, tính từ nhật ký cuộc
// gọi thật (call log). Không hardcode số liệu mẫu: mọi con số đều đếm
// từ log của đúng ngày được hỏi (ngày Việt Nam, Asia/Ho_Chi_Minh).
// Nhật ký chỉ ghi được bởi vai CSKH (CallLogsService kiểm tra vai lúc
// tạo), nên mọi log đều là cuộc gọi của nhân viên CSKH, không cần lọc
// thêm theo vai.

// Số liệu của 1 nhóm cuộc gọi (cả ngày hoặc 1 nhân viên): đếm theo đúng
// 4 kết quả, thời lượng trung bình làm tròn giây, 0 cuộc thì 0.
// avgWaitSeconds luôn null ở phiên bản này, xem WAIT_NOTE bên dưới.
export interface CallStatsBucket {
  total: number;
  success: number;
  failed: number;
  noAnswer: number;
  callback: number;
  avgDurationSeconds: number;
  avgWaitSeconds: number | null;
}

// 1 dòng thống kê theo nhân viên: nhóm theo người gọi (caller).
export interface CallStatsAgentRow extends CallStatsBucket {
  caller: string;
}

// Kết quả thống kê 1 ngày: số liệu cả ngày + từng nhân viên.
export interface CallStats {
  // Ngày thống kê dạng YYYY-MM-DD theo giờ Việt Nam.
  date: string;
  day: CallStatsBucket;
  // Xếp theo tổng số cuộc giảm dần, hòa thì theo tên tài khoản tăng dần.
  byAgent: CallStatsAgentRow[];
  // Giải thích vì sao thời gian chờ chưa tính được, hiện nguyên văn
  // trên màn hình thay vì bịa số.
  waitNote: string;
}

// Thời gian chờ (từ lúc đơn vào hàng đợi tới lúc được gọi) CHƯA tính
// được từ dữ liệu hiện có: nhật ký chỉ ghi thời điểm ghi xong
// (createdAt), phân đơn chỉ đổi trạng thái khi bắt đầu gọi mà không ghi
// lại thời điểm bắt đầu (updatedAt bị ghi đè lúc hoàn thành), đơn ưu
// tiên theo SLA cũng không có mốc vào hàng đợi. Muốn tính chỉ số này thì
// cần ghi thêm thời điểm bắt đầu gọi (lúc bấm "Bắt đầu gọi").
export const WAIT_NOTE =
  'Chưa tính được thời gian chờ: hệ thống chưa ghi thời điểm bắt đầu gọi (phân đơn chỉ đổi trạng thái, nhật ký chỉ ghi thời điểm ghi xong), nên chưa có mốc để tính từ lúc đơn vào hàng đợi tới lúc được gọi. Muốn tính chỉ số này cần ghi thêm thời điểm bắt đầu gọi.';

// Ngày YYYY-MM-DD theo giờ Việt Nam của 1 thời điểm ISO, sai thì null.
export function vnDateKey(iso: string): string | null {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return null;
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Ho_Chi_Minh',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(date);
}

// Ngày hôm nay YYYY-MM-DD theo giờ Việt Nam.
export function todayVnDate(now: Date = new Date()): string {
  const key = vnDateKey(now.toISOString());
  if (key === null) throw new Error('Không tính được ngày hôm nay.');
  return key;
}

// Chuỗi ngày YYYY-MM-DD có thật không (đúng dạng và đúng ngày, ví dụ
// 2026-02-30 là sai vì tháng 2 không có ngày 30).
export function isValidDateString(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00+07:00`);
  return !Number.isNaN(parsed.getTime()) && vnDateKey(parsed.toISOString()) === value;
}

function emptyBucket(): CallStatsBucket {
  return {
    total: 0,
    success: 0,
    failed: 0,
    noAnswer: 0,
    callback: 0,
    avgDurationSeconds: 0,
    avgWaitSeconds: null,
  };
}

function addToBucket(
  bucket: CallStatsBucket,
  seconds: { sum: number },
  log: CallLog,
): void {
  bucket.total += 1;
  if (log.result === 'Thành công') bucket.success += 1;
  else if (log.result === 'Thất bại') bucket.failed += 1;
  else if (log.result === 'Không nghe máy') bucket.noAnswer += 1;
  else if (log.result === 'Hẹn gọi lại') bucket.callback += 1;
  seconds.sum += log.durationSeconds;
}

// Tính thống kê của 1 ngày từ toàn bộ nhật ký: chỉ lấy log có ngày tạo
// (giờ Việt Nam) đúng ngày được hỏi, log sai thời gian thì bỏ qua.
// Ngày không có cuộc gọi nào thì trả toàn số 0, không lỗi.
export function computeCallStats(logs: CallLog[], date: string): CallStats {
  const day = emptyBucket();
  const daySeconds = { sum: 0 };
  const byCaller = new Map<string, { bucket: CallStatsBucket; seconds: { sum: number } }>();
  for (const log of logs) {
    if (vnDateKey(log.createdAt) !== date) continue;
    addToBucket(day, daySeconds, log);
    let row = byCaller.get(log.caller);
    if (row === undefined) {
      row = { bucket: emptyBucket(), seconds: { sum: 0 } };
      byCaller.set(log.caller, row);
    }
    addToBucket(row.bucket, row.seconds, log);
  }
  const finish = (bucket: CallStatsBucket, seconds: { sum: number }): void => {
    bucket.avgDurationSeconds =
      bucket.total === 0 ? 0 : Math.round(seconds.sum / bucket.total);
  };
  finish(day, daySeconds);
  const byAgent: CallStatsAgentRow[] = Array.from(byCaller.entries())
    .map(([caller, row]) => {
      finish(row.bucket, row.seconds);
      return { caller, ...row.bucket };
    })
    .sort((a, b) => b.total - a.total || a.caller.localeCompare(b.caller));
  return { date, day, byAgent, waitNote: WAIT_NOTE };
}
