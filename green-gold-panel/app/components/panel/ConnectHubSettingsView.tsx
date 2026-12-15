import Link from '@/lib/i18n/link';
import { ButtonLink, Card, CardHeader, DataTable, Notice, StatusPill } from '../ui';
import {
  integrationModel,
  measurementHistory,
  type ConnectHubStatus,
  type HistoryRow,
  type PeriodList,
} from '@/lib/connecthub';
import { formatEmission, formatPeriod } from '@/lib/carbon-ui/status';
import styles from './panel.module.css';
import { tx, type Locale } from '@/lib/i18n/locale';

const tonnesFor = (locale: Locale) => (t: number) => {
  const e = formatEmission(t * 1000, locale);
  return e.value ? `${e.value} ${e.unit}` : '—';
};

/**
 * AYARLAR → Ölçüm ortağı (ConnectHub) durumu + ölçüm geçmişi.
 * Gerçek sayfa ve önizleme ORTAK kullanır. Salt okuma: anahtar değerleri yok,
 * sağlayıcıya istek yok. Eski 3pmetrics (CCA) paneli ayrı ve değişmeden kalır.
 */
export function ConnectHubSettingsView({
  status,
  statusError,
  periods,
  year,
  links,
  locale = 'tr',
}: {
  status: ConnectHubStatus | null;
  statusError?: string | null;
  periods: PeriodList | null;
  year: number;
  links: { measurement: string; profile: string; period: (p: string) => string };
  locale?: Locale;
}) {
  const t = (tr: string, en: string) => tx(locale, tr, en);
  const model = status ? integrationModel(status, locale) : null;
  const history = measurementHistory(periods, tonnesFor(locale));

  return (
    <Card as="section" aria-labelledby="ch-settings-title">
      <CardHeader
        id="ch-settings-title"
        title={t('Ölçüm ortağı (3P Metrics ConnectHub)', 'Measurement partner (3P Metrics ConnectHub)')}
        description={t('Aylık tüketim verilerinin gönderildiği ve hesaplandığı yeni ölçüm hattı. Anahtarlar sunucuda saklanır; burada yalnız hazır olup olmadıkları görünür.', 'The measurement pipeline where monthly consumption is sent and calculated. Keys are stored on the server; only whether they are ready is shown here.')}
        actions={
          <>
            <ButtonLink href={links.profile} variant="secondary">{t('Tesis profili', 'Property profile')}</ButtonLink>
            <ButtonLink href={links.measurement}>{t('Karbon ölçümü', 'Carbon measurement')}</ButtonLink>
          </>
        }
      />
      <div className={styles.stack}>
        {statusError && <Notice tone="danger">{statusError}</Notice>}
        {model && (
          <>
            <Notice tone={model.tone}>{model.headline}</Notice>
            <dl className={styles.facts}>
              {model.facts.map((f) => (
                <div key={f.key}>
                  <dt>{f.label}</dt>
                  <dd><StatusPill tone={f.tone}>{f.value}</StatusPill></dd>
                </div>
              ))}
            </dl>
            {model.submitText && <p className={styles.small}>{model.submitText}</p>}
            {model.calculateText && <p className={styles.small}>{model.calculateText}</p>}
          </>
        )}

        <div>
          <p className={styles.groupTitle}>{t('Ölçüm geçmişi', 'Measurement history')} · {year}</p>
          <DataTable<HistoryRow>
            caption={locale === 'en' ? `Measurements saved in ${year}` : `${year} yılında kaydedilmiş ölçümler`}
            captionHidden
            rows={history}
            rowKey={(r) => r.period}
            emptyText={t('Bu yıl için kaydedilmiş ölçüm yok.', 'No measurements saved for this year.')}
            columns={[
              {
                key: 'period',
                header: t('Dönem', 'Period'),
                cell: (r) => <Link className={styles.textLink} href={links.period(r.period)}>{formatPeriod(r.period, locale)}</Link>,
              },
              { key: 'total', header: t('Tesis toplamı', 'Property total'), cell: (r) => r.totalText },
              {
                key: 'state',
                header: t('Misafir ekranı', 'Guest screen'),
                cell: (r) =>
                  r.active ? <StatusPill tone="success">{t('Kullanılıyor', 'In use')}</StatusPill> : <StatusPill tone="neutral">{t('Kayıtlı · yayında değil', 'Saved · not live')}</StatusPill>,
              },
            ]}
          />
          <p className={`${styles.small} ${styles.gapTopSm}`}>
            {t('Her ay için en son kaydedilmiş ölçüm gösterilir. Ayrıntı ve hesap dökümü dönem sayfasındadır.', 'The latest saved measurement is shown for each month. Details and the calculation breakdown are on the period page.')}
          </p>
        </div>
      </div>
    </Card>
  );
}
