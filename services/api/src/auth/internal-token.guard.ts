// SPDX-License-Identifier: Apache-2.0
import {
  CanActivate,
  ExecutionContext,
  Injectable,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { timingSafeEqual } from 'node:crypto';

// Guard cho endpoint nội bộ giữa OMS và core-api. Dùng header
// X-Internal-Token; token lấy từ INTERNAL_API_TOKEN. Endpoint được đánh
// @Public() để bỏ qua AuthGuard người dùng, rồi guard này kiểm tra token.
@Injectable()
export class InternalTokenGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const expected = (process.env.INTERNAL_API_TOKEN ?? '').trim();
    if (!expected) {
      throw new ServiceUnavailableException(
        'INTERNAL_API_TOKEN chưa được cấu hình.',
      );
    }
    const request = context
      .switchToHttp()
      .getRequest<{ headers: Record<string, string | string[] | undefined> }>();
    const raw = request.headers['x-internal-token'];
    const token = Array.isArray(raw) ? raw[0] : raw;
    if (!token || token.length !== expected.length) {
      throw new UnauthorizedException('Internal token không hợp lệ.');
    }
    if (!timingSafeEqual(Buffer.from(token), Buffer.from(expected))) {
      throw new UnauthorizedException('Internal token không hợp lệ.');
    }
    return true;
  }
}
