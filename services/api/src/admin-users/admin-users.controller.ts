// SPDX-License-Identifier: Apache-2.0
import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Post,
  Query,
} from '@nestjs/common';
import { BUSINESS_ROLE } from '../auth/permissions';
import { Roles } from '../auth/roles.decorator';
import { KeycloakAdminService } from './keycloak-admin.service';
import type {
  AssignRoleInput,
  KeycloakUserRoles,
  KeycloakUserSummary,
} from './admin-users.types';

@Controller('admin/users')
@Roles(BUSINESS_ROLE.ADMIN)
export class AdminUsersController {
  constructor(private readonly keycloak: KeycloakAdminService) {}

  @Get()
  list(
    @Query('search') search?: string,
    @Query('first') first?: string,
    @Query('max') max?: string,
  ): Promise<KeycloakUserSummary[]> {
    return this.keycloak.listUsers(
      search,
      first === undefined ? 0 : Number(first),
      max === undefined ? 50 : Number(max),
    );
  }

  @Get(':id/roles')
  roles(@Param('id') id: string): Promise<KeycloakUserRoles> {
    return this.keycloak.getRoles(id);
  }

  @Post(':id/roles')
  assign(
    @Param('id') id: string,
    @Body() body: AssignRoleInput,
  ): Promise<KeycloakUserRoles> {
    return this.keycloak.assignClientRole(id, body);
  }

  @Delete(':id/roles/:role')
  remove(
    @Param('id') id: string,
    @Param('role') role: string,
    @Query('clientId') clientId?: string,
  ): Promise<KeycloakUserRoles> {
    return this.keycloak.removeClientRole(id, {
      role,
      ...(clientId ? { clientId } : {}),
    });
  }
}
