import type { ConnectHubStatus } from '@/lib/connecthub/types';
import { profileToInput } from '@/lib/carbon-ui/profile';
import { Card, CardHeader, Notice, PageHeader } from '../ui';
import { FacilityProfileForm } from './FacilityProfileForm';
import type { ProfileSaveState } from './profile-state';
import styles from './panel.module.css';
import { intlLocale, tx, type Locale } from '@/lib/i18n/locale';

function dateTime(iso: string | null | undefined, locale: Locale) {
  if (!iso) return null;
  const d = new Date(iso);
  if (!Number.isFinite(d.getTime())) return null;
  return new Intl.DateTimeFormat(intlLocale(locale), {
    day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Istanbul',
  }).format(d);
}

/**
 * TESİS PROFİLİ — gerçek sayfa ve önizleme ORTAK görünüm.
 * Durumlar yalnız `GET …/connecthub/status` alanlarından gösterilir:
 * şema yoksa form yerine açıklama; bağlantı yoksa bilgi notu (profil yine
 * kaydedilebilir — backend profil için bağlantı istemez).
 */
export function ProfileView({
  status,
  statusError,
  isDemo,
  action,
  locale = 'tr',
}: {
  status: ConnectHubStatus | null;
  /** Durum okunamadıysa kullanıcı metni. */
  statusError?: string | null;
  isDemo: boolean;
  action?: (prev: ProfileSaveState, form: FormData) => Promise<ProfileSaveState>;
  locale?: Locale;
}) {
  const t = (tr: string, en: string) => tx(locale, tr, en);
  const profile = status?.profile ?? null;
  const updated = dateTime(profile?.updated_at, locale);
  const legacyCountry = profile && !profile.country_code;

  return (
    <div className={styles.narrow}>
      <PageHeader
        size="compact"
        eyebrow={t('Yönetim', 'Management')}
        title={t('Tesis profili', 'Property profile')}
        description={t('Bir kez girilir ve her ayın karbon hesabında kullanılır. Değiştirdiğinizde sonraki hesaplar güncellenir.', 'Enter it once and it is used in every monthly carbon calculation. If you change it, later calculations are updated.')}
      />
      <div className={styles.stack}>
        {statusError && (
          <Notice tone="warning" title={t('Profil bilgisi alınamadı', 'Profile details could not be loaded')}>{statusError}</Notice>
        )}
        {status && !status.schema_ready && (
          <Notice tone="info" title={t('Karbon ölçümü henüz etkin değil', 'Carbon measurement is not active yet')}>
            {t('Bu ortamda ölçüm altyapısı kurulduğunda tesis profilini buradan girebilirsiniz.', 'Once measurement is set up in this environment, you can enter your property profile here.')}
          </Notice>
        )}
        {status?.schema_ready && !status.link && (
          <Notice tone="info">
            {t('Tesisiniz henüz ölçüm ortağına bağlanmadı. Profili şimdi kaydedebilirsiniz; aylık hesaplar bağlantıdan sonra yapılır.', 'Your property is not connected to the measurement partner yet. You can save the profile now; monthly calculations start once the connection is in place.')}
          </Notice>
        )}
        {legacyCountry && (
          <Notice tone="warning">
            {t('Kayıtlı profilde ülke kodu yok. Ülkeyi seçip kaydedin; elektrik gibi ülkeye bağlı faktörler buna göre doğrulanır.', 'The saved profile has no country code. Select the country and save; country-dependent factors such as electricity are checked against it.')}
          </Notice>
        )}
        {status?.schema_ready && (
          <Card as="section" aria-labelledby="profile-title">
            <CardHeader
              id="profile-title"
              title={t('Tesis bilgileri', 'Property details')}
              description={updated ? `${t('Son güncelleme', 'Last updated')}: ${updated}` : t('Henüz kaydedilmedi.', 'Not saved yet.')}
            />
            <FacilityProfileForm
              initial={profileToInput(profile)}
              action={action}
              readOnly={isDemo}
              readOnlyReason={t('Demo hesabında profil değiştirilemez.', 'The profile cannot be changed on the demo account.')}
            />
          </Card>
        )}
      </div>
    </div>
  );
}
