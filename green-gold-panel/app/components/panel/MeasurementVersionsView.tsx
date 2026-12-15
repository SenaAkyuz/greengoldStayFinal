import Link from '@/lib/i18n/link';
import { Card, CardHeader, DataTable, Notice, StatusPill } from '../ui';
import { emission, formatDateTimeTr, money, type MeasurementVersion } from '@/lib/connecthub';
import styles from './panel.module.css';
import { intlLocale, tx, type Locale } from '@/lib/i18n/locale';

/**
 * DÖNEMİN ÖLÇÜM GEÇMİŞİ — kayıtlı tüm hesap sürümleri (salt okuma ucu
 * `GET …/periods/:p/measurements`). "İncele" sürümü dönem sayfasında
 * yeniden hesaplamadan açar (`?surum=<id>`). Önceki sürümler yayına alınamaz.
 * Gerçek sayfa ve önizleme ORTAK kullanır.
 */
export function MeasurementVersionsView({
  versions,
  error,
  viewingId,
  links,
  locale = 'tr',
}: {
  versions: MeasurementVersion[] | null;
  error?: string | null;
  /** Ekranda incelenen sürüm (yoksa güncel). */
  viewingId: string | null;
  links: { version: (id: string | null) => string };
  locale?: Locale;
}) {
  if (!error && (!versions || versions.length === 0)) return null;
  const t = (tr: string, en: string) => tx(locale, tr, en);
  const kgPerNight = new Intl.NumberFormat(intlLocale(locale), { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return (
    <Card as="section" aria-labelledby="versions-title">
      <CardHeader
        id="versions-title"
        title={t('Ölçüm geçmişi', 'Measurement history')}
        description={t('Bu dönem için kaydedilmiş hesap sürümleri. Aynı verilerle yeniden hesap yeni sürüm açmaz; her satır farklı bir veri kümesinin sonucudur.', 'Saved calculation versions for this period. Recalculating with the same data does not create a new version; each row is the result of a different data set.')}
      />
      {error && <Notice tone="warning">{error}</Notice>}
      {versions && versions.length > 0 && (
        <DataTable<MeasurementVersion>
          caption={t('Kayıtlı ölçüm sürümleri', 'Saved measurement versions')}
          captionHidden
          rows={versions}
          rowKey={(v) => v.id}
          columns={[
            {
              key: 'at',
              header: t('Hesap tarihi', 'Calculated on'),
              primary: true,
              cell: (v) => formatDateTimeTr(v.calculated_at, locale) ?? '—',
            },
            { key: 'total', header: t('Tesis toplamı', 'Property total'), cell: (v) => (v.total_tonnes === null ? '—' : emission(v.total_tonnes * 1000, locale)), align: 'end' },
            {
              key: 'night',
              header: t('Oda-gece başına', 'Per room-night'),
              cell: (v) => (v.coefficient_kg === null ? '—' : `${kgPerNight.format(v.coefficient_kg)} kg CO₂e`),
              align: 'end',
              hideOnMobile: true,
            },
            {
              key: 'amount',
              header: t('Gece başı katkı', 'Contribution per night'),
              cell: (v) => (v.amount_per_night === null || !v.currency ? '—' : money(v.amount_per_night, v.currency, locale)),
              align: 'end',
            },
            {
              key: 'state',
              header: t('Durum', 'Status'),
              cell: (v) => (
                <span className={styles.pillRow}>
                  {v.is_current ? <StatusPill tone="success">{t('Güncel', 'Current')}</StatusPill> : <StatusPill tone="neutral">{t('Önceki', 'Earlier')}</StatusPill>}
                  {v.is_active && <StatusPill tone="info">{t('Misafir ekranında', 'On the guest screen')}</StatusPill>}
                </span>
              ),
            },
            {
              key: 'open',
              header: t('İşlem', 'Action'),
              cell: (v) => {
                const viewing = viewingId ? v.id === viewingId : v.is_current;
                return viewing ? (
                  <span className={styles.small}>{t('Görüntüleniyor', 'Viewing')}</span>
                ) : (
                  <Link className={styles.textLink} href={links.version(v.is_current ? null : v.id)}>
                    {t('İncele', 'Review')}
                  </Link>
                );
              },
            },
          ]}
        />
      )}
    </Card>
  );
}
