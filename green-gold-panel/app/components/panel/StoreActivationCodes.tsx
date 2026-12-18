import type { HotelRunnerStoreActivation } from '@/lib/api';
import { intlLocale, tx, type Locale } from '@/lib/i18n/locale';
import { StatusPill } from '../ui';
import styles from './panel.module.css';

// HotelRunner Store aktivasyon kodu. Kod otelin kendisine aittir; bir sır
// değildir ama yalnız bu otel için geçerlidir. Token/anahtar burada YOK.
export function StoreActivationCodes({
  activations,
  tz,
  locale,
}: {
  activations: HotelRunnerStoreActivation[];
  tz: string;
  locale: Locale;
}) {
  const t = (tr: string, en: string) => tx(locale, tr, en);
  const date = (iso: string) =>
    new Intl.DateTimeFormat(intlLocale(locale), { day: 'numeric', month: 'long', year: 'numeric', timeZone: tz }).format(new Date(iso));
  return (
    <div className={styles.gapTop}>
      <dl className={styles.facts}>
        {activations.map((a) => (
          <div key={a.code}>
            <dt>
              {t('HotelRunner Store aktivasyon kodu', 'HotelRunner Store activation code')}
              {' · '}
              {a.environment === 'production' ? t('Canlı', 'Live') : t('Test ortamı', 'Test environment')}
              <span className={styles.recordNote}>
                {a.status === 'activated'
                  ? `${t('Etkinleştirildi', 'Activated')}${a.hr_id ? ` · ${t('tesis', 'property')} ${a.hr_id}` : ''}${a.activated_at ? ` · ${date(a.activated_at)}` : ''}`
                  : `${t('HotelRunner Store’da girilmesi bekleniyor', 'Waiting to be entered in the HotelRunner Store')}${a.expires_at ? ` · ${t('son geçerlilik', 'valid until')} ${date(a.expires_at)}` : ''}`}
              </span>
            </dt>
            <dd>
              <code style={{ fontSize: '1.05em', letterSpacing: '0.06em' }}>{a.code}</code>
              <StatusPill tone={a.status === 'activated' ? 'success' : 'warning'}>
                {a.status === 'activated' ? t('Etkin', 'Active') : t('Bekliyor', 'Pending')}
              </StatusPill>
            </dd>
          </div>
        ))}
      </dl>
    </div>
  );
}
