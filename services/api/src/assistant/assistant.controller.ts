// SPDX-License-Identifier: Apache-2.0
import { Body, Controller, Get, Param, Post, Req } from '@nestjs/common';
import type { AuthenticatedRequest } from '../auth/auth.types';
import {
  ASSISTANT_ROLES,
  INVENTORY_WRITE_ROLES,
  ORDER_CANCEL_ROLES,
} from '../auth/permissions';
import { Roles } from '../auth/roles.decorator';
import { AssistantService } from './assistant.service';
import type {
  AssistantAnswer,
  AssistantConversationView,
  AssistantDraftConfirmInput,
  AssistantQuestionInput,
  AssistantWriteDraft,
} from './assistant.types';

@Controller('assistant')
@Roles(...ASSISTANT_ROLES)
export class AssistantController {
  constructor(private readonly assistant: AssistantService) {}

  @Post('query')
  query(
    @Req() req: AuthenticatedRequest,
    @Body() body: AssistantQuestionInput,
  ): Promise<AssistantAnswer> {
    return this.assistant.query(req.user, body);
  }

  @Get('conversations/:id')
  getConversation(
    @Req() req: AuthenticatedRequest,
    @Param('id') id: string,
  ): Promise<AssistantConversationView> {
    return this.assistant.getConversation(req.user, id);
  }

  @Post('drafts/:id/confirm')
  @Roles(...INVENTORY_WRITE_ROLES, ...ORDER_CANCEL_ROLES)
  confirmDraft(
    @Req() req: AuthenticatedRequest,
    @Param('id') id: string,
    @Body() body: AssistantDraftConfirmInput,
  ): Promise<AssistantWriteDraft> {
    return this.assistant.confirmDraft(req.user, id, body?.version);
  }

  @Post('drafts/:id/cancel')
  cancelDraft(
    @Req() req: AuthenticatedRequest,
    @Param('id') id: string,
    @Body() body: AssistantDraftConfirmInput,
  ): Promise<AssistantWriteDraft> {
    return this.assistant.cancelDraft(req.user, id, body?.version);
  }
}
