// SPDX-License-Identifier: Apache-2.0
import { Body, Controller, Get, Param, Patch, Post, Req } from '@nestjs/common';
import type { AuthenticatedRequest } from '../auth/auth.types';
import { INTERNAL_ROLES, FORM_WRITE_ROLES } from '../auth/permissions';
import { Roles } from '../auth/roles.decorator';
import { FormService } from './form.service';
import type { CreateFormInput } from './form.types';

@Controller('forms')
export class FormController {
  constructor(private readonly forms: FormService) {}

  @Get()
  @Roles(...INTERNAL_ROLES)
  list() {
    return this.forms.list();
  }

  @Get(':id')
  @Roles(...INTERNAL_ROLES)
  get(@Param('id') id: string) {
    return this.forms.get(id);
  }

  @Post()
  @Roles(...FORM_WRITE_ROLES)
  create(
    @Body() body: CreateFormInput,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.forms.create(body, req.user);
  }

  @Patch(':id')
  @Roles(...FORM_WRITE_ROLES)
  update(
    @Param('id') id: string,
    @Body() body: CreateFormInput,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.forms.update(id, body, req.user);
  }

  @Post(':id/publish')
  @Roles(...FORM_WRITE_ROLES)
  publish(@Param('id') id: string, @Req() req: AuthenticatedRequest) {
    return this.forms.publish(id, req.user);
  }

  @Post(':id/submissions')
  @Roles(...INTERNAL_ROLES)
  submit(
    @Param('id') id: string,
    @Body() body: { data?: Record<string, unknown> },
    @Req() req: AuthenticatedRequest,
  ) {
    return this.forms.submit(id, body?.data ?? {}, req.user);
  }

  @Get(':id/submissions')
  @Roles(...FORM_WRITE_ROLES)
  submissions(@Param('id') id: string) {
    return this.forms.listSubmissions(id);
  }
}
