// SPDX-License-Identifier: Apache-2.0
import { MiddlewareConsumer, Module, NestModule } from '@nestjs/common';
import { APP_GUARD, APP_INTERCEPTOR } from '@nestjs/core';
import { AppController } from '../app.controller';
import { AuthGuard } from '../auth/auth.guard';
import { RolesGuard } from '../auth/roles.guard';
import { CoreOpenApiController } from '../openapi/core-platform.controller';
import { RequestLoggingMiddleware } from '../observability/request-logging.middleware';
import { TenantContextInterceptor } from '../tenant/tenant.interceptor';
import { CoreModule } from './core.module';

// Tier 1 — chỉ nạp module lõi. Không import bất kỳ module nào của OMS,
// không chạy seed nghiệp vụ. Có thể deploy riêng và phục vụ nhiều ứng dụng.
@Module({
  imports: [CoreModule],
  controllers: [AppController, CoreOpenApiController],
  providers: [
    { provide: APP_GUARD, useClass: AuthGuard },
    { provide: APP_GUARD, useClass: RolesGuard },
    { provide: APP_INTERCEPTOR, useClass: TenantContextInterceptor },
  ],
})
export class CoreAppModule implements NestModule {
  configure(consumer: MiddlewareConsumer): void {
    consumer.apply(RequestLoggingMiddleware).forRoutes('*');
  }
}
