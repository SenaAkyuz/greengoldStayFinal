// Platform yöneticisi (Green Gold ekibi) uçları: GET/POST /admin/* (NestJS).
// YALNIZ sunucu tarafında, kullanıcının kendi Bearer token'ıyla çağrılır.
// Yetki kararı API'dedir (platform_admins tablosu); panel bu dosyada Supabase
// veritabanına HİÇ dokunmaz. Demo yönlendiricisi (lib/demo/router.ts) burada
// kullanılmaz: demo hesabı platform yöneticisi değildir, API 403 döner.

import type { Locale } from './i18n/locale';
import { adminErrorText } from './panel/admin-hotels';

const API_BASE_URL = process.env.API_BASE_URL ?? 'http://localhost:3000';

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

export interface PlatformHotel {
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

export interface CreatePlatformHotelInput {
  name: string;
  admin_email: string;
  admin_name?: string;
  city?: string;
  timezone?: string;
  hotel_type?: string;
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
  | { result: 'created'; code: string; environment: string; expires_at: string | null }
  | { result: 'existing'; code: string; environment: string; status: string }
  | { result: 'revoked'; code: string; environment: string }
  | { result: 'nothing_to_revoke'; environment: string };

export interface AdminResult<T> {
  data: T | null;
  error: string | null;
  /** API'nin sabit hata kodu (ör. 'platform_admin_required') ya da 'network'. */
  code: string | null;
  status: number;
}

interface Envelope<T> {
  success: boolean;
  data: T | null;
  error: { code: string; message: string } | null;
}

/** Tek giriş noktası; `fetchImpl` testte sahte fetch vermek için. */
export async function adminRequest<T>(
  method: 'GET' | 'POST',
  path: string,
  token: string,
  locale: Locale,
  body?: unknown,
  fetchImpl: typeof fetch = fetch,
): Promise<AdminResult<T>> {
  try {
    const res = await fetchImpl(`${API_BASE_URL}${path}`, {
      method,
      headers: {
        Authorization: `Bearer ${token}`,
        ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
      cache: 'no-store',
    });
    let json: Envelope<T> | null = null;
    try {
      json = (await res.json()) as Envelope<T>;
    } catch {
      json = null;
    }
    if (!res.ok || !json?.success || json.data === null) {
      const code =
        res.status === 429 ? 'http_429' : (json?.error?.code ?? `http_${res.status}`);
      return {
        data: null,
        code,
        status: res.status,
        error: adminErrorText(code, json?.error?.message ?? null, locale),
      };
    }
    return { data: json.data, error: null, code: null, status: res.status };
  } catch {
    return {
      data: null,
      code: 'network',
      status: 0,
      error: adminErrorText('network', null, locale),
    };
  }
}

/**
 * Bu oturum platform yöneticisi mi? true/false; API'ye ulaşılamazsa null
 * (yetki VARSAYILMAZ — çağıran sayfayı göstermez).
 */
export async function getPlatformAdminStatus(
  token: string,
  locale: Locale,
  fetchImpl: typeof fetch = fetch,
): Promise<boolean | null> {
  const r = await adminRequest<{ is_platform_admin: boolean }>(
    'GET',
    '/admin/me',
    token,
    locale,
    undefined,
    fetchImpl,
  );
  if (r.data) return r.data.is_platform_admin === true;
  if (r.status === 401 || r.status === 403) return false;
  return null;
}

export function listPlatformHotels(token: string, locale: Locale) {
  return adminRequest<PlatformHotel[]>('GET', '/admin/hotels', token, locale);
}

export function createPlatformHotel(
  token: string,
  locale: Locale,
  input: CreatePlatformHotelInput,
) {
  return adminRequest<CreatedPlatformHotel>('POST', '/admin/hotels', token, locale, input);
}

export function setPlatformHotelStatus(
  token: string,
  locale: Locale,
  hotelId: string,
  action: 'activate' | 'suspend',
) {
  return adminRequest<HotelStatusChange>(
    'POST',
    `/admin/hotels/${encodeURIComponent(hotelId)}/${action}`,
    token,
    locale,
    {},
  );
}

export function createPlatformHotelRunnerCode(
  token: string,
  locale: Locale,
  hotelId: string,
  input: { environment: 'sandbox' | 'production'; contact_email?: string; expires_days?: number },
) {
  return adminRequest<HotelRunnerCodeOutcome>(
    'POST',
    `/admin/hotels/${encodeURIComponent(hotelId)}/hotelrunner-codes`,
    token,
    locale,
    input,
  );
}

export function revokePlatformHotelRunnerCode(
  token: string,
  locale: Locale,
  hotelId: string,
  environment: 'sandbox' | 'production',
) {
  return adminRequest<HotelRunnerCodeOutcome>(
    'POST',
    `/admin/hotels/${encodeURIComponent(hotelId)}/hotelrunner-codes/revoke`,
    token,
    locale,
    { environment },
  );
}
