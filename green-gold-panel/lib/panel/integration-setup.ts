/**
 * Entegrasyon ekranının saf mantığı (UX-6.x): yalnız GERÇEK sinyallerden
 * kurulum adımları. Ölçülemeyen adım (ör. "kod kopyalandı") listelenmez.
 */
import type { HotelInfo } from '../api';
import { tx, type Locale } from '../i18n/locale';

export type SetupState = 'done' | 'pending' | 'unknown';

export interface SetupStep {
  key: string;
  label: string;
  state: SetupState;
  status: string;
}

/** Widget betik adresi gerçek bir https adresi mi (yer tutucu değil)? */
export function isWidgetSrcValid(src: string): boolean {
  if (!src || src.includes('<panel-domain>')) return false;
  try {
    const u = new URL(src);
    return u.protocol === 'https:' || u.hostname === 'localhost' || u.hostname === '127.0.0.1';
  } catch {
    return false;
  }
}

export function widgetSetupSteps(args: {
  hotel: HotelInfo;
  widgetSrcValid: boolean;
  /** Son 30 günde görüntülenme: true/false; okunamadıysa null. */
  recentViews: boolean | null;
  locale?: Locale;
}): SetupStep[] {
  const { hotel, widgetSrcValid, recentViews, locale = 'tr' } = args;
  const t = (tr: string, en: string) => tx(locale, tr, en);
  const origins = hotel.allowed_origins.length;
  return [
    {
      key: 'src',
      label: t('Betik adresi', 'Script URL'),
      state: widgetSrcValid ? 'done' : 'pending',
      status: widgetSrcValid ? t('Yapılandırıldı', 'Configured') : t('Yapılandırılmadı', 'Not configured'),
    },
    {
      key: 'origins',
      label: t('İzinli domain', 'Allowed domain'),
      state: origins > 0 ? 'done' : 'pending',
      status: origins > 0 ? locale === 'en' ? `${origins} ${origins === 1 ? 'domain' : 'domains'}` : `${origins} domain` : t('Eklenmedi', 'Not added'),
    },
    {
      key: 'active',
      label: t('Otel etkin', 'Hotel active'),
      state: hotel.status === 'active' ? 'done' : 'pending',
      status: hotel.status === 'active' ? t('Aktif', 'Active') : t('Beklemede', 'Pending'),
    },
    {
      key: 'views',
      label: t('İlk görüntülenme', 'First view'),
      state: recentViews === null ? 'unknown' : recentViews ? 'done' : 'pending',
      status: recentViews === null ? t('Kontrol edilemedi', 'Could not be checked') : recentViews ? t('Son 30 günde var', 'Seen in the last 30 days') : t('Son 30 günde yok', 'None in the last 30 days'),
    },
  ];
}
