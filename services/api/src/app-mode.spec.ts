// SPDX-License-Identifier: Apache-2.0
import { AppModule } from './app.module';
import { appModuleFor, resolveAppMode } from './app-mode';
import { CoreAppModule } from './libs/core';
import { InsightAppModule } from './libs/insight';
import { OmsAppModule } from './libs/oms';

describe('APP_MODE', () => {
  const previous = process.env.APP_MODE;

  afterEach(() => {
    if (previous === undefined) {
      delete process.env.APP_MODE;
    } else {
      process.env.APP_MODE = previous;
    }
  });

  it('mặc định all, chuẩn hóa hoa/thường và khoảng trắng', () => {
    delete process.env.APP_MODE;
    expect(resolveAppMode()).toBe('all');
    expect(resolveAppMode('')).toBe('all');
    expect(resolveAppMode(' core ')).toBe('core');
    expect(resolveAppMode('OMS')).toBe('oms');
    expect(resolveAppMode('insight')).toBe('insight');
  });

  it('từ chối giá trị không hợp lệ', () => {
    expect(() => resolveAppMode('worker')).toThrow('APP_MODE không hợp lệ');
  });

  it('chọn đúng module cho từng mode', () => {
    expect(appModuleFor('all')).toBe(AppModule);
    expect(appModuleFor('core')).toBe(CoreAppModule);
    expect(appModuleFor('oms')).toBe(OmsAppModule);
    expect(appModuleFor('insight')).toBe(InsightAppModule);
  });
});
