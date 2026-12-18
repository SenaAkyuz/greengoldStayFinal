/**
 * "Oteller" (platform yöneticisi) bölümünün saf yardımcıları — görünümden
 * bağımsız, test edilir. Asıl doğrulama ve yetki API'dedir; buradakiler
 * kullanıcıya erken ve anlaşılır geri bildirim içindir.
 */
import { tx, type Locale } from '../i18n/locale';

export const ENVIRONMENTS = ['sandbox', 'production'] as const;
export type CodeEnvironment = (typeof ENVIRONMENTS)[number];

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function isUuid(v: unknown): v is string {
  return typeof v === 'string' && UUID_RE.test(v);
}

export function isEnvironment(v: unknown): v is CodeEnvironment {
  return v === 'sandbox' || v === 'production';
}

/** API'deki activate-hotel kuralıyla aynı: http(s), yol/sorgu yok. */
export function isValidOrigin(o: unknown): boolean {
  if (typeof o !== 'string' || !o.trim()) return false;
  try {
    const u = new URL(o.trim());
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return false;
    if (u.pathname !== '/' || u.search || u.hash) return false;
    return (
      u.href.replace(/\/$/, '').toLowerCase() ===
      o.trim().replace(/\/$/, '').toLowerCase()
    );
  } catch {
    return false;
  }
}

export function hasValidOrigin(origins: string[] | null | undefined): boolean {
  return Array.isArray(origins) && origins.some(isValidOrigin);
}

export interface CreateHotelForm {
  name: string;
  admin_email: string;
  admin_name?: string;
  city?: string;
  timezone?: string;
  hotel_type?: string;
}

/** Form alanlarını okur; boş isteğe bağlı alanlar gönderilmez. */
export function parseCreateHotelForm(
  form: FormData,
  locale: Locale,
): { value: CreateHotelForm | null; error: string | null } {
  const str = (k: string) => (form.get(k)?.toString() ?? '').trim();
  const t = (tr: string, en: string) => tx(locale, tr, en);
  const name = str('name');
  const email = str('admin_email').toLowerCase();
  if (!name) return { value: null, error: t('Otel adı zorunlu.', 'The hotel name is required.') };
  if (name.length > 120) return { value: null, error: t('Otel adı en fazla 120 karakter olabilir.', 'The hotel name can be at most 120 characters.') };
  if (!EMAIL_RE.test(email) || email.length > 254) {
    return { value: null, error: t('Geçerli bir yönetici e-postası girin.', 'Enter a valid manager email address.') };
  }
  const value: CreateHotelForm = { name, admin_email: email };
  const optional = ['admin_name', 'city', 'timezone', 'hotel_type'] as const;
  for (const k of optional) {
    const v = str(k);
    if (v) value[k] = v.slice(0, 120);
  }
  if (value.hotel_type && !['city', 'premium', 'resort'].includes(value.hotel_type)) {
    return { value: null, error: t('Geçersiz otel tipi.', 'Invalid hotel type.') };
  }
  return { value, error: null };
}

/** HotelRunner kodu formu: ortam zorunlu; e-posta ve süre isteğe bağlı. */
export function parseCodeForm(
  form: FormData,
  locale: Locale,
): {
  value: { environment: CodeEnvironment; contact_email?: string; expires_days?: number } | null;
  error: string | null;
} {
  const t = (tr: string, en: string) => tx(locale, tr, en);
  const environment = form.get('environment')?.toString();
  if (!isEnvironment(environment)) {
    return { value: null, error: t('Ortam seçin.', 'Choose an environment.') };
  }
  const value: { environment: CodeEnvironment; contact_email?: string; expires_days?: number } = {
    environment,
  };
  const email = (form.get('contact_email')?.toString() ?? '').trim();
  if (email) {
    if (!EMAIL_RE.test(email) || email.length > 320) {
      return { value: null, error: t('İletişim e-postası geçerli değil.', 'The contact email is not valid.') };
    }
    value.contact_email = email;
  }
  const days = (form.get('expires_days')?.toString() ?? '').trim();
  if (days) {
    const n = Number(days);
    if (!Number.isInteger(n) || n < 1 || n > 365) {
      return { value: null, error: t('Geçerlilik 1–365 gün olmalı.', 'Validity must be 1–365 days.') };
    }
    value.expires_days = n;
  }
  return { value, error: null };
}

/** API'nin sabit hata kodlarının iki dilli karşılığı. */
const ERRORS: Record<string, [string, string]> = {
  network: ['API sunucusuna ulaşılamadı.', 'Could not reach the API server.'],
  unauthorized: ['Oturumunuz geçersiz; yeniden giriş yapın.', 'Your session is invalid; please sign in again.'],
  platform_admin_required: ['Bu bölüm yalnız Green Gold platform yöneticilerine açıktır.', 'This area is only available to Green Gold platform administrators.'],
  platform_admin_check_unavailable: ['Yetki şu an doğrulanamadı. Biraz sonra tekrar deneyin.', 'Your permissions could not be verified right now. Try again shortly.'],
  audit_unavailable: ['Denetim kaydı yazılamadığı için işlem yapılmadı. Biraz sonra tekrar deneyin.', 'Nothing was changed because the audit record could not be written. Try again shortly.'],
  hotels_unavailable: ['Otel listesi şu an okunamadı.', 'The hotel list could not be read right now.'],
  admin_email_in_use: ['Bu e-posta zaten kayıtlı ya da başka bir otele bağlı; yeni otel oluşturulmadı.', 'This email is already registered or linked to another hotel; no hotel was created.'],
  hotel_name_taken: ['Bu adla bir otel zaten var; yeni otel oluşturulmadı.', 'A hotel with this name already exists; no hotel was created.'],
  hotel_not_found: ['Otel bulunamadı.', 'Hotel not found.'],
  hotel_no_valid_origin: ['Aktivasyon reddedildi: otelin en az bir geçerli izinli alan adı olmalı. Otel yöneticisi bunu Ayarlar’dan ekler.', 'Activation refused: the hotel needs at least one valid allowed domain. The hotel manager adds it under Settings.'],
  invite_failed: ['Davet e-postası gönderilemedi; otel oluşturulmadı.', 'The invitation email could not be sent; no hotel was created.'],
  panel_url_missing: ['API’de PANEL_URL tanımlı değil; davet bağlantısı oluşturulamaz.', 'PANEL_URL is not set on the API; the invitation link cannot be created.'],
  panel_url_invalid: ['API’deki PANEL_URL geçerli bir https adresi değil.', 'PANEL_URL on the API is not a valid https address.'],
  hotelrunner_code_exists: ['Bu otel ve ortam için geçerli bir kod zaten var; sayfayı yenileyin.', 'A valid code already exists for this hotel and environment; refresh the page.'],
  hotelrunner_codes_unavailable: ['HotelRunner kodları okunamadı.', 'HotelRunner codes could not be read.'],
  throttled: ['Çok fazla istek; bir dakika sonra tekrar deneyin.', 'Too many requests; try again in a minute.'],
  http_429: ['Çok fazla istek; bir dakika sonra tekrar deneyin.', 'Too many requests; try again in a minute.'],
  internal_error: ['Beklenmeyen bir hata oluştu.', 'An unexpected error occurred.'],
};

/**
 * Hata kodu → metin. Bilinen kod çevrilir. Bilinmeyen kodda Türkçe panel
 * API iletisini (Türkçe) aynen, İngilizce panel genel bir iletiyi gösterir.
 * invite_failed: Supabase'in kendi gerekçesi (ör. e-posta hız sınırı) operatör
 * için yararlı olduğundan Türkçe panelde API iletisi tercih edilir.
 */
export function adminErrorText(
  code: string | null,
  message: string | null,
  locale: Locale,
): string {
  if (code === 'invite_failed' && message && locale === 'tr') return message;
  if (code === 'bad_request' && message && locale === 'tr') return message;
  const known = code ? ERRORS[code] : undefined;
  if (known) return tx(locale, known[0], known[1]);
  if (locale === 'tr' && message) return message;
  return tx(locale, 'İşlem tamamlanamadı.', 'The action could not be completed.');
}

export type HotelStatus = 'pending' | 'active' | 'suspended';

export function hotelStatusLabel(status: string, locale: Locale): string {
  const map: Record<string, [string, string]> = {
    pending: ['Beklemede', 'Pending'],
    active: ['Aktif', 'Active'],
    suspended: ['Askıda', 'Suspended'],
  };
  const m = map[status];
  return m ? tx(locale, m[0], m[1]) : status;
}

export function hotelStatusTone(status: string): 'success' | 'warning' | 'danger' | 'neutral' {
  if (status === 'active') return 'success';
  if (status === 'pending') return 'warning';
  if (status === 'suspended') return 'danger';
  return 'neutral';
}

/** Otel için yapılabilecek durum işlemleri (UI'da hangi düğmeler görünür). */
export function availableStatusActions(hotel: {
  status: string;
  allowed_origins: string[];
}): { activate: boolean; activateBlocked: boolean; suspend: boolean } {
  const canActivate = hotel.status !== 'active';
  return {
    activate: canActivate,
    // Geçerli origin yoksa API zaten reddeder; düğme açıklamayla pasif gösterilir.
    activateBlocked: canActivate && !hasValidOrigin(hotel.allowed_origins),
    suspend: hotel.status !== 'suspended',
  };
}
