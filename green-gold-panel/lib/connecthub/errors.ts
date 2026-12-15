/**
 * Backend hata kodu → otel kullanıcısına gösterilecek metin.
 *
 * Metinler teknik terim, uç adı veya anahtar bilgisi içermez. Bilinmeyen kod
 * genel metne düşer; backend iletisi ekrana AYNEN basılmaz (iç ayrıntı
 * sızmasın diye) — yalnız doğrulama (400) iletileri, kullanıcı girdisine
 * dair olduğundan gösterilebilir.
 */
import type { ApiResult } from './client';
import type { Locale } from '../i18n/locale';

const MESSAGES: Record<string, string> = {
  network: 'Sunucuya şu anda ulaşılamıyor. Biraz sonra tekrar deneyin.',
  carbon_schema_not_ready: 'Karbon ölçümü bu ortamda henüz etkin değil.',
  carbon_provider_not_configured: 'Ölçüm ortağı bağlantısı bu ortamda yapılandırılmamış.',
  carbon_provider_not_linked: 'Tesisiniz henüz ölçüm ortağına bağlanmadı.',
  carbon_provider_environment_mismatch:
    'Tesis bağlantısı başka bir ortama ait (test/canlı). Bağlantının yenilenmesi gerekiyor.',
  carbon_provider_credentials_missing: 'Ölçüm ortağı erişim bilgisi tanımlı değil.',
  carbon_provider_unauthorized: 'Ölçüm ortağı erişimi reddedildi. Bağlantının yenilenmesi gerekiyor.',
  carbon_provider_not_found: 'Ölçüm ortağında ilgili kayıt bulunamadı.',
  carbon_provider_invalid_request: 'Ölçüm ortağı gönderilen bilgiyi kabul etmedi.',
  carbon_provider_rate_limited: 'Çok sayıda istek gönderildi. Bir dakika bekleyip tekrar deneyin.',
  carbon_provider_invalid_response: 'Ölçüm ortağından beklenmeyen bir yanıt alındı.',
  carbon_provider_unavailable: 'Ölçüm ortağına şu anda ulaşılamıyor. Biraz sonra tekrar deneyin.',
  carbon_period_closed: 'Bu dönem ölçüm ortağında kapatılmış; değişiklik yapılamaz.',
  carbon_profile_missing: 'Hesaplama için önce tesis profilini doldurun.',
  carbon_occupancy_missing: 'Hesaplama için bu ayın dolu oda-gece sayısını girin.',
  carbon_country_code_invalid: 'Ülke kodu tanınmadı (ör. TR).',
  unauthorized: 'Oturumunuzun süresi doldu. Tekrar giriş yapın.',
  forbidden: 'Bu işlem için yetkiniz yok.',
  demo_read_only: 'Demo hesabında değişiklik yapılamaz.',
  carbon_measurement_internal_use:
    'Ölçüm ortağının faktör kullanım izni olmadan bu ölçüm misafir ekranına alınamaz.',
  carbon_measurement_scope_not_permitted:
    'Bu ölçüm Kapsam 1 ve 2 dışında satır içeriyor; kullanım izni yalnız Kapsam 1 ve 2 için geçerli olduğundan misafir ekranına alınamaz.',
  carbon_measurement_country_unverified:
    'Bu ölçümde tesisinizin ülkesine uygunluğu doğrulanamayan bir faktör var; misafir ekranına alınamaz.',
  carbon_measurement_superseded:
    'Bu ölçüm dönemin güncel hesabı değil (önceki sürüm); misafir ekranına alınamaz. Dönemi yeniden hesaplayın.',
  carbon_item_not_writable:
    'Bu kalem bu dönem için panelden girilemez (aylık değil, yakıt/tür seçimi gerekiyor ya da envanter dışı).',
};

const MESSAGES_EN: Record<string, string> = {
  network: 'The server cannot be reached right now. Please try again shortly.',
  carbon_schema_not_ready: 'Carbon measurement is not enabled in this environment yet.',
  carbon_provider_not_configured: 'The measurement partner connection is not configured in this environment.',
  carbon_provider_not_linked: 'Your property is not connected to the measurement partner yet.',
  carbon_provider_environment_mismatch:
    'The property connection belongs to another environment (test/live). The connection needs to be renewed.',
  carbon_provider_credentials_missing: 'Measurement partner access details are not set up.',
  carbon_provider_unauthorized: 'The measurement partner refused access. The connection needs to be renewed.',
  carbon_provider_not_found: 'The record was not found at the measurement partner.',
  carbon_provider_invalid_request: 'The measurement partner did not accept the submitted data.',
  carbon_provider_rate_limited: 'Too many requests were sent. Wait a minute and try again.',
  carbon_provider_invalid_response: 'An unexpected response was received from the measurement partner.',
  carbon_provider_unavailable: 'The measurement partner cannot be reached right now. Please try again shortly.',
  carbon_period_closed: 'This period has been closed at the measurement partner; it can no longer be changed.',
  carbon_profile_missing: 'Complete the property profile before calculating.',
  carbon_occupancy_missing: 'Enter this month’s occupied room-nights before calculating.',
  carbon_country_code_invalid: 'The country code was not recognised (e.g. TR).',
  unauthorized: 'Your session has expired. Please sign in again.',
  forbidden: 'You are not allowed to do this.',
  demo_read_only: 'Changes cannot be made in the demo account.',
  carbon_measurement_internal_use:
    'Without the measurement partner’s permission to use its factors, this measurement cannot be published to the guest screen.',
  carbon_measurement_scope_not_permitted:
    'This measurement includes lines outside Scope 1 and 2; the usage permission covers Scope 1 and 2 only, so it cannot be published to the guest screen.',
  carbon_measurement_country_unverified:
    'This measurement includes a factor that could not be confirmed for your property’s country; it cannot be published to the guest screen.',
  carbon_measurement_superseded:
    'This measurement is not the period’s current calculation (an earlier version); it cannot be published. Recalculate the period.',
  carbon_item_not_writable:
    'This item cannot be entered from the dashboard for this period (not monthly, needs a fuel/type choice, or outside the inventory).',
};

export const GENERIC_ERROR = 'İşlem tamamlanamadı. Biraz sonra tekrar deneyin.';
export const GENERIC_ERROR_EN = 'The action could not be completed. Please try again shortly.';

export function userMessage(result: Pick<ApiResult<unknown>, 'code' | 'status' | 'error'>, locale: Locale = 'tr'): string {
  const messages = locale === 'en' ? MESSAGES_EN : MESSAGES;
  if (result.code && messages[result.code]) return messages[result.code];
  if (result.status === 401) return messages.unauthorized;
  if (result.status === 403) return messages.forbidden;
  // 400 doğrulama iletileri kullanıcının girdisine dairdir (ör. ölçü birimi).
  // API iletileri Türkçedir; İngilizce panelde genel bir doğrulama metni gösterilir.
  if (result.status === 400 && result.error) {
    return locale === 'en' ? 'The submitted values were not accepted. Check the amounts and units and try again.' : result.error;
  }
  return locale === 'en' ? GENERIC_ERROR_EN : GENERIC_ERROR;
}
