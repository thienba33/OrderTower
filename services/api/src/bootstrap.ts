// SPDX-License-Identifier: Apache-2.0
import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { appModuleFor, resolveAppMode, type AppMode } from './app-mode';
import { buildHttpsOptions } from './common/tls';

export async function bootstrapApi(mode?: AppMode): Promise<void> {
  const resolved = mode ?? resolveAppMode();
  const httpsOptions = buildHttpsOptions();
  const app = httpsOptions
    ? await NestFactory.create<NestExpressApplication>(appModuleFor(resolved), {
        httpsOptions,
      })
    : await NestFactory.create<NestExpressApplication>(
        appModuleFor(resolved),
      );
  // Nhận file nội bộ dạng base64 từ OMS (tối đa 10MB file → ~14MB JSON).
  app.useBodyParser('json', { limit: '20mb' });
  app.setGlobalPrefix('api');
  const defaultPort = resolved === 'oms' ? 3002 : resolved === 'insight' ? 3008 : 3001;
  const port = Number(process.env.PORT ?? defaultPort);
  await app.listen(port);
  new Logger('Bootstrap').log(
    `API đang chạy trên cổng ${port} (mode=${resolved}, ${
      httpsOptions ? 'HTTPS' : 'HTTP'
    }).`,
  );
}
