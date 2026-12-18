'use server';

import { revalidatePath } from 'next/cache';
import { createClient } from '@/lib/supabase/server';
import { getLocale } from '@/lib/i18n/server';
import { tx } from '@/lib/i18n/locale';
import {
  createPlatformHotel,
  createPlatformHotelRunnerCode,
  revokePlatformHotelRunnerCode,
  setPlatformHotelStatus,
} from '@/lib/admin-api';
import {
  isEnvironment,
  isUuid,
  parseCodeForm,
  parseCreateHotelForm,
} from '@/lib/panel/admin-hotels';

/**
 * "Oteller" bölümünün Server Action'ları. Her action herkese açık bir POST
 * ucudur: sayfanın yalnız yöneticiye çizilmesi güvenlik sınırı DEĞİLDİR.
 * Bu yüzden her biri (1) oturumu sunucuda doğrular, (2) girdiyi doğrular,
 * (3) API'yi kullanıcının KENDİ token'ıyla çağırır — yetki kararını API verir
 * (platform_admins; yetkisizse 403). Panel veritabanına doğrudan dokunmaz.
 * Dönen değer yalnız ekranda gösterilecek kısa iletidir.
 */

export type AdminActionState = {
  status: 'idle' | 'success' | 'error';
  message: string;
  /** Yalnız HotelRunner kodu üretildiğinde/gösterildiğinde: operatör otelle paylaşır. */
  code?: string;
};

const PATH = '/yonetim/oteller';

async function session(): Promise<{ token: string | null; locale: 'tr' | 'en' }> {
  const locale = await getLocale();
  const supabase = await createClient();
  // getUser() oturumu Supabase Auth'ta doğrular; token yalnız sonra okunur.
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { token: null, locale };
  const {
    data: { session: s },
  } = await supabase.auth.getSession();
  return { token: s?.access_token ?? null, locale };
}

function noSession(locale: 'tr' | 'en'): AdminActionState {
  return {
    status: 'error',
    message: tx(locale, 'Oturum bulunamadı, tekrar giriş yapın.', 'Session not found; please sign in again.'),
  };
}

export async function createHotelAction(
  _prev: AdminActionState,
  form: FormData,
): Promise<AdminActionState> {
  const { token, locale } = await session();
  if (!token) return noSession(locale);
  const parsed = parseCreateHotelForm(form, locale);
  if (!parsed.value) return { status: 'error', message: parsed.error ?? '' };

  const r = await createPlatformHotel(token, locale, parsed.value);
  if (!r.data) return { status: 'error', message: r.error ?? '' };
  revalidatePath(PATH);
  return {
    status: 'success',
    message: tx(
      locale,
      `${parsed.value.name} oluşturuldu (beklemede, kod ${r.data.hotel_code}). Davet e-postası ${parsed.value.admin_email} adresine gönderildi.`,
      `${parsed.value.name} was created (pending, code ${r.data.hotel_code}). An invitation email was sent to ${parsed.value.admin_email}.`,
    ),
  };
}

export async function setHotelStatusAction(
  hotelId: string,
  action: 'activate' | 'suspend',
  _prev: AdminActionState,
  _form: FormData,
): Promise<AdminActionState> {
  const { token, locale } = await session();
  if (!token) return noSession(locale);
  if (!isUuid(hotelId) || (action !== 'activate' && action !== 'suspend')) {
    return { status: 'error', message: tx(locale, 'Geçersiz istek.', 'Invalid request.') };
  }
  const r = await setPlatformHotelStatus(token, locale, hotelId, action);
  if (!r.data) return { status: 'error', message: r.error ?? '' };
  revalidatePath(PATH);
  const t = (tr: string, en: string) => tx(locale, tr, en);
  if (!r.data.changed) {
    return { status: 'success', message: t('Durum zaten güncel; değişiklik yok.', 'The status was already up to date; nothing changed.') };
  }
  return {
    status: 'success',
    message:
      action === 'activate'
        ? t('Otel aktive edildi; misafir ekranı artık çalışır.', 'The hotel was activated; the guest screen now works.')
        : t('Otel askıya alındı; misafir ekranı artık gösterilmez.', 'The hotel was suspended; the guest screen is no longer shown.'),
  };
}

export async function createCodeAction(
  hotelId: string,
  _prev: AdminActionState,
  form: FormData,
): Promise<AdminActionState> {
  const { token, locale } = await session();
  if (!token) return noSession(locale);
  if (!isUuid(hotelId)) {
    return { status: 'error', message: tx(locale, 'Geçersiz istek.', 'Invalid request.') };
  }
  const parsed = parseCodeForm(form, locale);
  if (!parsed.value) return { status: 'error', message: parsed.error ?? '' };

  const r = await createPlatformHotelRunnerCode(token, locale, hotelId, parsed.value);
  if (!r.data) return { status: 'error', message: r.error ?? '' };
  revalidatePath(PATH);
  const t = (tr: string, en: string) => tx(locale, tr, en);
  if (r.data.result === 'existing') {
    return {
      status: 'success',
      code: r.data.code,
      message: t(
        'Bu ortam için geçerli bir kod zaten var; yenisi üretilmedi. Değiştirmek için önce iptal edin.',
        'A valid code already exists for this environment; no new code was issued. Revoke it first to replace it.',
      ),
    };
  }
  if (r.data.result === 'created') {
    return {
      status: 'success',
      code: r.data.code,
      message: t(
        'Kod üretildi. Yalnız bu otelle paylaşın; otel HotelRunner Store’da girer.',
        'Code issued. Share it only with this hotel; they enter it in the HotelRunner Store.',
      ),
    };
  }
  return { status: 'error', message: t('Beklenmeyen yanıt.', 'Unexpected response.') };
}

export async function revokeCodeAction(
  hotelId: string,
  environment: string,
  _prev: AdminActionState,
  _form: FormData,
): Promise<AdminActionState> {
  const { token, locale } = await session();
  if (!token) return noSession(locale);
  if (!isUuid(hotelId) || !isEnvironment(environment)) {
    return { status: 'error', message: tx(locale, 'Geçersiz istek.', 'Invalid request.') };
  }
  const r = await revokePlatformHotelRunnerCode(token, locale, hotelId, environment);
  if (!r.data) return { status: 'error', message: r.error ?? '' };
  revalidatePath(PATH);
  const t = (tr: string, en: string) => tx(locale, tr, en);
  return r.data.result === 'revoked'
    ? {
        status: 'success',
        message: t(
          'Kod iptal edildi. Bağlı HotelRunner entegrasyonu (varsa) olduğu gibi kalır.',
          'The code was revoked. Any connected HotelRunner integration stays as it is.',
        ),
      }
    : { status: 'success', message: t('İptal edilecek kod yoktu.', 'There was no code to revoke.') };
}
