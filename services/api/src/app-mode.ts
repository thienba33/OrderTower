// SPDX-License-Identifier: Apache-2.0
import type { NestModule, Type } from '@nestjs/common';
import { AppModule } from './app.module';
import { CoreAppModule } from './libs/core';
import { InsightAppModule } from './libs/insight';
import { OmsAppModule } from './libs/oms';

export type AppMode = 'all' | 'core' | 'oms' | 'insight';

// APP_MODE cho phép cùng một image chạy all-in-one, core, OMS hoặc insight.
export function resolveAppMode(value?: string): AppMode {
  const raw = (value ?? process.env.APP_MODE ?? '').trim().toLowerCase();
  const mode = raw === '' ? 'all' : raw;
  if (
    mode === 'all' ||
    mode === 'core' ||
    mode === 'oms' ||
    mode === 'insight'
  ) {
    return mode;
  }
  throw new Error(
    `APP_MODE không hợp lệ: "${value ?? process.env.APP_MODE}"; chỉ nhận all|core|oms|insight.`,
  );
}

export function appModuleFor(mode: AppMode): Type<NestModule> {
  if (mode === 'core') {
    return CoreAppModule;
  }
  if (mode === 'oms') {
    return OmsAppModule;
  }
  if (mode === 'insight') {
    return InsightAppModule;
  }
  return AppModule;
}
