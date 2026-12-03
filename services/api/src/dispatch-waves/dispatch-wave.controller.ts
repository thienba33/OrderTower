// SPDX-License-Identifier: Apache-2.0
import { Body, Controller, Get, Param, Post, Req } from '@nestjs/common';
import type { AuthenticatedRequest } from '../auth/auth.types';
import { BUSINESS_ROLE } from '../auth/permissions';
import { Roles } from '../auth/roles.decorator';
import { DispatchWaveService } from './dispatch-wave.service';
import type {
  CreateDispatchWaveInput,
  CreateDispatchWaveResult,
  SuggestDispatchWaveInput,
  SuggestDispatchWaveResult,
} from './dispatch-wave.service';
import type {
  DispatchWave,
  DispatchWaveDetail,
  DispatchWaveRequest,
} from './dispatch-wave.types';

const DISPATCHER_ABOVE = [
  BUSINESS_ROLE.ADMIN,
  BUSINESS_ROLE.MANAGER,
  BUSINESS_ROLE.DISPATCHER,
] as const;

@Controller('dispatch-waves')
export class DispatchWaveController {
  constructor(private readonly waves: DispatchWaveService) {}

  // Danh sách đợt, mới nhất trước: Điều phối viên, Quản lý, Quản trị viên.
  @Get()
  @Roles(...DISPATCHER_ABOVE)
  list(@Req() req: AuthenticatedRequest): Promise<DispatchWave[]> {
    return this.waves.list(req.user);
  }

  // Đợt đang giao của chính tài xế (kèm đơn + shipment theo thứ tự giao).
  @Get('my-active')
  @Roles(BUSINESS_ROLE.DRIVER)
  myActive(
    @Req() req: AuthenticatedRequest,
  ): Promise<DispatchWaveDetail | null> {
    return this.waves.myActive(req.user);
  }

  // Yêu cầu nhận đợt mới đang chờ: Điều phối viên thấy tất cả, tài xế
  // chỉ thấy yêu cầu của mình.
  @Get('requests')
  @Roles(...DISPATCHER_ABOVE, BUSINESS_ROLE.DRIVER)
  listRequests(
    @Req() req: AuthenticatedRequest,
  ): Promise<DispatchWaveRequest[]> {
    return this.waves.listWaveRequests(req.user);
  }

  // Xem 1 đợt.
  @Get(':id')
  @Roles(...DISPATCHER_ABOVE)
  get(
    @Param('id') id: string,
    @Req() req: AuthenticatedRequest,
  ): Promise<DispatchWave> {
    return this.waves.get(id, req.user);
  }

  // Gợi ý đợt: tối đa 10 đơn Chờ điều xe theo mốc giao sớm trước, kèm
  // tài xế + xe gợi ý. Không ghi bền.
  @Post('suggest')
  @Roles(...DISPATCHER_ABOVE)
  suggest(
    @Body() input: SuggestDispatchWaveInput,
    @Req() req: AuthenticatedRequest,
  ): Promise<SuggestDispatchWaveResult> {
    return this.waves.suggest(input ?? {}, req.user);
  }

  // Áp dụng đợt: tạo đợt GX-... + tạo shipment từng đơn + điều xe cả đợt
  // 1 lần. Đơn lỗi thì vào failed, các đơn còn lại vẫn áp dụng.
  @Post()
  @Roles(...DISPATCHER_ABOVE)
  create(
    @Body() input: CreateDispatchWaveInput,
    @Req() req: AuthenticatedRequest,
  ): Promise<CreateDispatchWaveResult> {
    return this.waves.create(input, req.user);
  }

  // Tài xế giao xong đợt thì gửi yêu cầu nhận đợt mới.
  @Post('requests')
  @Roles(BUSINESS_ROLE.DRIVER)
  requestWave(
    @Req() req: AuthenticatedRequest,
  ): Promise<DispatchWaveRequest> {
    return this.waves.requestWave(req.user);
  }
}
