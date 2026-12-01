// SPDX-License-Identifier: Apache-2.0
import { NestFactory } from '@nestjs/core';
import { Logger } from '@nestjs/common';
import { OmsAppModule } from './oms/oms-app.module';

// Tier 3 — OMS. Có thể chạy độc lập với core-api; giai đoạn chuyển tiếp
// dùng shared kernel cho transaction, Phase 2 tách HTTP client/outbox.
async function bootstrap(): Promise<void> {
  const app = await NestFactory.create(OmsAppModule);
  app.setGlobalPrefix('api');
  const port = Number(process.env.PORT ?? 3002);
  await app.listen(port);
  new Logger('Bootstrap').log(`OMS API đang chạy trên cổng ${port}.`);
}

void bootstrap();
