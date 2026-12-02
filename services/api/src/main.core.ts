// SPDX-License-Identifier: Apache-2.0
import { NestFactory } from '@nestjs/core';
import { Logger } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { CoreAppModule } from './core/core-app.module';

// Tier 1 - core platform headless. Không nạp OMS module/seed.
async function bootstrap(): Promise<void> {
  const app = await NestFactory.create<NestExpressApplication>(CoreAppModule);
  // Nhận file nội bộ dạng base64 từ OMS (tối đa 10MB file → ~14MB JSON).
  app.useBodyParser('json', { limit: '20mb' });
  app.setGlobalPrefix('api');
  const port = Number(process.env.PORT ?? 3001);
  await app.listen(port);
  new Logger('Bootstrap').log(`Core API đang chạy trên cổng ${port}.`);
}

void bootstrap();
