import {
  BadGatewayException,
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { makeFakeSupabase, type Row } from '../../../test/fake-supabase';
import { hrPushBody, hrReservation } from '../../../test/hotelrunner-fixtures';
import { WebhookIngestionService } from '../webhook-ingestion.service';
import { ProviderRegistryService } from '../provider-registry';
import { IntegrationsReadService } from '../integrations-read.service';
import {
  HotelRunnerStoreService,
  presentedStoreKey,
} from './hotelrunner-store.service';
import { HotelRunnerApiError } from './hotelrunner.client';
import {
  generateStoreCode,
  normalizeStoreCode,
  storeSecretRefFor,
  STORE_CODE_RE,
} from './store-code';
import {
  runCreateHotelRunnerCode,
  validateCodeInput,
  type CodeDeps,
} from '../../../scripts/create-hotelrunner-code.core';

const STORE_KEY = 'k'.repeat(40);
const CODE = 'GG-ABCD-EF23';
const ACT_ID = '0f8fad5b-d9cb-469f-a165-70867728950e';

function activation(over: Row = {}): Row {
  return {
    id: ACT_ID,
    hotel_id: 'hotel-1',
    code: CODE,
    environment: 'sandbox',
    product_code: 'GREENGOLD',
    status: 'issued',
    expires_at: null,
    contact_email: 'gm@otel.example',
    hr_id: null,
    integration_id: null,
    ...over,
  };
}

function makeStore(rows: Row[] = [activation()], rpcStatus = 'activated') {
  const fake = makeFakeSupabase(
    {
      hotelrunner_store_activations: rows,
      hotels: [{ id: 'hotel-1', name: 'Pilot Otel' }],
      hotel_integrations: [],
    },
    {
      rpc: {
        integration_secret_set: () => ({ data: 'vault-id', error: null }),
        hotelrunner_store_activate: () => ({
          data: { status: rpcStatus, integration_id: 'integ-1' },
          error: null,
        }),
      },
    },
  );
  const service = new HotelRunnerStoreService(fake as never);
  const roomsCalls: { token: string; hrId: string }[] = [];
  service.useClientFactory((creds) => ({
    listRooms: () => {
      roomsCalls.push(creds);
      return Promise.resolve([]);
    },
  }));
  return { fake, service, roomsCalls };
}

const credentials = (over: Row = {}) => ({
  hr_id: '777',
  token: 'store-token-value-123',
  uid: CODE,
  campaign_code: 'greengold-plan',
  ...over,
});

beforeEach(() => {
  process.env.HOTELRUNNER_STORE_KEY = STORE_KEY;
  delete process.env.HOTELRUNNER_STORE_CAMPAIGN_CODES;
});
afterAll(() => {
  delete process.env.HOTELRUNNER_STORE_KEY;
  delete process.env.HOTELRUNNER_STORE_CAMPAIGN_CODES;
});

describe('Store aktivasyon kodu', () => {
  it('üretilen kod biçime uyar ve karışan karakter içermez', () => {
    for (let i = 0; i < 200; i++) {
      const code = generateStoreCode();
      expect(code).toMatch(STORE_CODE_RE);
      expect(code.slice(3)).not.toMatch(/[01IO]/);
    }
  });

  it('elle girilen kod normalleşir', () => {
    expect(normalizeStoreCode(' gg-abcd-ef23 ')).toBe(CODE);
    expect(normalizeStoreCode('GGABCDEF23')).toBe(CODE);
    expect(normalizeStoreCode('GG-ABCD-EF2O')).toBeNull(); // O harfi yok
    expect(normalizeStoreCode('XX-ABCD-EF23')).toBeNull();
    expect(normalizeStoreCode(42)).toBeNull();
  });

  it('Vault referansı aktivasyona sabit ve geçerli biçimde', () => {
    const ref = storeSecretRefFor(ACT_ID);
    expect(ref).toBe('HR_STORE_0F8FAD5BD9CB469FA165');
    expect(ref).toMatch(/^[A-Z][A-Z0-9_]{2,63}$/);
  });
});

describe('Store uçlarının anahtarı', () => {
  it('anahtar tanımlı değilse ya da kısaysa uçlar kapalı (404)', () => {
    const { service } = makeStore();
    delete process.env.HOTELRUNNER_STORE_KEY;
    expect(() => service.authorize(STORE_KEY)).toThrow(NotFoundException);
    process.env.HOTELRUNNER_STORE_KEY = 'kisa';
    expect(() => service.authorize('kisa')).toThrow(NotFoundException);
  });

  it('yanlış anahtar 404, doğru anahtar geçer', () => {
    const { service } = makeStore();
    expect(() => service.authorize('x'.repeat(40))).toThrow(NotFoundException);
    expect(() => service.authorize(null)).toThrow(NotFoundException);
    expect(() => service.authorize(STORE_KEY)).not.toThrow();
  });

  it('anahtar başlıktan ya da yoldan okunur', () => {
    expect(presentedStoreKey({ authorization: `Bearer ${STORE_KEY}` })).toBe(
      STORE_KEY,
    );
    expect(presentedStoreKey({ 'x-greengold-store-key': 'abc' })).toBe('abc');
    expect(presentedStoreKey({}, 'yol')).toBe('yol');
    expect(presentedStoreKey({ authorization: 'Basic xyz' })).toBeNull();
  });
});

describe('GET eligibility', () => {
  it('geçerli kod -> eligible 1, otel adı ve iletişim e-postası', async () => {
    const { service, fake } = makeStore();
    const res = await service.eligibility({
      uid: 'gg-abcd-ef23',
      campaign_code: 'greengold-plan',
    });
    expect(res).toEqual({
      property_name: 'Pilot Otel',
      campaign_code: 'greengold-plan',
      uid: CODE,
      eligible: 1,
      contact_email: 'gm@otel.example',
    });
    expect(
      fake.dataset.hotelrunner_store_activations?.[0].last_checked_at,
    ).toBeTruthy();
  });

  it.each([
    ['bilinmeyen kod', [activation()], { uid: 'GG-ZZZZ-ZZZZ' }],
    ['bozuk kod', [activation()], { uid: 'merhaba' }],
    ['iptal edilmiş', [activation({ status: 'revoked' })], { uid: CODE }],
    [
      'süresi dolmuş',
      [activation({ expires_at: '2020-01-01T00:00:00Z' })],
      { uid: CODE },
    ],
  ])('%s -> eligible 0, otel bilgisi sızmaz', async (_n, rows, query) => {
    const { service } = makeStore(rows);
    const res = await service.eligibility(query);
    expect(res.eligible).toBe(0);
    if (_n !== 'iptal edilmiş' && _n !== 'süresi dolmuş') {
      expect(res.property_name).toBeNull();
      expect(res.contact_email).toBeNull();
    }
  });

  it('izinli plan listesi varsa başka plan kodu uygun değil', async () => {
    process.env.HOTELRUNNER_STORE_CAMPAIGN_CODES = 'gg-monthly, gg-yearly';
    const { service } = makeStore();
    expect(
      (await service.eligibility({ uid: CODE, campaign_code: 'other' }))
        .eligible,
    ).toBe(0);
    expect(
      (await service.eligibility({ uid: CODE, campaign_code: 'gg-yearly' }))
        .eligible,
    ).toBe(1);
  });

  it('yenileme: aktive edilmiş kod uygun kalır; entegrasyon askıdaysa değil', async () => {
    const active = makeStore([
      activation({ status: 'activated', hr_id: '777', integration_id: 'i1' }),
    ]);
    active.fake.dataset.hotel_integrations = [{ id: 'i1', status: 'active' }];
    expect((await active.service.eligibility({ uid: CODE })).eligible).toBe(1);

    const suspended = makeStore([
      activation({ status: 'activated', hr_id: '777', integration_id: 'i1' }),
    ]);
    suspended.fake.dataset.hotel_integrations = [
      { id: 'i1', status: 'suspended' },
    ];
    expect((await suspended.service.eligibility({ uid: CODE })).eligible).toBe(
      0,
    );
  });
});

describe('POST credentials', () => {
  it("token doğrulanır, Vault'a yazılır, aktivasyon RPC'si çağrılır -> ok", async () => {
    const { service, fake, roomsCalls } = makeStore();
    await expect(service.receiveCredentials(credentials())).resolves.toEqual({
      status: 'ok',
    });
    expect(roomsCalls).toEqual([
      { token: 'store-token-value-123', hrId: '777' },
    ]);
    const [vault, activate] = fake.rpcCalls;
    expect(vault).toEqual({
      name: 'integration_secret_set',
      args: {
        p_ref: storeSecretRefFor(ACT_ID),
        p_secret: 'store-token-value-123',
      },
    });
    expect(activate.name).toBe('hotelrunner_store_activate');
    expect(activate.args).toEqual({
      p_code: CODE,
      p_hr_id: '777',
      p_campaign_code: 'greengold-plan',
      p_permissions: null,
      p_secret_ref: storeSecretRefFor(ACT_ID),
    });
    // Token hiçbir tabloya yazılmaz.
    expect(JSON.stringify(fake.dataset)).not.toContain('store-token-value');
  });

  it('permissions metin JSON ise ayrıştırılır', async () => {
    const { service, fake } = makeStore();
    await service.receiveCredentials(
      credentials({ permissions: '{"reservations":"read"}' }),
    );
    expect(fake.rpcCalls[1].args.p_permissions).toEqual({
      reservations: 'read',
    });
  });

  it('eksik alan -> 400, hiçbir çağrı yok', async () => {
    const { service, fake, roomsCalls } = makeStore();
    await expect(
      service.receiveCredentials(credentials({ token: '' })),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(roomsCalls).toHaveLength(0);
    expect(fake.rpcCalls).toHaveLength(0);
  });

  it("bilinmeyen kod -> 404; token HotelRunner'a sorulmaz ve saklanmaz", async () => {
    const { service, fake, roomsCalls } = makeStore();
    await expect(
      service.receiveCredentials(credentials({ uid: 'GG-ZZZZ-ZZZZ' })),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(roomsCalls).toHaveLength(0);
    expect(fake.rpcCalls).toHaveLength(0);
  });

  it('iptal edilmiş kod -> 403', async () => {
    const { service } = makeStore([activation({ status: 'revoked' })]);
    await expect(
      service.receiveCredentials(credentials()),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('kod başka bir tesise bağlıysa -> 409', async () => {
    const { service, fake } = makeStore([
      activation({ status: 'activated', hr_id: '999' }),
    ]);
    await expect(
      service.receiveCredentials(credentials()),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(fake.rpcCalls).toHaveLength(0);
  });

  it('aynı tesisin yeniden gönderimi (token yenileme) kabul edilir', async () => {
    const { service } = makeStore([
      activation({ status: 'activated', hr_id: '777' }),
    ]);
    await expect(service.receiveCredentials(credentials())).resolves.toEqual({
      status: 'ok',
    });
  });

  it("HotelRunner token'ı reddederse -> 400 invalid_token, saklanmaz", async () => {
    const { service, fake } = makeStore();
    service.useClientFactory(() => ({
      listRooms: () => Promise.reject(new HotelRunnerApiError(401)),
    }));
    await expect(
      service.receiveCredentials(credentials()),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(fake.rpcCalls).toHaveLength(0);
  });

  it('HotelRunner ulaşılamazsa -> 502, saklanmaz', async () => {
    const { service, fake } = makeStore();
    service.useClientFactory(() => ({
      listRooms: () => Promise.reject(new Error('ağ hatası')),
    }));
    await expect(
      service.receiveCredentials(credentials()),
    ).rejects.toBeInstanceOf(BadGatewayException);
    expect(fake.rpcCalls).toHaveLength(0);
  });

  it.each([
    ['hr_id_in_use', ConflictException],
    ['hr_id_mismatch', ConflictException],
    ['not_eligible', ForbiddenException],
  ])('RPC %s döndürürse uygun hata', async (status, type) => {
    const { service } = makeStore([activation()], status);
    await expect(
      service.receiveCredentials(credentials()),
    ).rejects.toBeInstanceOf(type);
  });

  it('izinli plan listesi dışındaki plan kodu -> 403', async () => {
    process.env.HOTELRUNNER_STORE_CAMPAIGN_CODES = 'gg-monthly';
    const { service, fake } = makeStore();
    await expect(
      service.receiveCredentials(credentials()),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(fake.rpcCalls).toHaveLength(0);
  });
});

describe('POST /integrations/hotelrunner/push (hr_id ile yönlendirme)', () => {
  const TOKEN_A = 'token-for-hotel-a';
  function integration(over: Row = {}): Row {
    return {
      id: 'integ-A',
      hotel_id: 'hotel-A',
      provider: 'hotelrunner',
      environment: 'sandbox',
      status: 'active',
      external_property_id: '777',
      product_code: 'GREENGOLD',
      secret_ref: 'HR_A_REF',
      previous_secret_ref: null,
      previous_secret_expires_at: null,
      webhook_routing_id: 'routing-A',
      ...over,
    };
  }
  function makeIngestion(rows: Row[]) {
    const fake = makeFakeSupabase(
      { hotel_integrations: rows },
      {
        rpc: {
          ingest_reservation_event: (args) => ({
            data: { status: args.p_delivery_status as string },
            error: null,
          }),
        },
      },
    );
    return {
      fake,
      service: new WebhookIngestionService(
        fake as never,
        new ProviderRegistryService(),
      ),
    };
  }
  const body = () =>
    hrPushBody([
      hrReservation({
        checkin_date: '2026-02-23',
        checkout_date: '2026-02-25',
        total_rooms: 1,
        rooms: [
          {
            nights: 2,
            extras: [
              { name: 'x', code: 'GREENGOLD', is_extra: true, total: 1.5 },
            ],
          },
        ],
      }),
    ]);

  beforeAll(() => {
    process.env.INTEGRATION_SECRET_HR_A_REF = TOKEN_A;
    process.env.INTEGRATION_SECRET_HR_B_REF = 'token-for-hotel-b';
  });
  afterAll(() => {
    delete process.env.INTEGRATION_SECRET_HR_A_REF;
    delete process.env.INTEGRATION_SECRET_HR_B_REF;
  });

  it('token ile doğrulanan tek entegrasyona uygulanır; konaklama RPC yamasında', async () => {
    const { service, fake } = makeIngestion([integration()]);
    await service.ingestHotelRunnerPush(
      body(),
      {},
      { token: TOKEN_A, hr_id: '777' },
    );
    const call = fake.rpcCalls.find(
      (c) => c.name === 'ingest_reservation_event',
    );
    expect(call?.args.p_integration_id).toBe('integ-A');
    expect(call?.args.p_reservation_patch).toEqual(
      expect.objectContaining({
        arrival_date: '2026-02-23',
        departure_date: '2026-02-25',
        nights: 2,
        room_count: 1,
        room_nights: 2,
      }),
    );
    expect(
      (call?.args.p_normalized_snapshot as { stay?: unknown }).stay,
    ).toEqual(expect.objectContaining({ room_nights: 2 }));
  });

  it('aynı hr_id iki otelde (ör. sandbox+production): token hangisini doğrularsa o', async () => {
    const { service, fake } = makeIngestion([
      integration(),
      integration({
        id: 'integ-B',
        hotel_id: 'hotel-B',
        secret_ref: 'HR_B_REF',
        environment: 'sandbox',
      }),
    ]);
    await service.ingestHotelRunnerPush(
      body(),
      {},
      { token: 'token-for-hotel-b', hr_id: '777' },
    );
    expect(fake.rpcCalls[0].args.p_integration_id).toBe('integ-B');
  });

  it('yanlış token -> 401, domain yazımı yok, audit tek adaya yazılır', async () => {
    const { service, fake } = makeIngestion([integration()]);
    await expect(
      service.ingestHotelRunnerPush(
        body(),
        {},
        { token: 'yanlis-token-degeri', hr_id: '777' },
      ),
    ).rejects.toBeInstanceOf(UnauthorizedException);
    expect(fake.rpcCalls).toHaveLength(0);
    expect(fake.dataset.integration_deliveries?.[0].processing_status).toBe(
      'rejected_bad_signature',
    );
  });

  it('bilinmeyen hr_id ya da eksik token -> 404', async () => {
    const { service } = makeIngestion([integration()]);
    await expect(
      service.ingestHotelRunnerPush(body(), {}, { token: TOKEN_A, hr_id: '1' }),
    ).rejects.toBeInstanceOf(NotFoundException);
    await expect(
      service.ingestHotelRunnerPush(body(), {}, { hr_id: '777' }),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it('pasif entegrasyon dikkate alınmaz', async () => {
    const { service } = makeIngestion([integration({ status: 'pending' })]);
    await expect(
      service.ingestHotelRunnerPush(
        body(),
        {},
        { token: TOKEN_A, hr_id: '777' },
      ),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it('aynı token iki entegrasyonu doğrularsa belirsizlik -> 409', async () => {
    process.env.INTEGRATION_SECRET_HR_B_REF = TOKEN_A;
    const { service, fake } = makeIngestion([
      integration(),
      integration({
        id: 'integ-B',
        hotel_id: 'hotel-B',
        secret_ref: 'HR_B_REF',
      }),
    ]);
    await expect(
      service.ingestHotelRunnerPush(
        body(),
        {},
        { token: TOKEN_A, hr_id: '777' },
      ),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(fake.rpcCalls).toHaveLength(0);
    process.env.INTEGRATION_SECRET_HR_B_REF = 'token-for-hotel-b';
  });
});

describe('Panel okuma — konaklama ve karbon ayak izi', () => {
  it('rezervasyon başına kg CO₂e = oda-gece × otelin katsayısı', async () => {
    const now = new Date().toISOString();
    const fake = makeFakeSupabase({
      hotels: [
        {
          id: 'hotel-1',
          timezone: 'Europe/Istanbul',
          estimated_co2_per_night_kg: 0.686982,
        },
      ],
      reservations: [
        {
          id: 'r1',
          hotel_id: 'hotel-1',
          provider_reservation_id: 'R1',
          booking_status: 'confirmed',
          arrival_date: '2026-02-23',
          departure_date: '2026-02-25',
          nights: 2,
          room_count: 3,
          room_nights: 6,
          updated_at: now,
        },
        {
          id: 'r2',
          hotel_id: 'hotel-1',
          provider_reservation_id: 'R2',
          booking_status: 'confirmed',
          updated_at: now,
        },
      ],
      contributions: [],
    });
    const read = new IntegrationsReadService(fake as never);
    const page = await read.getReservations('hotel-1', { range: 'month' });
    const r1 = page.items.find((i) => i.id === 'r1');
    const r2 = page.items.find((i) => i.id === 'r2');
    expect(r1).toEqual(
      expect.objectContaining({ nights: 2, room_count: 3, room_nights: 6 }),
    );
    expect(r1?.co2e_kg).toBe(4.12);
    expect(r2).toEqual(
      expect.objectContaining({ room_nights: null, co2e_kg: null }),
    );
  });

  it('Store kodu durumu: iptal edilenler hariç', async () => {
    const fake = makeFakeSupabase({
      hotelrunner_store_activations: [
        activation({ status: 'revoked', code: 'GG-AAAA-AAAA' }),
        activation({ hotel_id: 'hotel-1' }),
        activation({ hotel_id: 'hotel-2', code: 'GG-BBBB-BBBB' }),
      ],
    });
    const read = new IntegrationsReadService(fake as never);
    const res = await read.getHotelRunnerStoreStatus('hotel-1');
    expect(res.available).toBe(true);
    expect(res.activations.map((a) => a.code)).toEqual([CODE]);
  });
});

describe('create-hotelrunner-code script çekirdeği', () => {
  function deps(live: Awaited<ReturnType<CodeDeps['findLiveCode']>> = null) {
    const inserted: Row[] = [];
    const revoked: string[] = [];
    const d: CodeDeps = {
      findHotelByExactKey: (key) =>
        Promise.resolve(
          key === 'HTL-PILOT' ? { id: 'h1', name: 'Pilot' } : null,
        ),
      findLiveCode: () => Promise.resolve(live),
      insertCode: (row) => {
        inserted.push(row);
        return Promise.resolve({ inserted: true });
      },
      revokeCode: (id) => {
        revoked.push(id);
        return Promise.resolve();
      },
    };
    return { d, inserted, revoked };
  }

  it('doğrulama: varsayılan sandbox + GREENGOLD; hatalı girişler reddedilir', () => {
    expect(validateCodeInput({ hotelKey: 'HTL-PILOT' })).toEqual(
      expect.objectContaining({
        environment: 'sandbox',
        productCode: 'GREENGOLD',
        contactEmail: null,
        expiresDays: null,
      }),
    );
    expect(() => validateCodeInput({})).toThrow();
    expect(() =>
      validateCodeInput({ hotelKey: 'x', environment: 'staging' }),
    ).toThrow();
    expect(() =>
      validateCodeInput({ hotelKey: 'x', contactEmail: 'gecersiz' }),
    ).toThrow();
    expect(() =>
      validateCodeInput({ hotelKey: 'x', expiresDays: '0' }),
    ).toThrow();
  });

  it('yeni kod üretir ve kaydeder; son geçerlilik tarihi hesaplanır', async () => {
    const { d, inserted } = deps();
    const res = await runCreateHotelRunnerCode(
      validateCodeInput({ hotelKey: 'HTL-PILOT', expiresDays: '30' }),
      d,
      {
        dryRun: false,
        now: new Date('2026-12-18T00:00:00Z'),
        generate: () => CODE,
      },
    );
    expect(res).toEqual({
      kind: 'created',
      hotel: { id: 'h1', name: 'Pilot' },
      code: CODE,
      expiresAt: '2027-01-17T00:00:00.000Z',
    });
    expect(inserted[0]).toEqual(
      expect.objectContaining({ hotel_id: 'h1', code: CODE }),
    );
  });

  it('geçerli kod varsa yenisini üretmez', async () => {
    const { d, inserted } = deps({
      id: 'a1',
      code: CODE,
      status: 'issued',
      hrId: null,
    });
    const res = await runCreateHotelRunnerCode(
      validateCodeInput({ hotelKey: 'HTL-PILOT' }),
      d,
    );
    expect(res.kind).toBe('existing');
    expect(inserted).toHaveLength(0);
  });

  it('--dry-run hiçbir şey yazmaz; --revoke iptal eder', async () => {
    const dry = deps();
    await runCreateHotelRunnerCode(
      validateCodeInput({ hotelKey: 'HTL-PILOT' }),
      dry.d,
      { dryRun: true },
    );
    expect(dry.inserted).toHaveLength(0);

    const live = deps({ id: 'a1', code: CODE, status: 'issued', hrId: null });
    const res = await runCreateHotelRunnerCode(
      validateCodeInput({ hotelKey: 'HTL-PILOT', revoke: true }),
      live.d,
    );
    expect(res.kind).toBe('revoked');
    expect(live.revoked).toEqual(['a1']);
  });

  it('otel bulunamazsa hata', async () => {
    const { d } = deps();
    await expect(
      runCreateHotelRunnerCode(validateCodeInput({ hotelKey: 'YOK' }), d),
    ).rejects.toThrow('Otel bulunamadı');
  });
});
