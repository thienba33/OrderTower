// SPDX-License-Identifier: Apache-2.0
import {
  ExecutionContext,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { InternalTokenGuard } from './internal-token.guard';

function contextFor(token?: string | string[]): ExecutionContext {
  return {
    switchToHttp: () => ({
      getRequest: () => ({
        headers: token === undefined ? {} : { 'x-internal-token': token },
      }),
    }),
  } as unknown as ExecutionContext;
}

describe('InternalTokenGuard', () => {
  const guard = new InternalTokenGuard();
  const previous = process.env.INTERNAL_API_TOKEN;

  afterEach(() => {
    if (previous === undefined) {
      delete process.env.INTERNAL_API_TOKEN;
    } else {
      process.env.INTERNAL_API_TOKEN = previous;
    }
  });

  it('trả 503 khi chưa cấu hình INTERNAL_API_TOKEN', () => {
    delete process.env.INTERNAL_API_TOKEN;
    expect(() => guard.canActivate(contextFor('any'))).toThrow(
      ServiceUnavailableException,
    );
  });

  it('từ chối token thiếu, sai độ dài hoặc sai giá trị', () => {
    process.env.INTERNAL_API_TOKEN = 'secret-token';
    for (const token of [undefined, 'short', 'secret-tokeN']) {
      expect(() => guard.canActivate(contextFor(token))).toThrow(
        UnauthorizedException,
      );
    }
  });

  it('cho qua token đúng, kể cả header dạng mảng', () => {
    process.env.INTERNAL_API_TOKEN = 'secret-token';
    expect(guard.canActivate(contextFor('secret-token'))).toBe(true);
    expect(
      guard.canActivate(contextFor(['secret-token', 'other'])),
    ).toBe(true);
  });
});
