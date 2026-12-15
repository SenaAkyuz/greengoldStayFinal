import Link from '@/lib/i18n/link';
import {
  ButtonLink, Card, CardHeader, ColumnChart, Notice, PageHeader, SegmentedTabs, StatusPill,
} from '../ui';
import {
  canCalculate,
  canSubmit,
  lastCompletedPeriod,
  periodEditability,
  periodUiStatus,
  readinessText,
  isLinkMissing,
  type ConnectHubStatus,
  type PeriodList,
  type PeriodListEntry,
} from '@/lib/connecthub';
import { formatEmission, formatNumber, formatPeriod, monthShort, periodStatusView } from '@/lib/carbon-ui/status';
import styles from './panel.module.css';
import { tx, type Locale } from '@/lib/i18n/locale';

export interface MeasurementViewProps {
  year: number;
  years: number[];
  status: ConnectHubStatus | null;
  statusError?: string | null;
  periods: PeriodList | null;
  periodsError?: string | null;
  now: Date;
  links: { period: (p: string) => string; year: (y: number) => string; profile: string };
  locale?: Locale;
}

const tonnes = (t: number | null | undefined, locale: Locale = 'tr') => {
  const e = formatEmission(t === null || t === undefined ? null : t * 1000, locale);
  return e.value ? `${e.value} ${e.unit}` : null;
};

/**
 * KARBON ÖLÇÜMÜ — 12 aylık dönem listesi (yalnız yerel veriden; sağlayıcı
 * durumu uydurulmaz). Gerçek sayfa ve önizleme ORTAK kullanır.
 */
export function MeasurementView(p: MeasurementViewProps) {
  const locale = p.locale ?? 'tr';
  const t = (tr: string, en: string) => tx(locale, tr, en);
  const submit = p.status ? canSubmit(p.status) : null;
  const calc = p.status ? canCalculate(p.status) : null;
  const notReady = submit && !submit.ready ? readinessText(submit, locale) : null;
  const calcNote = !notReady && calc && !calc.ready ? readinessText(calc, locale) : null;
  const entries = p.periods?.periods ?? [];
  const attention = entries.filter((e) => e.needs_attention);
  const last = lastCompletedPeriod(p.now);
  const lastEntry = entries.find((e) => e.period === last);
  const measured = entries.filter((e) => e.measurement?.total_tonnes != null);

  return (
    <div className={styles.stack}>
      <PageHeader
        size="compact"
        eyebrow={t('Karbon ölçümü', 'Carbon measurement')}
        title={t('Tesisinizin karbon ölçümü', 'Your property’s carbon measurement')}
        description={t('Aylık tüketim ve doluluk bilgileriniz, ölçüm ortağımızın onaylı verileriyle oda-gece başına karbon ayak izine dönüşür.', 'Your monthly consumption and occupancy, combined with our measurement partner’s approved data, become a carbon footprint per room-night.')}
        actions={
          <>
            <ButtonLink href={p.links.profile} variant="secondary">{t('Tesis profili', 'Property profile')}</ButtonLink>
            {lastEntry && <ButtonLink href={p.links.period(last)}>{locale === 'en' ? `${formatPeriod(last, locale)} data` : `${formatPeriod(last)} verileri`}</ButtonLink>}
          </>
        }
      />

      {p.statusError && <Notice tone="warning" title={t('Bağlantı durumu alınamadı', 'The connection status could not be loaded')}>{p.statusError}</Notice>}
      {notReady && (
        <Notice tone="info" title={isLinkMissing(submit) ? t('Ölçüm ortağı bağlantısı yok', 'No measurement partner connection') : undefined}>
          {notReady}
          {isLinkMissing(submit) && t(' Bu sırada doluluğu kaydedebilir ve tesis profilini doldurabilirsiniz; destek için Green Gold ekibine yazın.', ' Meanwhile you can save occupancy and complete the property profile; contact the Green Gold team for support.')}
        </Notice>
      )}
      {calcNote && (
        <Notice tone="info" actions={calc && !calc.ready && calc.reason === 'profile' ? <ButtonLink href={p.links.profile} size="sm" variant="secondary">{t('Profili doldur', 'Complete the profile')}</ButtonLink> : undefined}>
          {calcNote}
        </Notice>
      )}
      {attention.length > 0 && (
        <Notice tone="warning" title={t('İşlem bekleyen kayıtlar var', 'Some records need attention')}>
          {attention.map((e, i) => (
            <span key={e.period}>
              {i > 0 && ', '}
              <Link className={styles.textLink} href={p.links.period(e.period)}>{formatPeriod(e.period, locale)}</Link>
            </span>
          ))}
          {t(': reddedilen veya sonucu belirsiz kayıtları kontrol edin.', ': check rejected records or records with an unknown outcome.')}
        </Notice>
      )}
      {p.periodsError && <Notice tone="danger" title={t('Dönemler alınamadı', 'The periods could not be loaded')}>{p.periodsError}</Notice>}
      {p.periods && !p.periods.schema_ready && (
        <Notice tone="info">{t('Karbon ölçümü bu ortamda henüz etkin değil.', 'Carbon measurement is not enabled in this environment yet.')}</Notice>
      )}

      <div className={styles.pageBar}>
        <SegmentedTabs
          label={t('Yıl', 'Year')}
          activeKey={String(p.year)}
          items={p.years.map((y) => ({ key: String(y), label: String(y), href: p.links.year(y) }))}
        />
        <span className={styles.small}>{t('Durumlar Green Gold kayıtlarından; onay bilgisi hesap sırasında ölçüm ortağından alınır.', 'Statuses come from Green Gold records; approval details are read from the measurement partner during calculation.')}</span>
      </div>

      {p.periods?.schema_ready && (
        <Card as="section" aria-labelledby="months-title">
          <CardHeader id="months-title" title={locale === 'en' ? `${p.year} periods` : `${p.year} dönemleri`} description={t('Tamamlanmış ayları açıp veri girin.', 'Open completed months to enter data.')} />
          <ul className={styles.months}>
            {entries.map((e) => <MonthCard key={e.period} entry={e} p={p} current={e.period === last} locale={locale} />)}
          </ul>
        </Card>
      )}

      {measured.length > 0 && (
        <Card as="section" aria-labelledby="trend-title">
          <CardHeader id="trend-title" title={locale === 'en' ? `${p.year} calculated monthly emissions` : `${p.year} aylık hesaplanan emisyon`} description={t('Hesaplanmış aylar · tesis toplamı', 'Calculated months · property total')} />
          <ColumnChart
            caption={locale === 'en' ? `${p.year} monthly property emissions` : `${p.year} aylık tesis emisyonu`}
            data={entries.map((e) => ({
              key: e.period,
              label: monthShort(e.period, locale),
              value: e.measurement?.total_tonnes ?? null,
              valueText: tonnes(e.measurement?.total_tonnes, locale) ?? t('Hesap yok', 'No calculation'),
              current: e.period === last,
            }))}
          />
        </Card>
      )}
    </div>
  );
}

function MonthCard({ entry, p, current, locale }: { entry: PeriodListEntry; p: MeasurementViewProps; current: boolean; locale: Locale }) {
  const t = (tr: string, en: string) => tx(locale, tr, en);
  // Misafir ekranındaki ölçüm bu dönemdense durum her zaman "Yayında" (UX-3.10 ile tutarlı).
  const view = entry.measurement?.is_active ? periodStatusView('published', locale) : periodStatusView(periodUiStatus(entry), locale);
  const open = periodEditability(entry.period, p.now) === 'open';
  const sent = entry.records.accepted + entry.records.rejected + entry.records.outcome_unknown + entry.records.sending;
  const body = (
    <>
      <span className={styles.monthName}>{formatPeriod(entry.period, locale)}</span>
      <span className={styles.inlineRow}>
        <StatusPill tone={view.tone}>{view.label}</StatusPill>
        {entry.needs_attention && <StatusPill tone="danger">{t('Kontrol gerekli', 'Needs checking')}</StatusPill>}
      </span>
      <span className={styles.small}>
        {entry.occupied_room_nights ? `${formatNumber(entry.occupied_room_nights, 0, locale)} ${t('oda-gece', 'room-nights')}` : open ? t('Doluluk girilmedi', 'Occupancy not entered') : view.help}
        {sent > 0 ? ` · ${sent} ${t('kalem', sent === 1 ? 'item' : 'items')}` : ''}
      </span>
      {entry.measurement?.total_tonnes != null && <span className={styles.monthValue}>{tonnes(entry.measurement.total_tonnes, locale)}</span>}
    </>
  );
  return (
    <li>
      {open ? (
        <Link href={p.links.period(entry.period)} className={`${styles.month} ${current ? styles.monthCurrent : ''}`}>{body}</Link>
      ) : (
        <div className={`${styles.month} ${styles.monthMuted}`} aria-disabled="true">{body}</div>
      )}
    </li>
  );
}
