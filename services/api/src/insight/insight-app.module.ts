// SPDX-License-Identifier: Apache-2.0
import { MiddlewareConsumer, Module, NestModule } from '@nestjs/common';
import { APP_GUARD, APP_INTERCEPTOR } from '@nestjs/core';
import { AppController } from '../app.controller';
import { AuthGuard } from '../auth/auth.guard';
import { AuthModule } from '../auth/auth.module';
import { RolesGuard } from '../auth/roles.guard';
import { ObservabilityModule } from '../observability/observability.module';
import { RequestLoggingMiddleware } from '../observability/request-logging.middleware';
import { TenantContextInterceptor } from '../tenant/tenant.interceptor';
import { TenantModule } from '../tenant/tenant.module';
import { InsightModule } from './insight.module';

// Tier 2 capability API: BI/catalog/archive/assistant/telemetry. OMS và
// workspace gọi qua APISIX/WAF; không expose nghiệp vụ OMS qua route public.
@Module({
  imports: [AuthModule, ObservabilityModule, TenantModule, InsightModule],
  controllers: [AppController],
  providers: [
    { provide: APP_GUARD, useClass: AuthGuard },
    { provide: APP_GUARD, useClass: RolesGuard },
    { provide: APP_INTERCEPTOR, useClass: TenantContextInterceptor },
  ],
})
export class InsightAppModule implements NestModule {
  configure(consumer: MiddlewareConsumer): void {
    consumer.apply(RequestLoggingMiddleware).forRoutes('*');
  }
}
