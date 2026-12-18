import { randomUUID } from 'crypto';
import {
  Injectable,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { SupabaseService } from '../supabase/supabase.service';

/** migration 0024'teki CHECK listesiyle birebir. */
export type PlatformAuditAction =
  | 'access.denied'
  | 'hotels.list'
  | 'hotel.create'
  | 'hotel.activate'
  | 'hotel.suspend'
  | 'hotelrunner_code.create'
  | 'hotelrunner_code.revoke';

export type PlatformAuditOutcome = 'attempt' | 'success' | 'denied' | 'error';

/**
 * Denetim kaydına yazılabilecek ayrıntılar — bilinçli olarak DAR bir tip:
 * e-posta, ad, kod, token, hata metni gibi serbest metin alanı YOK. Yeni bir
 * alan eklemek bu tipi değiştirmeyi gerektirir (kod incelemesinde görünür).
 */
export interface PlatformAuditDetails {
  environment?: 'sandbox' | 'production';
  /** HTTP durum kodu (hata satırlarında). */
  status?: number;
  /** Sabit hata kodu (ör. 'hotel_no_valid_origin'); serbest metin değil. */
  code?: string;
  /** Sonuç türü (ör. 'created' | 'existing' | 'revoked' | 'unchanged'). */
  result?: string;
  /** hotels.list: dönen otel sayısı. */
  count?: number;
}

const CODE_RE = /^[a-z][a-z0-9_.]{0,63}$/;

/** Ayrıntıları beyaz listeyle süzer; beklenmeyen/serbest değerler düşer. */
export function sanitizeAuditDetails(
  d: PlatformAuditDetails = {},
): Record<string, string | number> {
  const out: Record<string, string | number> = {};
  if (d.environment === 'sandbox' || d.environment === 'production') {
    out.environment = d.environment;
  }
  if (Number.isInteger(d.status) && d.status! >= 100 && d.status! <= 599) {
    out.status = d.status!;
  }
  if (typeof d.code === 'string' && CODE_RE.test(d.code)) out.code = d.code;
  if (typeof d.result === 'string' && CODE_RE.test(d.result)) {
    out.result = d.result;
  }
  if (Number.isInteger(d.count) && d.count! >= 0) out.count = d.count!;
  return out;
}

export interface AuditEntry {
  requestId: string;
  actorAuthUserId: string;
  action: PlatformAuditAction;
  hotelId?: string | null;
  outcome: PlatformAuditOutcome;
  details?: PlatformAuditDetails;
}

/**
 * Platform yöneticisi işlemlerinin denetim kaydı (public.platform_audit_log,
 * migration 0024 — append-only).
 *
 * Kural: bir işlem, 'attempt' satırı YAZILAMADAN başlamaz (`begin` hata
 * verirse 503 — kayıtsız yönetici işlemi olmaz). Sonuç satırı (`finish`) en
 * iyi çabadır: işlem yapıldıktan sonra kayıt hatası işlemi geri almaz ama
 * sunucu loguna (kişisel veri olmadan) uyarı düşer.
 */
@Injectable()
export class PlatformAuditService {
  private readonly logger = new Logger(PlatformAuditService.name);

  constructor(private readonly supabase: SupabaseService) {}

  private async insert(e: AuditEntry): Promise<boolean> {
    const { error } = await this.supabase.db.from('platform_audit_log').insert({
      request_id: e.requestId,
      actor_kind: 'platform_admin',
      actor_auth_user_id: e.actorAuthUserId,
      action: e.action,
      hotel_id: e.hotelId ?? null,
      outcome: e.outcome,
      details: sanitizeAuditDetails(e.details),
    });
    if (error) {
      // Hata metni Supabase'den gelir; içinde kişisel veri olmaz (yalnız
      // bizim yazdığımız id/sabit kodlar) — yine de yalnız eylemi logla.
      this.logger.warn(
        `platform_audit_log yazılamadı: ${e.action}/${e.outcome}`,
      );
      return false;
    }
    return true;
  }

  /** İşlem öncesi kayıt; yazılamazsa işlem BAŞLAMAZ (503). */
  async begin(
    actorAuthUserId: string,
    action: PlatformAuditAction,
    hotelId: string | null = null,
    details: PlatformAuditDetails = {},
  ): Promise<string> {
    const requestId = randomUUID();
    const ok = await this.insert({
      requestId,
      actorAuthUserId,
      action,
      hotelId,
      outcome: 'attempt',
      details,
    });
    if (!ok) {
      throw new ServiceUnavailableException({
        code: 'audit_unavailable',
        message:
          'Denetim kaydı yazılamadığı için işlem yapılmadı. Biraz sonra tekrar deneyin.',
      });
    }
    return requestId;
  }

  /** İşlem sonrası kayıt (en iyi çaba). */
  async finish(
    requestId: string,
    actorAuthUserId: string,
    action: PlatformAuditAction,
    outcome: Exclude<PlatformAuditOutcome, 'attempt'>,
    hotelId: string | null = null,
    details: PlatformAuditDetails = {},
  ): Promise<void> {
    await this.insert({
      requestId,
      actorAuthUserId,
      action,
      hotelId,
      outcome,
      details,
    });
  }

  /** Yetkisiz erişim denemesi (en iyi çaba; tek satır). */
  async denied(actorAuthUserId: string): Promise<void> {
    await this.insert({
      requestId: randomUUID(),
      actorAuthUserId,
      action: 'access.denied',
      outcome: 'denied',
    });
  }
}
