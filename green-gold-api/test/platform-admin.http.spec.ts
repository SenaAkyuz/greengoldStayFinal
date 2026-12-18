import type { Server } from 'http';
import { INestApplication, Logger } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/bootstrap';
import { SupabaseService } from '../src/supabase/supabase.service';
import { makeFakeSupabase } from './fake-supabase';

const ADMIN = '11111111-1111-4111-8111-111111111111';
const MANAGER = '22222222-2222-4222-8222-222222222222';
const HOTEL = '33333333-3333-4333-8333-333333333333';

interface Envelope {
  success: boolean;
  data: unknown;
  error: { code: string; message: string } | null;
}

/**
 * /admin/* uçlarını GERÇEK Nest boru hattı üzerinden (global AuthGuard,
 * DemoReadOnlyGuard, ValidationPipe, zarf, filtre) sınar. Supabase sahte.
 */
describe('Platform yöneticisi uçları — HTTP', () => {
  let app: INestApplication;
  const fake = makeFakeSupabase({
    hotels: [
      {
        id: HOTEL,
        name: 'Deniz Otel',
        hotel_code: 'HTL-AAAA0001',
        status: 'pending',
        public_widget_key: 'wk-1',
        allowed_origins: [],
        created_at: '2026-12-01T00:00:00Z',
      },
    ],
    users: [
      {
        hotel_id: HOTEL,
        auth_user_id: MANAGER,
        email: 'yonetici@deniz.com',
        role: 'otel_yoneticisi',
      },
    ],
    platform_admins: [{ auth_user_id: ADMIN }],
    platform_audit_log: [],
    hotelrunner_store_activations: [],
  });
  fake.getUserFromToken = (token: string) =>
    Promise.resolve({
      data: {
        user:
          token === 'admin-token'
            ? { id: ADMIN }
            : token === 'manager-token'
              ? { id: MANAGER }
              : null,
      },
      error: null,
    });

  beforeAll(async () => {
    jest.spyOn(Logger.prototype, 'warn').mockImplementation();
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(SupabaseService)
      .useValue(fake)
      .compile();
    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();
  });

  afterAll(async () => {
    await app?.close();
  });

  const server = () => app.getHttpServer() as Server;
  const env = (res: { body: unknown }) => res.body as Envelope;
  const as = (token: string) => ({ Authorization: `Bearer ${token}` });

  it('token yoksa 401', async () => {
    const res = await request(server()).get('/admin/me');
    expect(res.status).toBe(401);
  });

  it('otel yöneticisi → 403 platform_admin_required ve denetimde access.denied', async () => {
    const res = await request(server())
      .get('/admin/hotels')
      .set(as('manager-token'));
    expect(res.status).toBe(403);
    expect(env(res).error?.code).toBe('platform_admin_required');
    expect(fake.dataset.platform_audit_log).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          actor_auth_user_id: MANAGER,
          action: 'access.denied',
        }),
      ]),
    );
  });

  it('otel yöneticisi yazma ucunda da 403 (otel durumu değişmez)', async () => {
    const res = await request(server())
      .post(`/admin/hotels/${HOTEL}/suspend`)
      .set(as('manager-token'));
    expect(res.status).toBe(403);
    expect(fake.dataset.hotels![0].status).toBe('pending');
  });

  it('platform yöneticisi: /admin/me ve otel listesi', async () => {
    const me = await request(server()).get('/admin/me').set(as('admin-token'));
    expect(me.status).toBe(200);
    expect(env(me).data).toEqual({ is_platform_admin: true });

    const list = await request(server())
      .get('/admin/hotels')
      .set(as('admin-token'));
    expect(list.status).toBe(200);
    expect(env(list).data).toEqual([
      expect.objectContaining({
        id: HOTEL,
        name: 'Deniz Otel',
        managers: [{ email: 'yonetici@deniz.com', role: 'otel_yoneticisi' }],
      }),
    ]);
  });

  it('otel id UUID değilse 400; gövdede beklenmeyen alan (ör. role) 400', async () => {
    const bad = await request(server())
      .post('/admin/hotels/abc/activate')
      .set(as('admin-token'));
    expect(bad.status).toBe(400);

    const extra = await request(server())
      .post('/admin/hotels')
      .set(as('admin-token'))
      .send({ name: 'X', admin_email: 'x@x.com', role: 'platform_admin' });
    expect(extra.status).toBe(400);
  });

  it('platform yöneticisinin otel (tenant) verisine erişimi yok: /dashboard/hotel → 401', async () => {
    const res = await request(server())
      .get('/dashboard/hotel')
      .set(as('admin-token'));
    expect(res.status).toBe(401);
  });

  it('geçerli origin olmadan aktivasyon 409 hotel_no_valid_origin', async () => {
    const res = await request(server())
      .post(`/admin/hotels/${HOTEL}/activate`)
      .set(as('admin-token'));
    expect(res.status).toBe(409);
    expect(env(res).error?.code).toBe('hotel_no_valid_origin');
    expect(fake.dataset.hotels![0].status).toBe('pending');
  });
});
