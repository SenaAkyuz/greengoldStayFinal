import { randomBytes } from 'crypto';
import {
  BadGatewayException,
  BadRequestException,
  ConflictException,
  HttpException,
  Injectable,
  InternalServerErrorException,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { SupabaseService } from '../supabase/supabase.service';
import { fetchAllRows } from '../common/fetch-all-rows';
import { CoreError } from './core/errors';
import {
  runCreateHotel,
  validateInput,
  type CreateHotelDeps,
} from './core/create-hotel.core';
import {
  runActivateHotel,
  type ActivateHotelDeps,
} from './core/activate-hotel.core';
import {
  runCreateHotelRunnerCode,
  validateCodeInput,
  type CodeDeps,
  type CodeResult,
} from './core/create-hotelrunner-code.core';
import type {
  CreateHotelRunnerCodeDto,
  CreatePlatformHotelDto,
  RevokeHotelRunnerCodeDto,
} from './dto/platform-admin.dto';
import type { VerifiedPlatformAdmin } from './platform-admin.decorators';
import {
  PlatformAuditService,
  type PlatformAuditAction,
  type PlatformAuditDetails,
} from './platform-audit.service';

// ---------------------------------------------------------------------------
// Yanıt tipleri (panel lib/admin-api.ts ile aynı biçim)
// ---------------------------------------------------------------------------
export interface PlatformHotelManager {
  email: string;
  role: string;
}

export interface PlatformHotelStoreCode {
  code: string;
  environment: string;
  status: string;
  expires_at: string | null;
  hr_id: string | null;
  activated_at: string | null;
}

export interface PlatformHotelSummary {
  id: string;
  name: string;
  hotel_code: string;
  city: string | null;
  status: string;
  hotel_type: string | null;
  timezone: string | null;
  public_widget_key: string;
  allowed_origins: string[];
  created_at: string | null;
  managers: PlatformHotelManager[];
  hotelrunner_codes: PlatformHotelStoreCode[];
}

export interface CreatedPlatformHotel {
  hotel_id: string;
  hotel_code: string;
  public_widget_key: string;
  status: 'pending';
  invite_sent: true;
}

export interface HotelStatusChange {
  hotel_id: string;
  status: string;
  changed: boolean;
}

export type HotelRunnerCodeOutcome =
  | {
      result: 'created';
      code: string;
      environment: string;
      expires_at: string | null;
    }
  | { result: 'existing'; code: string; environment: string; status: string }
  | { result: 'revoked'; code: string; environment: string }
  | { result: 'nothing_to_revoke'; environment: string };

/** Supabase Auth davet hatası (Auth'un kendi iletisi; e-posta içermez). */
class InviteFailedError extends Error {}

const HOTEL_COLUMNS =
  'id, name, hotel_code, city, status, hotel_type, timezone, public_widget_key, allowed_origins, created_at';

/**
 * Platform yöneticisinin (Green Gold ekibi) otel işlemleri. Komut satırı
 * script'leriyle AYNI saf çekirdekleri kullanır (src/platform-admin/core/*):
 * kurallar tek yerde — ör. geçerli allowed_origin olmadan aktivasyon yok,
 * otel + ortam başına tek geçerli HotelRunner kodu.
 *
 * Her işlem önce denetim kaydına 'attempt' yazar (yazılamazsa işlem yapılmaz),
 * sonra sonucu yazar. Denetim kaydına e-posta, ad, kod, token YAZILMAZ.
 */
@Injectable()
export class PlatformHotelsService {
  private readonly logger = new Logger(PlatformHotelsService.name);

  constructor(
    private readonly supabase: SupabaseService,
    private readonly audit: PlatformAuditService,
    private readonly config: ConfigService,
  ) {}

  // -------------------------------------------------------------------------
  // Listeleme
  // -------------------------------------------------------------------------
  async listHotels(
    actor: VerifiedPlatformAdmin,
  ): Promise<PlatformHotelSummary[]> {
    const requestId = await this.audit.begin(actor.authUserId, 'hotels.list');
    const db = this.supabase.db;

    const [hotels, users, codes] = await Promise.all([
      fetchAllRows<Record<string, unknown>>((from, to) =>
        db
          .from('hotels')
          .select(HOTEL_COLUMNS)
          .order('created_at', { ascending: false })
          .order('id', { ascending: true })
          .range(from, to),
      ),
      fetchAllRows<Record<string, unknown>>((from, to) =>
        db
          .from('users')
          .select('hotel_id, email, role')
          .order('created_at', { ascending: true })
          .order('id', { ascending: true })
          .range(from, to),
      ),
      fetchAllRows<Record<string, unknown>>((from, to) =>
        db
          .from('hotelrunner_store_activations')
          .select(
            'hotel_id, code, environment, status, expires_at, hr_id, activated_at',
          )
          .neq('status', 'revoked')
          .order('created_at', { ascending: false })
          .order('id', { ascending: true })
          .range(from, to),
      ),
    ]);

    if (hotels.error || users.error) {
      await this.audit.finish(
        requestId,
        actor.authUserId,
        'hotels.list',
        'error',
        null,
        {
          status: 503,
          code: 'hotels_unavailable',
        },
      );
      throw new ServiceUnavailableException({
        code: 'hotels_unavailable',
        message: 'Otel listesi şu an okunamadı.',
      });
    }

    const managersByHotel = new Map<string, PlatformHotelManager[]>();
    for (const u of users.data) {
      const list = managersByHotel.get(u.hotel_id as string) ?? [];
      list.push({ email: u.email as string, role: u.role as string });
      managersByHotel.set(u.hotel_id as string, list);
    }
    // Kod tablosu yoksa (0022 uygulanmamış) kodlar boş gösterilir; hata sayılmaz.
    const codesByHotel = new Map<string, PlatformHotelStoreCode[]>();
    for (const c of codes.error ? [] : codes.data) {
      const list = codesByHotel.get(c.hotel_id as string) ?? [];
      list.push({
        code: c.code as string,
        environment: c.environment as string,
        status: c.status as string,
        expires_at: (c.expires_at as string | null) ?? null,
        hr_id: (c.hr_id as string | null) ?? null,
        activated_at: (c.activated_at as string | null) ?? null,
      });
      codesByHotel.set(c.hotel_id as string, list);
    }

    const result = hotels.data.map((h) => ({
      id: h.id as string,
      name: h.name as string,
      hotel_code: h.hotel_code as string,
      city: (h.city as string | null) ?? null,
      status: (h.status as string | null) ?? 'pending',
      hotel_type: (h.hotel_type as string | null) ?? null,
      timezone: (h.timezone as string | null) ?? null,
      public_widget_key: h.public_widget_key as string,
      allowed_origins: (h.allowed_origins as string[] | null) ?? [],
      created_at: (h.created_at as string | null) ?? null,
      managers: managersByHotel.get(h.id as string) ?? [],
      hotelrunner_codes: codesByHotel.get(h.id as string) ?? [],
    }));

    await this.audit.finish(
      requestId,
      actor.authUserId,
      'hotels.list',
      'success',
      null,
      {
        count: result.length,
      },
    );
    return result;
  }

  // -------------------------------------------------------------------------
  // Oluşturma (otel 'pending' + yöneticiye Supabase davet e-postası)
  // -------------------------------------------------------------------------
  async createHotel(
    actor: VerifiedPlatformAdmin,
    dto: CreatePlatformHotelDto,
  ): Promise<CreatedPlatformHotel> {
    // Önce doğrulama (hiçbir şey yazılmaz); rol daima otel_yoneticisi, şifre yok.
    const input = this.wrap(() =>
      validateInput({
        name: dto.name,
        adminEmail: dto.admin_email,
        adminName: dto.admin_name,
        city: dto.city,
        timezone: dto.timezone,
        hotelType: dto.hotel_type,
      }),
    );
    const redirectTo = this.inviteRedirect();

    return this.audited(actor, 'hotel.create', null, {}, async () => {
      const res = await runCreateHotel(
        input,
        this.createHotelDeps(),
        redirectTo,
      );
      return {
        value: {
          hotel_id: res.hotelId,
          hotel_code: res.hotelCode,
          public_widget_key: res.publicWidgetKey,
          status: 'pending' as const,
          invite_sent: true as const,
        },
        hotelId: res.hotelId,
        details: { result: 'created' },
      };
    });
  }

  // -------------------------------------------------------------------------
  // Aktive et / askıya al
  // -------------------------------------------------------------------------
  async activateHotel(
    actor: VerifiedPlatformAdmin,
    hotelId: string,
  ): Promise<HotelStatusChange> {
    return this.audited<HotelStatusChange>(
      actor,
      'hotel.activate',
      hotelId,
      {},
      async () => {
        const res = await runActivateHotel(hotelId, this.activateDeps());
        return {
          value: {
            hotel_id: res.id,
            status: 'active',
            changed: !res.alreadyActive,
          },
          hotelId: res.id,
          details: { result: res.alreadyActive ? 'unchanged' : 'activated' },
        };
      },
    );
  }

  async suspendHotel(
    actor: VerifiedPlatformAdmin,
    hotelId: string,
  ): Promise<HotelStatusChange> {
    return this.audited<HotelStatusChange>(
      actor,
      'hotel.suspend',
      hotelId,
      {},
      async () => {
        const hotel = await this.hotelById(hotelId);
        if (!hotel) {
          throw new CoreError(
            'not_found',
            'hotel_not_found',
            'Otel bulunamadı.',
          );
        }
        if (hotel.status === 'suspended') {
          return {
            value: { hotel_id: hotel.id, status: 'suspended', changed: false },
            hotelId: hotel.id,
            details: { result: 'unchanged' },
          };
        }
        await this.setStatus(hotel.id, 'suspended');
        return {
          value: { hotel_id: hotel.id, status: 'suspended', changed: true },
          hotelId: hotel.id,
          details: { result: 'suspended' },
        };
      },
    );
  }

  // -------------------------------------------------------------------------
  // HotelRunner Store kodu
  // -------------------------------------------------------------------------
  async createHotelRunnerCode(
    actor: VerifiedPlatformAdmin,
    hotelId: string,
    dto: CreateHotelRunnerCodeDto,
  ): Promise<HotelRunnerCodeOutcome> {
    const input = this.wrap(() =>
      validateCodeInput({
        hotelKey: hotelId,
        environment: dto.environment,
        contactEmail: dto.contact_email,
        expiresDays:
          dto.expires_days === undefined ? undefined : String(dto.expires_days),
      }),
    );
    return this.audited(
      actor,
      'hotelrunner_code.create',
      hotelId,
      { environment: input.environment },
      async () => {
        const r = await runCreateHotelRunnerCode(input, this.codeDeps(), {
          dryRun: false,
        });
        return {
          value: this.codeOutcome(r, input.environment),
          hotelId: r.hotel.id,
          details: { environment: input.environment, result: r.kind },
        };
      },
    );
  }

  async revokeHotelRunnerCode(
    actor: VerifiedPlatformAdmin,
    hotelId: string,
    dto: RevokeHotelRunnerCodeDto,
  ): Promise<HotelRunnerCodeOutcome> {
    const input = this.wrap(() =>
      validateCodeInput({
        hotelKey: hotelId,
        environment: dto.environment,
        revoke: true,
      }),
    );
    return this.audited(
      actor,
      'hotelrunner_code.revoke',
      hotelId,
      { environment: input.environment },
      async () => {
        const r = await runCreateHotelRunnerCode(input, this.codeDeps(), {
          dryRun: false,
        });
        return {
          value: this.codeOutcome(r, input.environment),
          hotelId: r.hotel.id,
          details: { environment: input.environment, result: r.kind },
        };
      },
    );
  }

  // -------------------------------------------------------------------------
  // Yardımcılar
  // -------------------------------------------------------------------------

  /**
   * Denetimli işlem: 'attempt' yazılamazsa işlem başlamaz; sonuç (başarı ya da
   * HTTP durum + sabit kodlu hata) ayrıca yazılır. Hata İLETİSİ kayda girmez.
   */
  private async audited<T>(
    actor: VerifiedPlatformAdmin,
    action: PlatformAuditAction,
    hotelId: string | null,
    attemptDetails: PlatformAuditDetails,
    run: () => Promise<{
      value: T;
      hotelId: string | null;
      details: PlatformAuditDetails;
    }>,
  ): Promise<T> {
    const requestId = await this.audit.begin(
      actor.authUserId,
      action,
      hotelId,
      attemptDetails,
    );
    try {
      const out = await run();
      await this.audit.finish(
        requestId,
        actor.authUserId,
        action,
        'success',
        out.hotelId,
        out.details,
      );
      return out.value;
    } catch (e) {
      const http = this.toHttp(e);
      const body = http.getResponse() as { code?: string };
      await this.audit.finish(
        requestId,
        actor.authUserId,
        action,
        'error',
        hotelId,
        {
          ...attemptDetails,
          status: http.getStatus(),
          code: body?.code,
        },
      );
      throw http;
    }
  }

  private wrap<T>(fn: () => T): T {
    try {
      return fn();
    } catch (e) {
      throw this.toHttp(e);
    }
  }

  /** Çekirdek/altyapı hatası → HTTP. Beklenmeyen hatanın iletisi dışarı/loga sızmaz. */
  private toHttp(e: unknown): HttpException {
    if (e instanceof HttpException) return e;
    if (e instanceof CoreError) {
      const body = { code: e.code, message: e.message };
      switch (e.kind) {
        case 'invalid_input':
          return new BadRequestException(body);
        case 'not_found':
          return new NotFoundException(body);
        case 'conflict':
        case 'rejected':
          return new ConflictException(body);
      }
    }
    if (e instanceof InviteFailedError) {
      return new BadGatewayException({
        code: 'invite_failed',
        message: `Davet e-postası gönderilemedi: ${e.message}`,
      });
    }
    // Kişisel veri içerebileceği için ileti loglanmaz; yalnız türü.
    this.logger.error(
      `Platform işlemi beklenmeyen hata: ${e instanceof Error ? e.name : typeof e}`,
    );
    return new InternalServerErrorException({
      code: 'internal_error',
      message: 'Beklenmeyen bir hata oluştu.',
    });
  }

  /**
   * Davet bağlantısının döneceği panel adresi. Üretimde PANEL_URL zorunlu
   * (yoksa davet localhost'a dönerdi) — fail-closed 503.
   */
  private inviteRedirect(): string {
    const raw = (this.config.get<string>('PANEL_URL') ?? '').trim();
    let base = raw;
    if (!base) {
      if (process.env.NODE_ENV === 'production' || process.env.VERCEL_ENV) {
        throw new ServiceUnavailableException({
          code: 'panel_url_missing',
          message:
            'PANEL_URL tanımlı değil; davet bağlantısı oluşturulamaz. API ortam değişkenlerine panel adresini ekleyin.',
        });
      }
      base = 'http://localhost:3001';
    }
    let url: URL;
    try {
      url = new URL(base);
    } catch {
      throw new ServiceUnavailableException({
        code: 'panel_url_invalid',
        message: 'PANEL_URL geçerli bir adres değil.',
      });
    }
    const local = url.hostname === 'localhost' || url.hostname === '127.0.0.1';
    if (url.protocol !== 'https:' && !local) {
      throw new ServiceUnavailableException({
        code: 'panel_url_invalid',
        message: 'PANEL_URL https olmalı.',
      });
    }
    return `${url.origin}/auth/callback?next=/set-password`;
  }

  private async hotelById(id: string): Promise<{
    id: string;
    name: string;
    status: string;
    allowed_origins: string[];
  } | null> {
    const { data, error } = await this.supabase.db
      .from('hotels')
      .select('id, name, status, allowed_origins')
      .eq('id', id)
      .maybeSingle();
    if (error) {
      throw new ServiceUnavailableException({
        code: 'hotels_unavailable',
        message: 'Otel şu an okunamadı.',
      });
    }
    if (!data) return null;
    return {
      id: data.id as string,
      name: data.name as string,
      status: (data.status as string | null) ?? 'pending',
      allowed_origins: (data.allowed_origins as string[] | null) ?? [],
    };
  }

  private async setStatus(id: string, status: string): Promise<void> {
    const { error } = await this.supabase.db
      .from('hotels')
      .update({ status, updated_at: new Date().toISOString() })
      .eq('id', id);
    if (error) {
      throw new ServiceUnavailableException({
        code: 'hotel_update_failed',
        message: 'Otel durumu güncellenemedi.',
      });
    }
  }

  private activateDeps(): ActivateHotelDeps {
    return {
      getHotelByKey: (id) => this.hotelById(id),
      setStatus: (id, status) => this.setStatus(id, status),
    };
  }

  private codeOutcome(
    r: CodeResult,
    environment: string,
  ): HotelRunnerCodeOutcome {
    switch (r.kind) {
      case 'created':
        return {
          result: 'created',
          code: r.code,
          environment,
          expires_at: r.expiresAt,
        };
      case 'existing':
        return {
          result: 'existing',
          code: r.code.code,
          environment,
          status: r.code.status,
        };
      case 'revoked':
        return { result: 'revoked', code: r.code.code, environment };
      case 'nothing_to_revoke':
        return { result: 'nothing_to_revoke', environment };
    }
  }

  private codeDeps(): CodeDeps {
    const db = this.supabase.db;
    return {
      findHotelByExactKey: async (id) => {
        const hotel = await this.hotelById(id);
        return hotel ? { id: hotel.id, name: hotel.name } : null;
      },
      findLiveCode: async (hotelId, environment) => {
        const { data, error } = await db
          .from('hotelrunner_store_activations')
          .select('id, code, status, hr_id')
          .eq('hotel_id', hotelId)
          .eq('environment', environment)
          .neq('status', 'revoked')
          .maybeSingle();
        if (error) {
          throw new ServiceUnavailableException({
            code: 'hotelrunner_codes_unavailable',
            message:
              'HotelRunner kodları okunamadı (migration 0022 uygulandı mı?).',
          });
        }
        return data
          ? {
              id: data.id as string,
              code: data.code as string,
              status: data.status as string,
              hrId: (data.hr_id as string | null) ?? null,
            }
          : null;
      },
      insertCode: async (row) => {
        const { error } = await db
          .from('hotelrunner_store_activations')
          .insert(row);
        if (!error) return { inserted: true };
        const err = error as { code?: string; message?: string };
        if (err.code === '23505') {
          // Eşzamanlı istek aynı otel + ortama kod verdi (kısmi benzersiz indeks).
          if ((err.message ?? '').includes('activation_live')) {
            throw new CoreError(
              'conflict',
              'hotelrunner_code_exists',
              'Bu otel ve ortam için geçerli bir kod zaten var; sayfayı yenileyin.',
            );
          }
          return { inserted: false }; // kod çakışması → çekirdek yeni kodla dener
        }
        throw new ServiceUnavailableException({
          code: 'hotelrunner_code_failed',
          message: 'Kod kaydedilemedi.',
        });
      },
      revokeCode: async (id) => {
        const { error } = await db
          .from('hotelrunner_store_activations')
          .update({ status: 'revoked', updated_at: new Date().toISOString() })
          .eq('id', id);
        if (error) {
          throw new ServiceUnavailableException({
            code: 'hotelrunner_code_failed',
            message: 'Kod iptal edilemedi.',
          });
        }
      },
    };
  }

  private async authUserExists(email: string): Promise<boolean> {
    const admin = this.supabase.db.auth.admin;
    for (let page = 1; page <= 50; page++) {
      const { data, error } = await admin.listUsers({ page, perPage: 200 });
      if (error) {
        throw new ServiceUnavailableException({
          code: 'auth_unavailable',
          message: 'Kimlik servisi şu an kontrol edilemedi.',
        });
      }
      if (data.users.some((u) => (u.email ?? '').toLowerCase() === email)) {
        return true;
      }
      if (data.users.length < 200) return false;
    }
    // 10.000+ kullanıcıda tarama bitmedi: varlığı VARSAYMA, güvenli tarafta kal.
    throw new ServiceUnavailableException({
      code: 'auth_unavailable',
      message: 'Kullanıcı listesi taranamadı; CLI ile deneyin.',
    });
  }

  private createHotelDeps(): CreateHotelDeps {
    const db = this.supabase.db;
    return {
      genHotelCode: () => `HTL-${randomBytes(4).toString('hex').toUpperCase()}`,
      authUserExists: (email) => this.authUserExists(email),
      userProfileByEmail: async (email) => {
        const { data, error } = await db
          .from('users')
          .select('hotel_id')
          .eq('email', email)
          .maybeSingle();
        if (error) {
          throw new ServiceUnavailableException({
            code: 'users_unavailable',
            message: 'Kullanıcı profilleri okunamadı.',
          });
        }
        if (!data) return null;
        const { data: h } = await db
          .from('hotels')
          .select('name')
          .eq('id', data.hotel_id as string)
          .maybeSingle();
        return { hotelName: (h?.name as string | undefined) ?? null };
      },
      hotelNameExists: async (name) => {
        const { data, error } = await db
          .from('hotels')
          .select('id')
          .eq('name', name)
          .limit(1);
        if (error) {
          throw new ServiceUnavailableException({
            code: 'hotels_unavailable',
            message: 'Otel listesi okunamadı.',
          });
        }
        return (data?.length ?? 0) > 0;
      },
      hotelCodeExists: async (code) => {
        const { data } = await db
          .from('hotels')
          .select('id')
          .eq('hotel_code', code)
          .maybeSingle();
        return !!data;
      },
      insertHotel: async (row) => {
        const { data, error } = await db
          .from('hotels')
          .insert(row)
          .select('id, public_widget_key')
          .single();
        if (error || !data) {
          throw new ServiceUnavailableException({
            code: 'hotel_insert_failed',
            message: 'Otel kaydedilemedi.',
          });
        }
        return {
          id: data.id as string,
          public_widget_key: data.public_widget_key as string,
        };
      },
      deleteHotel: async (id) => {
        await db.from('hotels').delete().eq('id', id);
      },
      // Panel akışı: Supabase davet e-postasını KENDİSİ gönderir. Bağlantı bize
      // hiç dönmez; API yanıtında ve logda yer almaz. Şifre yok.
      createAuthUser: async (email, opts) => {
        const { data, error } = await db.auth.admin.inviteUserByEmail(email, {
          redirectTo: opts.redirectTo,
        });
        if (error || !data?.user) {
          throw new InviteFailedError(error?.message ?? 'bilinmeyen hata');
        }
        return { id: data.user.id, inviteLink: null };
      },
      deleteAuthUser: async (id) => {
        await db.auth.admin.deleteUser(id);
      },
      insertUser: async (row) => {
        const { data, error } = await db
          .from('users')
          .insert(row)
          .select('id')
          .single();
        if (error || !data) {
          throw new ServiceUnavailableException({
            code: 'profile_insert_failed',
            message:
              'Yönetici profili kaydedilemedi; otel ve davet geri alındı.',
          });
        }
        return { id: data.id as string };
      },
    };
  }
}
