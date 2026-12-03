// SPDX-License-Identifier: Apache-2.0
import { Module } from '@nestjs/common';
import { AdminUsersController } from './admin-users.controller';
import { KeycloakAdminService } from './keycloak-admin.service';

@Module({
  controllers: [AdminUsersController],
  providers: [KeycloakAdminService],
  exports: [KeycloakAdminService],
})
export class AdminUsersModule {}
