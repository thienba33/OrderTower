// SPDX-License-Identifier: Apache-2.0
import { BadRequestException, Injectable } from '@nestjs/common';
import { CallLogsService } from '../assignments/assignment.service';
import {
  computeCallStats,
  isValidDateString,
  todayVnDate,
  type CallStats,
} from './call-stats';

// Thống kê cuộc gọi theo ngày và theo nhân viên: đọc nhật ký cuộc gọi
// thật rồi tính ở phía server, web chỉ hiển thị. Không tham số ngày thì
// lấy hôm nay theo giờ Việt Nam; ngày sai dạng hoặc không có thật thì
// báo 400, không tự đoán ngày khác.
@Injectable()
export class CallStatsService {
  constructor(private readonly callLogs: CallLogsService) {}

  async getStats(dateParam?: string): Promise<CallStats> {
    const date = dateParam === undefined ? todayVnDate() : dateParam;
    if (!isValidDateString(date)) {
      throw new BadRequestException(
        `Ngày thống kê "${date}" không đúng dạng YYYY-MM-DD hoặc không phải ngày có thật.`,
      );
    }
    const logs = await this.callLogs.list();
    return computeCallStats(logs, date);
  }
}
