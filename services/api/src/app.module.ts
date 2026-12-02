// SPDX-License-Identifier: Apache-2.0
import { MiddlewareConsumer, Module, NestModule } from '@nestjs/common';
import { APP_GUARD, APP_INTERCEPTOR } from '@nestjs/core';
import { AppController } from './app.controller';
import { AuthGuard } from './auth/auth.guard';
import { RolesGuard } from './auth/roles.guard';
import { CoreModule } from './libs/core';
import { InsightModule } from './libs/insight';
import { OmsModule } from './libs/oms';
import { OpenApiController } from './openapi/openapi.controller';
import { RequestLoggingMiddleware } from './observability/request-logging.middleware';
import { TenantContextInterceptor } from './tenant/tenant.interceptor';

// All-in-one cho test và chạy dev nhanh. Production tách:
// - services/api/src/main.core.ts → CoreAppModule (Tier 1)
// - services/api/src/main.oms.ts  → OmsAppModule  (Tier 3)
@Module({
  imports: [CoreModule, InsightModule, OmsModule],
  controllers: [AppController, OpenApiController],
  providers: [
    { provide: APP_GUARD, useClass: AuthGuard },
    { provide: APP_GUARD, useClass: RolesGuard },
    { provide: APP_INTERCEPTOR, useClass: TenantContextInterceptor },
  ],
})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer): void {
    consumer.apply(RequestLoggingMiddleware).forRoutes('*');
  }
}
