// SPDX-License-Identifier: Apache-2.0
import { Controller, Get, Query } from '@nestjs/common';
import { CALL_LOG_READ_ROLES } from '../auth/permissions';
import { Roles } from '../auth/roles.decorator';
import { CallStatsService } from './call-stats.service';
import type { CallStats } from './call-stats';

// Thống kê cuộc gọi theo ngày và theo nhân viên. Cùng vai được đọc nhật
// ký cuộc gọi (Quản trị viên, Quản lý, Điều phối viên, CSKH), vì số liệu
// tính từ chính nhật ký đó; màn hình chỉ hiện khối này ở tab "Tất cả
// cuộc gọi" cho vai giám sát.
@Controller('call-stats')
@Roles(...CALL_LOG_READ_ROLES)
export class CallStatsController {
  constructor(private readonly stats: CallStatsService) {}

  // GET /call-stats?date=YYYY-MM-DD, vắng date thì lấy hôm nay theo giờ
  // Việt Nam.
  @Get()
  getStats(@Query('date') date?: string): Promise<CallStats> {
    return this.stats.getStats(date);
  }
}
