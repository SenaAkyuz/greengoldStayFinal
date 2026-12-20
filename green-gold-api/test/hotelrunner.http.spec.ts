import type { Server } from 'http';
import { INestApplication, Logger } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/bootstrap';
import { HotelRunnerStoreService } from '../src/integrations/hotelrunner/hotelrunner-store.service';
import { SupabaseService } from '../src/supabase/supabase.service';
import { makeFakeSupabase } from './fake-supabase';
import { hrReservation } from './hotelrunner-fixtures';

const TOKEN = 'hr-sandbox-token';
const SECRET_REF = 'HR_HTTP_REF';
const STORE_KEY = 's'.repeat(40);
const CODE = 'GG-ABCD-EFGH';
const QUERY = `?token=${TOKEN}&hr_id=12345`;
const PUSH = `/integrations/hotelrunner/push${QUERY}`;
const ROUTED_PUSH = `/integrations/webhooks/hotelrunner/routing-HR${QUERY}`;

/**
 * HotelRunner'ın çağırdığı uçlar GERÇEK Nest boru hattından (body parser,
 * interceptor, filtre) geçer; beklenen cevaplar HotelRunner dokümanındandır:
 * https://developers.hotelrunner.com/custom-apps/rest-api/reservations/realtime-push
 * https://developers.hotelrunner.com/3rd-party-account-verification/hotelrunner-requests
 */
describe('HotelRunner uçları — HTTP sözleşmesi', () => {
  let app: INestApplication;
  const env = { ...process.env };
  const fake = makeFakeSupabase(
    {
      hotels: [{ id: 'hotel-HR', name: 'Deniz Otel' }],
      hotel_integrations: [
        {
          id: 'integ-HR',
          hotel_id: 'hotel-HR',
          provider: 'hotelrunner',
          environment: 'sandbox',
          status: 'active',
          external_property_id: '12345',
          product_code: 'GREENGOLD',
          secret_ref: SECRET_REF,
          previous_secret_ref: null,
          previous_secret_expires_at: null,
          webhook_routing_id: 'routing-HR',
        },
      ],
      hotelrunner_store_activations: [
        {
          id: '44444444-4444-4444-8444-444444444444',
          hotel_id: 'hotel-HR',
          code: CODE,
          status: 'issued',
          expires_at: null,
          contact_email: 'otel@example.com',
          hr_id: null,
          integration_id: null,
        },
      ],
    },
    {
      rpc: {
        ingest_reservation_event: () => ({
          data: { status: 'processed' },
          error: null,
        }),
        integration_secret_set: () => ({ data: null, error: null }),
        hotelrunner_store_activate: () => ({
          data: { status: 'activated' },
          error: null,
        }),
      },
    },
  );

  beforeAll(async () => {
    jest.spyOn(Logger.prototype, 'warn').mockImplementation();
    process.env[`INTEGRATION_SECRET_${SECRET_REF}`] = TOKEN;
    process.env.HOTELRUNNER_STORE_KEY = STORE_KEY;
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(SupabaseService)
      .useValue(fake)
      .compile();
    app = moduleRef.createNestApplication({ rawBody: true });
    configureApp(app);
    await app.init();
    app
      .get(HotelRunnerStoreService)
      .useClientFactory(() => ({ listRooms: () => Promise.resolve([]) }));
  });

  afterAll(async () => {
    await app?.close();
    process.env = env;
  });

  beforeEach(() => {
    fake.rpcCalls.length = 0;
  });

  const server = () => app.getHttpServer() as Server;
  const payload = (over: Record<string, unknown> = {}) =>
    JSON.stringify({ reservations: [hrReservation(over)] });
  const amounts = () =>
    fake.rpcCalls
      .filter((c) => c.name === 'ingest_reservation_event')
      .map(
        (c) =>
          (c.args.p_contribution_patch as { amount_minor: number })
            .amount_minor,
      );

  it.each([
    ['tek adres', PUSH],
    ['routing id’li adres', ROUTED_PUSH],
  ])('%s: form gövdesi -> 200 ve zarfsız { status: ok }', async (_n, url) => {
    const res = await request(server())
      .post(url)
      .type('form')
      .send({ data: payload() });
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ status: 'ok' });
    expect(amounts()).toEqual([3750]);
  });

  it.each([
    ['tek adres', PUSH],
    ['routing id’li adres', ROUTED_PUSH],
  ])('%s: multipart gövde (FormData) de işlenir', async (_n, url) => {
    const res = await request(server())
      .post(url)
      .field('data', payload({ guest: 'Çağrı Öz' }));
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ status: 'ok' });
    expect(amounts()).toEqual([3750]);
  });

  it('100 KB üstü bildirim iki biçimde de işlenir', async () => {
    const data = payload({ note: 'x'.repeat(300 * 1024) });
    const form = await request(server()).post(PUSH).type('form').send({ data });
    const multipart = await request(server()).post(PUSH).field('data', data);
    expect([form.status, multipart.status]).toEqual([200, 200]);
    expect(amounts()).toEqual([3750, 3750]);
  });

  it('1 MB üstü bildirim 413 alır (500 değil)', async () => {
    const res = await request(server())
      .post(PUSH)
      .type('form')
      .send({ data: 'x'.repeat(1024 * 1024 + 1) });
    expect(res.status).toBe(413);
    expect(fake.rpcCalls).toHaveLength(0);
  });

  it('bozuk multipart -> 400, yazım yok', async () => {
    const res = await request(server())
      .post(PUSH)
      .set('content-type', 'multipart/form-data')
      .send('data=1');
    expect(res.status).toBe(400);
    expect(fake.rpcCalls).toHaveLength(0);
  });

  it('yanlış token multipart ile de 401', async () => {
    const res = await request(server())
      .post('/integrations/hotelrunner/push?token=wrong-token&hr_id=12345')
      .field('data', payload());
    expect(res.status).toBe(401);
    expect(fake.rpcCalls).toHaveLength(0);
  });

  it('diğer uçların 100 KB sınırı değişmedi', async () => {
    const res = await request(server())
      .post('/widget/events')
      .type('form')
      .send({ data: 'x'.repeat(110 * 1024) });
    expect(res.status).toBe(413);
  });

  it('eligibility cevabı zarfsız ve dokümandaki alanlarla', async () => {
    const expected = {
      property_name: 'Deniz Otel',
      campaign_code: 'plan-monthly',
      uid: CODE,
      eligible: 1,
      contact_email: 'otel@example.com',
    };
    const params = `eligibility?uid=${CODE}&campaign_code=plan-monthly`;
    const header = await request(server())
      .get(`/integrations/hotelrunner/store/${params}`)
      .set('authorization', `Bearer ${STORE_KEY}`);
    const path = await request(server()).get(
      `/integrations/hotelrunner/store/${STORE_KEY}/${params}`,
    );
    expect(header.body).toEqual(expected);
    expect(path.body).toEqual(expected);
  });

  it('credentials cevabı zarfsız { status: ok }', async () => {
    const body = {
      hr_id: '777',
      token: 'property-token',
      uid: CODE,
      campaign_code: 'plan-monthly',
    };
    const header = await request(server())
      .post('/integrations/hotelrunner/store/credentials')
      .set('authorization', `Bearer ${STORE_KEY}`)
      .send(body);
    const path = await request(server())
      .post(`/integrations/hotelrunner/store/${STORE_KEY}/credentials`)
      .send(body);
    expect([header.status, path.status]).toEqual([200, 200]);
    expect(header.body).toEqual({ status: 'ok' });
    expect(path.body).toEqual({ status: 'ok' });
  });

  it('anahtarsız Store isteği 404 kalır', async () => {
    const res = await request(server()).get(
      `/integrations/hotelrunner/store/eligibility?uid=${CODE}`,
    );
    expect(res.status).toBe(404);
  });
});
