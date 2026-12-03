// SPDX-License-Identifier: Apache-2.0
import { ExecutionContext, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { AuthGuard } from './auth.guard';
import type { AuthService } from './auth.service';
import { Public } from './public.decorator';

class SampleController {
  @Public()
  open(): void {}

  closed(): void {}
}

function contextFor(
  handler: () => void,
  authorization?: string,
): {
  context: ExecutionContext;
  request: { headers: { authorization?: string }; user?: unknown };
} {
  const request: { headers: { authorization?: string }; user?: unknown } = {
    headers: authorization ? { authorization } : {},
  };
  return {
    context: {
      getHandler: () => handler,
      getClass: () => SampleController,
      switchToHttp: () => ({ getRequest: () => request }),
    } as unknown as ExecutionContext,
    request,
  };
}

describe('AuthGuard', () => {
  const auth = {
    verifyToken: jest.fn(async (token: string) => {
      if (token !== 'good-token') {
        throw new Error('bad token');
      }
      return { userId: 'u1', username: 'demo.admin', roles: ['Quản trị viên'] };
    }),
  } as unknown as AuthService;
  const guard = new AuthGuard(auth, new Reflector());

  it('cho qua endpoint @Public mà không cần token', async () => {
    const { context } = contextFor(SampleController.prototype.open);
    await expect(guard.canActivate(context)).resolves.toBe(true);
  });

  it('từ chối khi thiếu Authorization hoặc Bearer rỗng', async () => {
    for (const header of [undefined, '', 'Basic abc', 'Bearer   ']) {
      const { context } = contextFor(
        SampleController.prototype.closed,
        header,
      );
      await expect(guard.canActivate(context)).rejects.toThrow(
        UnauthorizedException,
      );
    }
  });

  it('từ chối token không hợp lệ', async () => {
    const { context } = contextFor(
      SampleController.prototype.closed,
      'Bearer bad-token',
    );
    await expect(guard.canActivate(context)).rejects.toThrow(
      'Access token không hợp lệ hoặc đã hết hạn.',
    );
  });

  it('gắn user vào request khi token hợp lệ', async () => {
    const { context, request } = contextFor(
      SampleController.prototype.closed,
      'Bearer good-token',
    );
    await expect(guard.canActivate(context)).resolves.toBe(true);
    expect(request.user).toEqual({
      userId: 'u1',
      username: 'demo.admin',
      roles: ['Quản trị viên'],
    });
  });
});
