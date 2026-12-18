import {
  applyDecorators,
  createParamDecorator,
  ExecutionContext,
  ForbiddenException,
  SetMetadata,
  UseGuards,
} from '@nestjs/common';
import { ThrottlerGuard } from '@nestjs/throttler';
import type { PlatformRequest } from '../common/auth.guard';
import { PLATFORM_ADMIN_KEY } from '../common/route-metadata';
import {
  PLATFORM_ADMIN_REQUIRED,
  PlatformAdminGuard,
} from './platform-admin.guard';
import { PlatformAdminRateGuard } from './platform-admin-rate.guard';

/**
 * Platform yöneticisi rotası. İşareti ve onu zorlayan guard'ları TEK
 * decorator'da birleştirir — biri olmadan diğeri uygulanamaz:
 *
 *   global AuthGuard (kimlik) → ThrottlerGuard (IP, 60/dk)
 *   → PlatformAdminRateGuard (kullanıcı) → PlatformAdminGuard (platform_admins)
 *
 * Controller sınıfına uygulanır; sınıftaki tüm uçlar kapsanır.
 */
export const PlatformAdminOnly = () =>
  applyDecorators(
    SetMetadata(PLATFORM_ADMIN_KEY, true),
    UseGuards(ThrottlerGuard, PlatformAdminRateGuard, PlatformAdminGuard),
  );

/** Yetkisi doğrulanmış platform yöneticisi (yalnız auth kullanıcı id'si). */
export interface VerifiedPlatformAdmin {
  authUserId: string;
}

/** Saf çözümleyici (test edilir): doğrulanmamış aktörle handler çalışmaz. */
export function resolvePlatformActor(
  req: Pick<PlatformRequest, 'platformActor'>,
): VerifiedPlatformAdmin {
  const actor = req.platformActor;
  if (!actor?.verified || !actor.authUserId) {
    throw new ForbiddenException(PLATFORM_ADMIN_REQUIRED);
  }
  return { authUserId: actor.authUserId };
}

/**
 * Handler parametresi: `@PlatformActor() actor: VerifiedPlatformAdmin`.
 * İkinci savunma hattı — guard bir şekilde atlanmışsa bile 403.
 */
export const PlatformActor = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): VerifiedPlatformAdmin =>
    resolvePlatformActor(ctx.switchToHttp().getRequest<PlatformRequest>()),
);
