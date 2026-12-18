import {
  CanActivate,
  ExecutionContext,
  Injectable,
  Optional,
} from '@nestjs/common';
import { ThrottlerException } from '@nestjs/throttler';
import type { PlatformRequest } from '../common/auth.guard';
import { RateLimitStore, rateLimitStore } from '../common/rate-limit.store';

const WRITE_METHODS = new Set(['POST', 'PATCH', 'PUT', 'DELETE']);

/**
 * Platform rotalarında KULLANICI başına hız sınırı (IP başına ThrottlerGuard'ın
 * üstüne). Yetki kontrolünden ÖNCE çalışır: yetkisiz bir hesap da sınırlanır,
 * böylece 'access.denied' denetim satırlarıyla tablo şişirilemez.
 *
 *   - tüm istekler: 120 / dakika
 *   - yazma (otel oluşturma/aktivasyon/kod): 20 / dakika
 *
 * Paylaşılan RateLimitStore (Upstash bağlıysa dağıtık) — WidgetKeyRateGuard
 * ile aynı desen.
 */
@Injectable()
export class PlatformAdminRateGuard implements CanActivate {
  static readonly LIMIT = 120;
  static readonly WRITE_LIMIT = 20;
  private readonly WINDOW_MS = 60_000;

  private readonly store: RateLimitStore;

  constructor(@Optional() store?: RateLimitStore) {
    this.store = store ?? rateLimitStore;
  }

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest<PlatformRequest>();
    const id = req.platformActor?.authUserId;
    // Aktör yoksa PlatformAdminGuard 401 verir; burada geçir.
    if (!id) return true;

    const { count } = await this.store.hit(`pa:${id}`, this.WINDOW_MS);
    if (count > PlatformAdminRateGuard.LIMIT) throw new ThrottlerException();

    if (WRITE_METHODS.has((req.method ?? 'GET').toUpperCase())) {
      const w = await this.store.hit(`paw:${id}`, this.WINDOW_MS);
      if (w.count > PlatformAdminRateGuard.WRITE_LIMIT) {
        throw new ThrottlerException();
      }
    }
    return true;
  }
}
