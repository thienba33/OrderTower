// SPDX-License-Identifier: Apache-2.0
import { Module } from '@nestjs/common';
import { AssignmentModule } from '../assignments/assignment.module';
import { CallStatsController } from './call-stats.controller';
import { CallStatsService } from './call-stats.service';

@Module({
  // CallLogsService lấy từ AssignmentModule, nơi xuất service này.
  imports: [AssignmentModule],
  controllers: [CallStatsController],
  providers: [CallStatsService],
  exports: [CallStatsService],
})
export class CallStatsModule {}
