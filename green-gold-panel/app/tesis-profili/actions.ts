'use server';

import { revalidatePath } from 'next/cache';
import { createClient } from '@/lib/supabase/server';
import { connecthub, userMessage } from '@/lib/connecthub';
import { profileToPayload, validateProfile, type ProfileInput } from '@/lib/carbon-ui/profile';
import type { ProfileSaveState } from '../components/panel/profile-state';
import { getLocale } from '@/lib/i18n/server';
import { tx } from '@/lib/i18n/locale';

/**
 * Tesis profilini kaydeder (PUT /dashboard/carbon-provider/connecthub/profile).
 * hotel_id ASLA gönderilmez (backend token'dan çözer). Demo hesabı backend'de
 * 403 alır; ekranda da kayıt kapalıdır. Doğrulama burada TEKRAR yapılır
 * (istemci atlatılabilir), asıl kurallar backend'dedir.
 */
export async function saveFacilityProfile(
  _prev: ProfileSaveState,
  formData: FormData,
): Promise<ProfileSaveState> {
  const supabase = await createClient();
  const {
    data: { session },
  } = await supabase.auth.getSession();
  const token = session?.access_token;
  const locale = await getLocale();
  const t = (tr: string, en: string) => tx(locale, tr, en);
  if (!token) return { status: 'error', message: t('Oturum bulunamadı, tekrar giriş yapın.', 'Session not found; please sign in again.') };

  const str = (k: string) => (formData.get(k)?.toString() ?? '').trim();
  const input: ProfileInput = {
    countryCode: str('countryCode'),
    rooms: str('rooms'),
    totalArea: str('totalArea'),
    roomsArea: str('roomsArea'),
    meetingArea: str('meetingArea'),
  };
  const { errors } = validateProfile(input, locale);
  const payload = profileToPayload(input);
  if (!payload) {
    return { status: 'error', message: t('Formdaki hataları düzeltin.', 'Fix the errors in the form.'), fieldErrors: errors };
  }

  const result = await connecthub.saveProfile(token, payload);
  if (result.error || !result.data) {
    return { status: 'error', message: userMessage(result, locale) };
  }
  revalidatePath('/tesis-profili');
  revalidatePath('/');
  return {
    status: 'success',
    message: t('Tesis profili kaydedildi. Sonraki karbon hesapları bu bilgileri kullanır.', 'Property profile saved. Future carbon calculations will use these details.'),
  };
}
