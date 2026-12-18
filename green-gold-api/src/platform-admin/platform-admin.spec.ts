import {
  ConflictException,
  ForbiddenException,
  NotFoundException,
  ServiceUnavailableException,
  UnauthorizedException,
  type ExecutionContext,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Reflector } from '@nestjs/core';
import { GUARDS_METADATA } from '@nestjs/common/constants';
import { ThrottlerGuard } from '@nestjs/throttler';
import { makeFakeSupabase, type FakeDataset } from '../../test/fake-supabase';
import { AuthGuard } from '../common/auth.guard';
import type { SupabaseService } from '../supabase/supabase.service';
import { RateLimitStore } from '../common/rate-limit.store';
import { PLATFORM_ADMIN_KEY } from '../common/route-metadata';
import { PlatformAdminController } from './platform-admin.controller';
import { resolvePlatformActor } from './platform-admin.decorators';
import { PlatformAdminGuard } from './platform-admin.guard';
import { PlatformAdminRateGuard } from './platform-admin-rate.guard';
import {
  PlatformAuditService,
  sanitizeAuditDetails,
} from './platform-audit.service';
import { PlatformHotelsService } from './platform-hotels.service';

const ADMIN = '11111111-1111-4111-8111-111111111111';
const OTHER = '22222222-2222-4222-8222-222222222222';
const HOTEL = '33333333-3333-4333-8333-333333333333';
const actor = { authUserId: ADMIN };

type Row = Record<string, unknown>;
interface TestReq {
  headers?: Record<string, string>;
  method?: string;
  auth?: unknown;
  platformActor?: { authUserId: string; verified: boolean };
}
interface AuditRow {
  action: string;
  outcome: string;
  hotel_id: string | null;
  actor_auth_user_id: string | null;
  details: Record<string, unknown>;
}
type InviteResult = {
  data: { user: { id: string } | null };
  error: { message: string } | null;
};

function httpCtx(
  req: TestReq,
  handler: () => void = () => undefined,
  cls: unknown = class {},
) {
  return {
    switchToHttp: () => ({ getRequest: () => req }),
    getHandler: () => handler,
    getClass: () => cls,
  } as unknown as ExecutionContext;
}

/**
 * Sahte Supabase + auth.admin taklidi. `failAudit` ile platform_audit_log'a
 * yazım hata döner (fail-closed davranışını sınamak için).
 */
function setup(dataset: FakeDataset = {}, opts: { failAudit?: boolean } = {}) {
  const fake = makeFakeSupabase(
    {
      platform_admins: [{ auth_user_id: ADMIN }],
      platform_audit_log: [],
      hotels: [],
      users: [],
      hotelrunner_store_activations: [],
      ...dataset,
    },
    {
      uniqueBy: {
        hotelrunner_store_activations: ['code'],
      },
    },
  );
  const invites: Array<{ email: string; redirectTo: string }> = [];
  const deletedAuth: string[] = [];
  const authAdmin = {
    listUsers: () => Promise.resolve({ data: { users: [] }, error: null }),
    inviteUserByEmail: (
      email: string,
      o: { redirectTo: string },
    ): Promise<InviteResult> => {
      invites.push({ email, redirectTo: o.redirectTo });
      return Promise.resolve({
        data: { user: { id: 'auth-new' } },
        error: null,
      });
    },
    deleteUser: (id: string) => {
      deletedAuth.push(id);
      return Promise.resolve({ error: null });
    },
  };
  const db = {
    from: (table: string) =>
      opts.failAudit && table === 'platform_audit_log'
        ? {
            insert: () =>
              Promise.resolve({ data: null, error: { message: 'down' } }),
          }
        : fake.db.from(table),
    rpc: (name: string, args: Row) => fake.db.rpc(name, args),
    auth: { admin: authAdmin },
  };
  const supabase = { db } as unknown as SupabaseService;
  const audit = new PlatformAuditService(supabase);
  const config = new ConfigService({ PANEL_URL: 'https://panel.example.com' });
  const service = new PlatformHotelsService(supabase, audit, config);
  const auditRows = () =>
    fake.dataset.platform_audit_log as unknown as AuditRow[];
  return {
    fake,
    supabase,
    audit,
    service,
    invites,
    deletedAuth,
    authAdmin,
    auditRows,
  };
}

const pendingHotel = (over: Row = {}) => ({
  id: HOTEL,
  name: 'Deniz Otel',
  hotel_code: 'HTL-AAAA0001',
  city: 'İzmir',
  status: 'pending',
  hotel_type: 'city',
  timezone: 'Europe/Istanbul',
  public_widget_key: 'wk-1',
  allowed_origins: [] as string[],
  created_at: '2026-12-01T00:00:00Z',
  ...over,
});

describe('AuthGuard — platform rotası', () => {
  function guard(isPlatform: boolean, profile?: Row) {
    const fake = makeFakeSupabase({ users: profile ? [profile] : [] });
    const supabase = {
      db: fake.db,
      getUserFromToken: () =>
        Promise.resolve({ data: { user: { id: OTHER } }, error: null }),
    } as unknown as SupabaseService;
    const reflector = {
      getAllAndOverride: (key: string) =>
        key === PLATFORM_ADMIN_KEY ? isPlatform : false,
    } as unknown as Reflector;
    return new AuthGuard(supabase, reflector);
  }

  it('otel profili OLMADAN da kimliği doğrular; req.auth koymaz, aktör doğrulanmamış', async () => {
    const req: TestReq = { headers: { authorization: 'Bearer t' } };
    await expect(guard(true).canActivate(httpCtx(req))).resolves.toBe(true);
    expect(req.auth).toBeUndefined();
    expect(req.platformActor).toEqual({ authUserId: OTHER, verified: false });
  });

  it('token yoksa platform rotasında da 401', async () => {
    await expect(
      guard(true).canActivate(httpCtx({ headers: {} })),
    ).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('normal rotada davranış değişmedi: profil yoksa 401', async () => {
    await expect(
      guard(false).canActivate(
        httpCtx({ headers: { authorization: 'Bearer t' } }),
      ),
    ).rejects.toBeInstanceOf(UnauthorizedException);
  });
});

describe('PlatformAdminGuard', () => {
  it('platform_admins kaydı varsa geçirir ve aktörü doğrulanmış işaretler', async () => {
    const s = setup();
    const req: TestReq = {
      platformActor: { authUserId: ADMIN, verified: false },
    };
    await expect(
      new PlatformAdminGuard(s.supabase, s.audit).canActivate(httpCtx(req)),
    ).resolves.toBe(true);
    expect(req.platformActor?.verified).toBe(true);
  });

  it('kaydı olmayan (ör. otel yöneticisi) → 403 + access.denied denetim satırı', async () => {
    const s = setup();
    const req: TestReq = {
      platformActor: { authUserId: OTHER, verified: false },
    };
    await expect(
      new PlatformAdminGuard(s.supabase, s.audit).canActivate(httpCtx(req)),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(req.platformActor?.verified).toBe(false);
    expect(s.auditRows()).toHaveLength(1);
    expect(s.auditRows()[0]).toMatchObject({
      actor_auth_user_id: OTHER,
      action: 'access.denied',
      outcome: 'denied',
    });
  });

  it('aktör yoksa 401; tablo okunamazsa 503 (yetki varsayılmaz)', async () => {
    const s = setup();
    await expect(
      new PlatformAdminGuard(s.supabase, s.audit).canActivate(httpCtx({})),
    ).rejects.toBeInstanceOf(UnauthorizedException);

    const broken = {
      db: {
        from: () => ({
          select: () => ({
            eq: () => ({
              maybeSingle: () =>
                Promise.resolve({ data: null, error: { message: 'x' } }),
            }),
          }),
        }),
      },
    } as unknown as SupabaseService;
    await expect(
      new PlatformAdminGuard(broken, s.audit).canActivate(
        httpCtx({ platformActor: { authUserId: ADMIN, verified: false } }),
      ),
    ).rejects.toBeInstanceOf(ServiceUnavailableException);
  });
});

describe('@PlatformActor / @PlatformAdminOnly', () => {
  it('doğrulanmamış aktörle handler çalışmaz (guard atlanmış olsa bile)', () => {
    expect(() =>
      resolvePlatformActor({
        platformActor: { authUserId: ADMIN, verified: false },
      }),
    ).toThrow(ForbiddenException);
    expect(() => resolvePlatformActor({})).toThrow(ForbiddenException);
    expect(
      resolvePlatformActor({
        platformActor: { authUserId: ADMIN, verified: true },
      }),
    ).toEqual({ authUserId: ADMIN });
  });

  it('controller hem işareti hem guard zincirini taşır (sıra: IP → kullanıcı → yetki)', () => {
    const reflector = new Reflector();
    expect(reflector.get(PLATFORM_ADMIN_KEY, PlatformAdminController)).toBe(
      true,
    );
    const guards: unknown = Reflect.getMetadata(
      GUARDS_METADATA,
      PlatformAdminController,
    );
    expect(guards).toEqual([
      ThrottlerGuard,
      PlatformAdminRateGuard,
      PlatformAdminGuard,
    ]);
  });
});

describe('PlatformAdminRateGuard', () => {
  it('yazma isteklerini kullanıcı başına 20/dk ile sınırlar', async () => {
    const g = new PlatformAdminRateGuard(new RateLimitStore(null));
    const req = {
      method: 'POST',
      platformActor: { authUserId: ADMIN, verified: false },
    };
    for (let i = 0; i < PlatformAdminRateGuard.WRITE_LIMIT; i++) {
      await expect(g.canActivate(httpCtx(req))).resolves.toBe(true);
    }
    await expect(g.canActivate(httpCtx(req))).rejects.toThrow();
    // Başka kullanıcı etkilenmez.
    await expect(
      g.canActivate(
        httpCtx({
          method: 'POST',
          platformActor: { authUserId: OTHER, verified: false },
        }),
      ),
    ).resolves.toBe(true);
  });
});

describe('sanitizeAuditDetails', () => {
  it('yalnız beyaz listedeki küçük alanlar; serbest metin/e-posta düşer', () => {
    expect(
      sanitizeAuditDetails({
        environment: 'sandbox',
        status: 409,
        code: 'hotel_no_valid_origin',
        result: 'created',
        count: 3,
        ...({ email: 'a@b.co', message: 'gizli' } as object),
      }),
    ).toEqual({
      environment: 'sandbox',
      status: 409,
      code: 'hotel_no_valid_origin',
      result: 'created',
      count: 3,
    });
    expect(sanitizeAuditDetails({ code: 'Bu e-posta a@b.co' })).toEqual({});
  });
});

describe('PlatformHotelsService', () => {
  it('listeler: yöneticiler ve geçerli HotelRunner kodlarıyla; denetime sayı yazar', async () => {
    const s = setup({
      hotels: [pendingHotel()],
      users: [
        {
          hotel_id: HOTEL,
          email: 'yonetici@deniz.com',
          role: 'otel_yoneticisi',
        },
      ],
      hotelrunner_store_activations: [
        {
          hotel_id: HOTEL,
          code: 'GG-AAAA-BBBB',
          environment: 'sandbox',
          status: 'issued',
        },
        {
          hotel_id: HOTEL,
          code: 'GG-CCCC-DDDD',
          environment: 'sandbox',
          status: 'revoked',
        },
      ],
    });
    const list = await s.service.listHotels(actor);
    expect(list).toHaveLength(1);
    expect(list[0].managers).toEqual([
      { email: 'yonetici@deniz.com', role: 'otel_yoneticisi' },
    ]);
    expect(list[0].hotelrunner_codes.map((c) => c.code)).toEqual([
      'GG-AAAA-BBBB',
    ]);
    expect(s.auditRows().map((r) => [r.action, r.outcome])).toEqual([
      ['hotels.list', 'attempt'],
      ['hotels.list', 'success'],
    ]);
    expect(s.auditRows()[1].details).toEqual({ count: 1 });
    expect(JSON.stringify(s.auditRows())).not.toContain('yonetici@deniz.com');
  });

  it('denetim kaydı yazılamazsa hiçbir işlem yapılmaz (503)', async () => {
    const s = setup(
      { hotels: [pendingHotel({ allowed_origins: ['https://deniz.com'] })] },
      {
        failAudit: true,
      },
    );
    await expect(s.service.activateHotel(actor, HOTEL)).rejects.toBeInstanceOf(
      ServiceUnavailableException,
    );
    expect((s.fake.dataset.hotels as Row[])[0].status).toBe('pending');
    await expect(
      s.service.createHotel(actor, { name: 'Yeni', admin_email: 'y@yeni.com' }),
    ).rejects.toBeInstanceOf(ServiceUnavailableException);
    expect(s.invites).toEqual([]);
    expect(s.fake.dataset.hotels).toHaveLength(1);
  });

  describe('createHotel', () => {
    it('oteli pending oluşturur, yöneticiyi davet eder (bağlantı dönmez), denetim PII içermez', async () => {
      const s = setup();
      const res = await s.service.createHotel(actor, {
        name: 'Yeni Otel',
        admin_email: 'Yonetici@Yeni.com',
        city: 'Muğla',
      });
      expect(res).toMatchObject({ status: 'pending', invite_sent: true });
      expect(res).not.toHaveProperty('invite_link');
      expect(s.invites).toEqual([
        {
          email: 'yonetici@yeni.com',
          redirectTo:
            'https://panel.example.com/auth/callback?next=/set-password',
        },
      ]);
      const hotel = (s.fake.dataset.hotels as Row[])[0];
      expect(hotel).toMatchObject({
        name: 'Yeni Otel',
        status: 'pending',
        city: 'Muğla',
      });
      expect((s.fake.dataset.users as Row[])[0]).toMatchObject({
        hotel_id: hotel.id,
        auth_user_id: 'auth-new',
        role: 'otel_yoneticisi',
      });
      expect(
        s.auditRows().map((r) => [r.action, r.outcome, r.hotel_id]),
      ).toEqual([
        ['hotel.create', 'attempt', null],
        ['hotel.create', 'success', hotel.id],
      ]);
      const audit = JSON.stringify(s.auditRows());
      expect(audit).not.toMatch(/yeni\.com|Yeni Otel|Muğla/i);
    });

    it('e-posta zaten bir otele bağlıysa 409, hiçbir şey yazılmaz; denetimde yalnız kod', async () => {
      const s = setup({
        hotels: [pendingHotel()],
        users: [
          { hotel_id: HOTEL, email: 'y@yeni.com', role: 'otel_yoneticisi' },
        ],
      });
      await expect(
        s.service.createHotel(actor, {
          name: 'Yeni',
          admin_email: 'y@yeni.com',
        }),
      ).rejects.toBeInstanceOf(ConflictException);
      expect(s.invites).toEqual([]);
      expect(s.fake.dataset.hotels).toHaveLength(1);
      expect(s.auditRows()[1]).toMatchObject({
        outcome: 'error',
        details: { status: 409, code: 'admin_email_in_use' },
      });
      expect(JSON.stringify(s.auditRows())).not.toContain('y@yeni.com');
    });

    it('davet gönderilemezse otel geri alınır ve 502 invite_failed', async () => {
      const s = setup();
      s.authAdmin.inviteUserByEmail = () =>
        Promise.resolve({
          data: { user: null },
          error: { message: 'Email rate limit exceeded' },
        });
      await expect(
        s.service.createHotel(actor, {
          name: 'Yeni',
          admin_email: 'y@yeni.com',
        }),
      ).rejects.toMatchObject({ status: 502 });
      expect(s.fake.dataset.hotels).toHaveLength(0);
      expect(s.auditRows()[1].details).toEqual({
        status: 502,
        code: 'invite_failed',
      });
    });

    it('üretimde PANEL_URL yoksa davet hiç denenmez (503)', async () => {
      const s = setup();
      const svc = new PlatformHotelsService(
        s.supabase,
        s.audit,
        new ConfigService({}),
      );
      const prev = process.env.NODE_ENV;
      process.env.NODE_ENV = 'production';
      try {
        await expect(
          svc.createHotel(actor, { name: 'Yeni', admin_email: 'y@yeni.com' }),
        ).rejects.toBeInstanceOf(ServiceUnavailableException);
      } finally {
        process.env.NODE_ENV = prev;
      }
      expect(s.invites).toEqual([]);
      expect(s.auditRows()).toEqual([]);
    });
  });

  describe('activate / suspend', () => {
    it('geçerli allowed_origin yoksa aktivasyon 409, durum değişmez', async () => {
      const s = setup({ hotels: [pendingHotel()] });
      await expect(s.service.activateHotel(actor, HOTEL)).rejects.toMatchObject(
        {
          status: 409,
          response: { code: 'hotel_no_valid_origin' },
        },
      );
      expect((s.fake.dataset.hotels as Row[])[0].status).toBe('pending');
      expect(
        s.auditRows().map((r) => [r.action, r.outcome, r.hotel_id]),
      ).toEqual([
        ['hotel.activate', 'attempt', HOTEL],
        ['hotel.activate', 'error', HOTEL],
      ]);
    });

    it('origin varsa aktive eder; ikinci kez no-op', async () => {
      const s = setup({
        hotels: [pendingHotel({ allowed_origins: ['https://deniz.com'] })],
      });
      expect(await s.service.activateHotel(actor, HOTEL)).toEqual({
        hotel_id: HOTEL,
        status: 'active',
        changed: true,
      });
      expect((s.fake.dataset.hotels as Row[])[0].status).toBe('active');
      expect(await s.service.activateHotel(actor, HOTEL)).toMatchObject({
        changed: false,
      });
    });

    it('askıya alır; olmayan otel 404', async () => {
      const s = setup({ hotels: [pendingHotel({ status: 'active' })] });
      expect(await s.service.suspendHotel(actor, HOTEL)).toEqual({
        hotel_id: HOTEL,
        status: 'suspended',
        changed: true,
      });
      expect((s.fake.dataset.hotels as Row[])[0].status).toBe('suspended');
      await expect(
        s.service.suspendHotel(actor, '44444444-4444-4444-8444-444444444444'),
      ).rejects.toBeInstanceOf(NotFoundException);
    });
  });

  describe('HotelRunner kodu', () => {
    it('kod üretir; geçerli kod varken yenisini üretmez; iptal eder', async () => {
      const s = setup({ hotels: [pendingHotel()] });
      const created = await s.service.createHotelRunnerCode(actor, HOTEL, {
        environment: 'sandbox',
      });
      expect(created.result).toBe('created');
      const code = (created as { code: string }).code;
      expect(code).toMatch(/^GG-[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}$/);

      const again = await s.service.createHotelRunnerCode(actor, HOTEL, {
        environment: 'sandbox',
      });
      expect(again).toMatchObject({ result: 'existing', code });

      const revoked = await s.service.revokeHotelRunnerCode(actor, HOTEL, {
        environment: 'sandbox',
      });
      expect(revoked).toMatchObject({ result: 'revoked', code });
      expect(
        (s.fake.dataset.hotelrunner_store_activations as Row[])[0].status,
      ).toBe('revoked');

      // Kod denetim kaydına yazılmaz; ortam ve sonuç yazılır.
      expect(JSON.stringify(s.auditRows())).not.toContain(code);
      expect(s.auditRows()[1]).toMatchObject({
        action: 'hotelrunner_code.create',
        outcome: 'success',
        details: { environment: 'sandbox', result: 'created' },
      });
    });

    it('olmayan otel → 404', async () => {
      const s = setup();
      await expect(
        s.service.createHotelRunnerCode(actor, HOTEL, {
          environment: 'production',
        }),
      ).rejects.toBeInstanceOf(NotFoundException);
    });
  });
});
