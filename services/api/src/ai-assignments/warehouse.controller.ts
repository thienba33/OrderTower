// SPDX-License-Identifier: Apache-2.0
import { Body, Controller, Get, Param, Post, Req } from '@nestjs/common';
import type { AuthenticatedRequest } from '../auth/auth.types';
import { BUSINESS_ROLE } from '../auth/permissions';
import { Roles } from '../auth/roles.decorator';
import type { AiAssignmentProposal, WaveRequest } from './assignment.types';
import {
  WarehouseAssignmentService,
  type DecideProposalInput,
  type DecideProposalResult,
  type ProposeWarehouseInput,
  type ReassignWarehouseInput,
} from './warehouse.service';

@Controller('ai-assignments/warehouse')
export class WarehouseAssignmentController {
  constructor(
    private readonly warehouse: WarehouseAssignmentService,
  ) {}

  // Yêu cầu nhận đợt mới: nhân viên kho đóng xong đợt thì gửi để Điều
  // phối viên biết mà chia đợt tiếp. Chỉ vai Nhân viên kho.
  @Post('wave-requests')
  @Roles(BUSINESS_ROLE.WAREHOUSE)
  requestWave(@Req() req: AuthenticatedRequest): Promise<WaveRequest> {
    return this.warehouse.requestWave(req.user);
  }

  // Yêu cầu nhận đợt mới đang chờ: Điều phối viên thấy tất cả, nhân viên
  // kho chỉ thấy yêu cầu của mình.
  @Get('wave-requests')
  @Roles(BUSINESS_ROLE.DISPATCHER, BUSINESS_ROLE.WAREHOUSE)
  listWaveRequests(
    @Req() req: AuthenticatedRequest,
  ): Promise<WaveRequest[]> {
    return this.warehouse.listWaveRequests(req.user);
  }

  // Đề xuất chia đơn kho theo đợt: chỉ vai Điều phối viên. Bỏ trống
  // orderIds = toàn bộ đơn ở Chờ kho hoặc Đang đóng gói mà chưa có phân
  // đơn kho đang hoạt động.
  @Post('propose')
  @Roles(BUSINESS_ROLE.DISPATCHER)
  propose(
    @Body() input: ProposeWarehouseInput,
    @Req() req: AuthenticatedRequest,
  ): Promise<AiAssignmentProposal> {
    return this.warehouse.propose(input ?? {}, req.user);
  }

  // Chia lại khi nhân viên nghỉ đột xuất: chỉ vai Điều phối viên.
  @Post('reassign')
  @Roles(BUSINESS_ROLE.DISPATCHER)
  reassign(
    @Body() input: ReassignWarehouseInput,
    @Req() req: AuthenticatedRequest,
  ): Promise<AiAssignmentProposal> {
    return this.warehouse.reassign(input, req.user);
  }

  // Danh sách đề xuất gần đây nhất trước. Chỉ vai xem được màn Phân phối
  // (Điều phối viên, Quản trị viên) và Quản lý (xem đề xuất vượt tải).
  @Get('proposals')
  @Roles(
    BUSINESS_ROLE.ADMIN,
    BUSINESS_ROLE.MANAGER,
    BUSINESS_ROLE.DISPATCHER,
  )
  list(): Promise<AiAssignmentProposal[]> {
    return this.warehouse.list();
  }

  // Xem lại 1 đề xuất (mở lại modal hoặc Quản lý xem đề xuất vượt tải).
  @Get(':id')
  @Roles(
    BUSINESS_ROLE.ADMIN,
    BUSINESS_ROLE.MANAGER,
    BUSINESS_ROLE.DISPATCHER,
  )
  get(@Param('id') id: string): Promise<AiAssignmentProposal> {
    return this.warehouse.get(id);
  }

  // Duyệt đề xuất: chỉ vai Điều phối viên. Duyệt cả đợt 1 lần; từ chối bắt
  // buộc có lý do; đề xuất đã quyết định thì không quyết định lại được.
  @Post(':id/decision')
  @Roles(BUSINESS_ROLE.DISPATCHER)
  decide(
    @Param('id') id: string,
    @Body() input: DecideProposalInput,
    @Req() req: AuthenticatedRequest,
  ): Promise<DecideProposalResult> {
    return this.warehouse.decide(id, input, req.user);
  }
}
