import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import type { PlatformRequest } from '../common/auth.guard';
import { SupabaseService } from '../supabase/supabase.service';
import { PlatformAuditService } from './platform-audit.service';

export const PLATFORM_ADMIN_REQUIRED = {
  code: 'platform_admin_required',
  message: 'Bu işlem için platform yöneticisi yetkisi gerekir.',
} as const;

/**
 * Platform yöneticisi yetki kontrolü. `@PlatformAdminOnly()` ile birlikte
 * uygulanır (tek başına kullanılmaz). Çalışma sırası: global AuthGuard kimliği
 * doğrular ve `req.platformActor`'ı koyar → bu guard `platform_admins`
 * tablosunda auth kullanıcı id'sini arar.
 *
 * Fail-closed: aktör yoksa 401; tablo okunamazsa 503 (yetki VARSAYILMAZ);
 * kayıt yoksa 403 + denetim kaydına 'access.denied'.
 *
 * Yetki her istekte veritabanından okunur (önbellek yok): yetki kaldırıldığı
 * an geçerli olur.
 */
@Injectable()
export class PlatformAdminGuard implements CanActivate {
  constructor(
    private readonly supabase: SupabaseService,
    private readonly audit: PlatformAuditService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest<PlatformRequest>();
    const actor = req.platformActor;
    if (!actor?.authUserId) {
      throw new UnauthorizedException('Bearer token gerekli.');
    }

    const { data, error } = await this.supabase.db
      .from('platform_admins')
      .select('auth_user_id')
      .eq('auth_user_id', actor.authUserId)
      .maybeSingle();

    if (error) {
      throw new ServiceUnavailableException({
        code: 'platform_admin_check_unavailable',
        message: 'Yetki şu an doğrulanamadı. Biraz sonra tekrar deneyin.',
      });
    }
    if (!data) {
      await this.audit.denied(actor.authUserId);
      throw new ForbiddenException(PLATFORM_ADMIN_REQUIRED);
    }

    actor.verified = true;
    return true;
  }
}
