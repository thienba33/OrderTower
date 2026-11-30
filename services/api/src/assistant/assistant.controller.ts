// SPDX-License-Identifier: Apache-2.0
import { Body, Controller, Post, Req } from '@nestjs/common';
import type { AuthenticatedRequest } from '../auth/auth.types';
import { ASSISTANT_ROLES } from '../auth/permissions';
import { Roles } from '../auth/roles.decorator';
import { AssistantService } from './assistant.service';
import type { AssistantAnswer, AssistantQuestionInput } from './assistant.types';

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
}
