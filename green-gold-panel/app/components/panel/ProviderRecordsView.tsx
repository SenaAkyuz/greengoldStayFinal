import { Card, CardHeader, DataTable, Notice, StatusPill } from '../ui';
import { uomLabel, type ProviderRecord, type ProviderRecordOrigin } from '@/lib/connecthub';
import styles from './panel.module.css';
import { intlLocale, tx, type Locale } from '@/lib/i18n/locale';

const ORIGIN: Record<ProviderRecordOrigin, { label: string; tone: 'success' | 'info' | 'neutral' }> = {
  panel: { label: 'Bu panelden', tone: 'success' },
  green_gold: { label: 'Green Gold aracıyla gönderildi (panel dışı)', tone: 'info' },
  provider: { label: 'Ölçüm ortağında doğrudan girildi', tone: 'neutral' },
};

const ORIGIN_EN: Record<ProviderRecordOrigin, string> = {
  panel: 'From this dashboard',
  green_gold: 'Sent with the Green Gold tool (outside the dashboard)',
  provider: 'Entered directly at the measurement partner',
};

/**
 * Ölçüm ortağındaki ONAYLI dönem kayıtları (salt okuma). Hesap bu
 * kayıtlarla yapılır — panelden gönderilmemiş (ör. kurulum testinde
 * gönderilmiş ya da doğrudan ölçüm ortağında girilmiş) kayıtlar da görünür.
 * `records === null` ve hata yoksa bölüm gösterilmez (okuma anahtarı yok).
 */
export function ProviderRecordsView({
  periodLabel,
  records,
  error,
  locale = 'tr',
}: {
  periodLabel: string;
  records: ProviderRecord[] | null;
  error?: string | null;
  locale?: Locale;
}) {
  if (records === null && !error) return null;
  const t = (tr: string, en: string) => tx(locale, tr, en);
  const QTY = new Intl.NumberFormat(intlLocale(locale), { maximumFractionDigits: 6 });
  const rows = records ?? [];
  return (
    <Card as="section" aria-labelledby="provider-title">
      <CardHeader
        id="provider-title"
        title={t('4 · Ölçüm ortağındaki onaylı kayıtlar', '4 · Approved records at the measurement partner')}
        description={t('Hesapta yalnız bu kayıtlar kullanılır. Kaynak sütunu kaydın nereden geldiğini gösterir; panelden göndermedikleriniz de burada görünür. Aynı kalemi panelden gönderirseniz kayıt güncellenir (yeni kayıt açılmaz) ve yeniden onaya düşer.', 'Only these records are used in the calculation. The source column shows where each record came from; records you did not send from the dashboard also appear here. If you send the same item from the dashboard, the record is updated (no new record is created) and goes back for approval.')}
      />
      {error ? (
        <Notice tone="warning" title={t('Onaylı kayıtlar alınamadı', 'The approved records could not be loaded')}>
          {error} {t('Hesaplama sırasında kayıtlar yeniden okunur.', 'The records are read again during calculation.')}
        </Notice>
      ) : (
        <>
        <div className={styles.gapBottom}><StatusPill tone="success" dot={false}>{t('Hesapta kullanılan kayıtlar', 'Records used in the calculation')}</StatusPill></div>
        <DataTable<ProviderRecord & { key: string }>
          caption={locale === 'en' ? `${periodLabel} approved records at the measurement partner` : `${periodLabel} ölçüm ortağındaki onaylı kayıtlar`}
          captionHidden
          rows={rows.map((r, i) => ({ ...r, key: `${r.item_id}:${r.period}:${i}` }))}
          rowKey={(r) => r.key}
          emptyText={t('Bu ay için ölçüm ortağında henüz onaylı kayıt yok.', 'There are no approved records at the measurement partner for this month yet.')}
          columns={[
            {
              key: 'name',
              header: t('Kalem', 'Item'),
              primary: true,
              cell: (r) => (
                <>
                  {r.item_name ?? t('Kalem', 'Item')}
                  {r.period.length > 7 && <span className={styles.recordNote}>{t('Günlük kayıt', 'Daily record')} · {r.period}</span>}
                </>
              ),
            },
            { key: 'qty', header: t('Miktar', 'Amount'), align: 'end', cell: (r) => `${QTY.format(r.quantity)} ${r.uom ? uomLabel(r.uom, locale) : ''}`.trim() },
            {
              key: 'origin',
              header: t('Kaynak', 'Source'),
              cell: (r) => (
                <StatusPill tone={ORIGIN[r.origin].tone} dot={false}>
                  {locale === 'en' ? ORIGIN_EN[r.origin] : ORIGIN[r.origin].label}
                </StatusPill>
              ),
            },
          ]}
        />
        </>
      )}
    </Card>
  );
}
