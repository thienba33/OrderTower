// SPDX-License-Identifier: Apache-2.0
import { MiddlewareConsumer, Module, NestModule } from '@nestjs/common';
import { APP_GUARD, APP_INTERCEPTOR } from '@nestjs/core';
import { AppController } from '../app.controller';
import { AuthGuard } from '../auth/auth.guard';
import { RolesGuard } from '../auth/roles.guard';
import { OmsOpenApiController } from '../openapi/oms.controller';
import { OpenApiController } from '../openapi/openapi.controller';
import { RequestLoggingMiddleware } from '../observability/request-logging.middleware';
import { TenantContextInterceptor } from '../tenant/tenant.interceptor';
import { CoreModule } from '../core/core.module';
import { OmsModule } from './oms.module';

// Tier 3 — OMS deployable. Import CoreModule vì giai đoạn chuyển tiếp dùng
// shared kernel cho transaction; core-api vẫn là nơi phục vụ contract lõi.
// OMS chỉ expose nghiệp vụ OMS qua APISIX route /api/oms/*.
@Module({
  imports: [CoreModule, OmsModule],
  controllers: [AppController, OpenApiController, OmsOpenApiController],
  providers: [
    { provide: APP_GUARD, useClass: AuthGuard },
    { provide: APP_GUARD, useClass: RolesGuard },
    { provide: APP_INTERCEPTOR, useClass: TenantContextInterceptor },
  ],
})
export class OmsAppModule implements NestModule {
  configure(consumer: MiddlewareConsumer): void {
    consumer.apply(RequestLoggingMiddleware).forRoutes('*');
  }
}
