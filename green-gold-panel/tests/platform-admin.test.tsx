import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';

// --- Oturum taklidi (Server Action'lar ve sayfa için) -----------------------
const auth = {
  user: { id: 'u-1' } as { id: string } | null,
  session: { access_token: 'TOKEN' } as { access_token: string } | null,
};
vi.mock('../lib/supabase/server', () => ({
  createClient: async () => ({
    auth: {
      getUser: async () => ({ data: { user: auth.user } }),
      getSession: async () => ({ data: { session: auth.session } }),
    },
  }),
}));
const revalidatePath = vi.fn();
vi.mock('next/cache', () => ({ revalidatePath: (p: string) => revalidatePath(p) }));
vi.mock('next/navigation', async (orig) => ({
  ...(await orig<typeof import('next/navigation')>()),
  notFound: () => {
    throw new Error('NEXT_NOT_FOUND');
  },
  redirect: (to: string) => {
    throw new Error(`NEXT_REDIRECT:${to}`);
  },
  usePathname: () => '/yonetim/oteller',
}));

import {
  adminRequest,
  getPlatformAdminStatus,
  type PlatformHotel,
} from '../lib/admin-api';
import {
  adminErrorText,
  availableStatusActions,
  hasValidOrigin,
  parseCodeForm,
  parseCreateHotelForm,
} from '../lib/panel/admin-hotels';
import {
  createCodeAction,
  createHotelAction,
  revokeCodeAction,
  setHotelStatusAction,
} from '../app/yonetim/oteller/actions';
import PlatformHotelsPage from '../app/yonetim/oteller/page';
import { PlatformHotelsView } from '../app/components/panel/PlatformHotelsView';

const HOTEL = '33333333-3333-4333-8333-333333333333';
const IDLE = { status: 'idle' as const, message: '' };

const ok = (data: unknown) =>
  new Response(JSON.stringify({ success: true, data, error: null }));
const fail = (status: number, code: string, message = 'API iletisi') =>
  new Response(JSON.stringify({ success: false, data: null, error: { code, message } }), {
    status,
  });

type Call = { url: string; method: string; auth: string | null; body: unknown };
function stubFetch(handler: (url: string, method: string) => Response) {
  const calls: Call[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init: RequestInit = {}) => {
      const method = init.method ?? 'GET';
      calls.push({
        url,
        method,
        auth: (init.headers as Record<string, string> | undefined)?.Authorization ?? null,
        body: init.body ? JSON.parse(String(init.body)) : undefined,
      });
      return handler(url, method);
    }),
  );
  return calls;
}

function fd(entries: Record<string, string>) {
  const f = new FormData();
  for (const [k, v] of Object.entries(entries)) f.set(k, v);
  return f;
}

function hotel(over: Partial<PlatformHotel> = {}): PlatformHotel {
  return {
    id: HOTEL,
    name: 'Deniz Otel',
    hotel_code: 'HTL-AAAA0001',
    city: 'İzmir',
    status: 'pending',
    hotel_type: 'city',
    timezone: 'Europe/Istanbul',
    public_widget_key: 'wk-1',
    allowed_origins: [],
    created_at: '2026-12-01T00:00:00Z',
    managers: [{ email: 'yonetici@deniz.com', role: 'otel_yoneticisi' }],
    hotelrunner_codes: [],
    ...over,
  };
}

beforeEach(() => {
  auth.user = { id: 'u-1' };
  auth.session = { access_token: 'TOKEN' };
  revalidatePath.mockClear();
});
afterEach(() => {
  vi.unstubAllGlobals();
});

describe('admin-hotels yardımcıları', () => {
  it('origin kuralı API ile aynı (yol/sorgu yok, http/https)', () => {
    expect(hasValidOrigin(['https://deniz.com'])).toBe(true);
    expect(hasValidOrigin(['https://deniz.com/rezervasyon'])).toBe(false);
    expect(hasValidOrigin(['ftp://deniz.com', ''])).toBe(false);
    expect(hasValidOrigin([])).toBe(false);
  });

  it('durum düğmeleri: origin yoksa aktivasyon pasif; aktif otel askıya alınabilir', () => {
    expect(availableStatusActions({ status: 'pending', allowed_origins: [] })).toEqual({
      activate: true,
      activateBlocked: true,
      suspend: true,
    });
    expect(availableStatusActions({ status: 'active', allowed_origins: ['https://a.com'] })).toEqual({
      activate: false,
      activateBlocked: false,
      suspend: true,
    });
    expect(availableStatusActions({ status: 'suspended', allowed_origins: ['https://a.com'] })).toMatchObject({
      activate: true,
      activateBlocked: false,
      suspend: false,
    });
  });

  it('otel formu: zorunlular, e-posta küçük harf, boş isteğe bağlılar gönderilmez', () => {
    expect(parseCreateHotelForm(fd({ name: '', admin_email: 'a@b.co' }), 'tr').error).toMatch(/Otel adı/);
    expect(parseCreateHotelForm(fd({ name: 'X', admin_email: 'yok' }), 'en').error).toMatch(/email/);
    expect(
      parseCreateHotelForm(fd({ name: ' X ', admin_email: 'A@B.co', city: '', hotel_type: 'resort' }), 'tr').value,
    ).toEqual({ name: 'X', admin_email: 'a@b.co', hotel_type: 'resort' });
    expect(parseCreateHotelForm(fd({ name: 'X', admin_email: 'a@b.co', hotel_type: 'x' }), 'tr').error).toBeTruthy();
  });

  it('kod formu: ortam allowlist, gün 1–365', () => {
    expect(parseCodeForm(fd({ environment: 'staging' }), 'tr').error).toBeTruthy();
    expect(parseCodeForm(fd({ environment: 'production', expires_days: '0' }), 'tr').error).toBeTruthy();
    expect(parseCodeForm(fd({ environment: 'sandbox', expires_days: '90' }), 'tr').value).toEqual({
      environment: 'sandbox',
      expires_days: 90,
    });
  });

  it('hata kodları iki dilli; bilinmeyen kod EN panelde Türkçe sızdırmaz', () => {
    expect(adminErrorText('hotel_no_valid_origin', null, 'en')).toMatch(/allowed domain/);
    expect(adminErrorText('weird', 'Türkçe ileti', 'tr')).toBe('Türkçe ileti');
    expect(adminErrorText('weird', 'Türkçe ileti', 'en')).toBe('The action could not be completed.');
  });
});

describe('admin-api', () => {
  it('Bearer token gönderir; hata kodunu korur', async () => {
    const calls = stubFetch(() => fail(403, 'platform_admin_required'));
    const r = await adminRequest('GET', '/admin/hotels', 'TOKEN', 'tr');
    expect(calls[0].auth).toBe('Bearer TOKEN');
    expect(r).toMatchObject({ data: null, code: 'platform_admin_required', status: 403 });
  });

  it('getPlatformAdminStatus: 200 → true, 403/401 → false, ulaşılamazsa null (yetki varsayılmaz)', async () => {
    stubFetch(() => ok({ is_platform_admin: true }));
    expect(await getPlatformAdminStatus('T', 'tr')).toBe(true);
    stubFetch(() => fail(403, 'platform_admin_required'));
    expect(await getPlatformAdminStatus('T', 'tr')).toBe(false);
    stubFetch(() => fail(401, 'unauthorized'));
    expect(await getPlatformAdminStatus('T', 'tr')).toBe(false);
    vi.stubGlobal('fetch', vi.fn(async () => { throw new Error('down'); }));
    expect(await getPlatformAdminStatus('T', 'tr')).toBeNull();
    stubFetch(() => fail(503, 'platform_admin_check_unavailable'));
    expect(await getPlatformAdminStatus('T', 'tr')).toBeNull();
  });
});

describe('/yonetim/oteller sayfası (sunucu tarafı erişim)', () => {
  it('platform yöneticisi değilse 404 — otel listesi hiç istenmez', async () => {
    const calls = stubFetch((url) =>
      url.endsWith('/admin/me') ? fail(403, 'platform_admin_required') : ok([]),
    );
    await expect(PlatformHotelsPage()).rejects.toThrow('NEXT_NOT_FOUND');
    expect(calls.map((c) => c.url.replace(/^.*\/admin/, '/admin'))).toEqual(['/admin/me']);
  });

  it('oturum yoksa giriş sayfasına', async () => {
    auth.user = null;
    stubFetch(() => ok({ is_platform_admin: true }));
    await expect(PlatformHotelsPage()).rejects.toThrow('NEXT_REDIRECT:/login');
  });

  it('API ulaşılamazsa veri/form çizilmez, uyarı gösterilir', async () => {
    const calls = stubFetch(() => fail(503, 'platform_admin_check_unavailable'));
    await PlatformHotelsPage();
    // Yalnız yetki sorgusu yapıldı; otel listesi istenmedi.
    expect(calls.map((c) => c.url.replace(/^.*\/admin/, '/admin'))).toEqual(['/admin/me']);
  });
});

describe('Server Action’lar', () => {
  it('oturum yoksa API çağrılmaz', async () => {
    auth.user = null;
    const calls = stubFetch(() => ok({}));
    const r = await createHotelAction(IDLE, fd({ name: 'X', admin_email: 'a@b.co' }));
    expect(r.status).toBe('error');
    expect(calls).toEqual([]);
  });

  it('geçersiz otel id / ortam → API çağrılmaz', async () => {
    const calls = stubFetch(() => ok({}));
    expect((await setHotelStatusAction('../hotels', 'activate', IDLE, new FormData())).status).toBe('error');
    expect((await revokeCodeAction(HOTEL, 'staging', IDLE, new FormData())).status).toBe('error');
    expect((await createCodeAction('nope', IDLE, fd({ environment: 'sandbox' }))).status).toBe('error');
    expect(calls).toEqual([]);
  });

  it('otel oluşturur: yalnız beyaz listedeki alanlar gider, sayfa yenilenir', async () => {
    const calls = stubFetch(() =>
      ok({ hotel_id: HOTEL, hotel_code: 'HTL-1', public_widget_key: 'k', status: 'pending', invite_sent: true }),
    );
    const f = fd({ name: 'Yeni', admin_email: 'Y@Yeni.com', role: 'platform_admin', hotel_id: 'x' });
    const r = await createHotelAction(IDLE, f);
    expect(r.status).toBe('success');
    expect(calls[0]).toMatchObject({ method: 'POST', auth: 'Bearer TOKEN' });
    expect(calls[0].body).toEqual({ name: 'Yeni', admin_email: 'y@yeni.com' });
    expect(revalidatePath).toHaveBeenCalledWith('/yonetim/oteller');
  });

  it('API reddederse (ör. yetkisiz) iletiyi gösterir, sayfayı yenilemez', async () => {
    stubFetch(() => fail(403, 'platform_admin_required'));
    const r = await setHotelStatusAction(HOTEL, 'suspend', IDLE, new FormData());
    expect(r).toEqual({ status: 'error', message: adminErrorText('platform_admin_required', null, 'tr') });
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it('kod üretir ve kodu yalnız yanıtta gösterir', async () => {
    const calls = stubFetch(() =>
      ok({ result: 'created', code: 'GG-AAAA-BBBB', environment: 'sandbox', expires_at: null }),
    );
    const r = await createCodeAction(HOTEL, IDLE, fd({ environment: 'sandbox', contact_email: '' }));
    expect(r).toMatchObject({ status: 'success', code: 'GG-AAAA-BBBB' });
    expect(calls[0].url).toMatch(new RegExp(`/admin/hotels/${HOTEL}/hotelrunner-codes$`));
    expect(calls[0].body).toEqual({ environment: 'sandbox' });
  });
});

describe('PlatformHotelsView', () => {
  it('TR: otel kartı, yönetici, origin uyarısı; EN başlıklar', () => {
    const html = renderToStaticMarkup(
      <PlatformHotelsView hotels={[hotel()]} loadError={null} locale="tr" />,
    );
    expect(html).toContain('Deniz Otel');
    expect(html).toContain('yonetici@deniz.com');
    expect(html).toContain('Beklemede');
    expect(html).toContain('en az bir geçerli izinli alan adı');
    const en = renderToStaticMarkup(<PlatformHotelsView hotels={[]} loadError={null} locale="en" />);
    expect(en).toContain('Add a new hotel');
    expect(en).toContain('No hotels yet');
  });
});
