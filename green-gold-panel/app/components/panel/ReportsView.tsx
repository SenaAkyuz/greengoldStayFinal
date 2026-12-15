import Link from '@/lib/i18n/link';
import type { ContributionsSummary, DailyInteraction, DashboardReport } from '@/lib/api';
import { RANGE_LABELS, RANGE_LABELS_EN, type RangeKey } from '@/lib/range';
import { intlLocale, tx, type Locale } from '@/lib/i18n/locale';
import { formatNumber, formatPercent } from '@/lib/carbon-ui/status';
import { formatRange } from '@/lib/panel/overview';
import { dayLabel, deltaText, fmtMax, metricGlossary, safeRatio } from '@/lib/panel/report';
import {
  Card,
  CardHeader,
  CardStrip,
  ColumnChart,
  EmptyState,
  MetricGrid,
  Notice,
  PageHeader,
  SegmentedTabs,
  StatusPill,
} from '../ui';
import { IconArrow } from './icons';
import styles from './panel.module.css';

const RANGES: RangeKey[] = ['month', '7d', '30d'];

export interface ReportsData {
  report: DashboardReport | null;
  /** Önceki dönem (karşılaştırma); okunamadıysa null. */
  previous: DashboardReport | null;
  daily: DailyInteraction | null;
  contributions: ContributionsSummary | null;
  error?: string | null;
}

function money(minor: number, currency: string, locale: Locale = 'tr') {
  return new Intl.NumberFormat(intlLocale(locale), { style: 'currency', currency, maximumFractionDigits: 2 }).format(minor / 100);
}

/**
 * RAPORLAR (UX-5.x). Üç kavram AYRI kartlarda: katkı niyeti (widget),
 * gerçek ödeme (rezervasyon sistemi) ve tahmini emisyon. Oranların paydası
 * 0 ise "—"; tarihler Türkçe; grafik ve karşılaştırma yalnız API verisinden.
 */
export function ReportsView({
  data,
  range,
  rangeHref,
  exportHref,
  links,
  locale = 'tr',
}: {
  data: ReportsData;
  range: RangeKey;
  rangeHref: (r: RangeKey) => string;
  exportHref: string;
  links: { integration: string; carbon: string; payments: string };
  locale?: Locale;
}) {
  const t = (tr: string, en: string) => tx(locale, tr, en);
  const n = (v: number | null | undefined, d = 0) => formatNumber(v, d, locale);
  const pct = (v: number | null | undefined, d = 0) => formatPercent(v, d, locale);
  const { report, previous, daily, contributions, error } = data;
  const s = report?.summary ?? null;
  const stages = report?.funnel.stages ?? null;
  const p = previous?.funnel.stages ?? null;
  const periodText = formatRange(report?.period, locale);
  const prevText = formatRange(previous?.period, locale);
  const compare = (cur: number | null | undefined, prev: number | null | undefined) => {
    const d = deltaText(cur, prev, locale);
    return d && prevText ? `${d} · ${t('önceki dönem', 'previous period')} ${n(prev ?? 0)}` : null;
  };
  const selRate = stages ? safeRatio(stages.selected, stages.viewed) : null;
  const e2eRate = stages ? safeRatio(stages.clicked, stages.viewed) : null;
  const hasRealPayments = !!contributions && contributions.contributions_count + contributions.pending_count > 0;

  return (
    <div className={styles.stack}>
      <PageHeader
        size="compact"
        eyebrow={t('Veri özeti', 'Data summary')}
        title={t('Raporlar', 'Reports')}
        description={`${t('Misafir etkileşimi, katkı niyeti ve emisyon', 'Guest engagement, contribution intent and emissions')}${periodText ? ` · ${periodText}` : ''}. ${t('Saatler otelin saat dilimine göredir.', 'Times are in the hotel’s time zone.')}`}
        actions={
          <a href={exportHref} className={styles.csvLink} download>
            {t('CSV indir', 'Download CSV')} <span className={styles.small}>{t('(Excel uyumlu)', '(Excel compatible)')}</span>
          </a>
        }
      />
      <div className={styles.pageBar}>
        <SegmentedTabs
          label={t('Tarih aralığı', 'Date range')}
          activeKey={range}
          items={RANGES.map((r) => ({ key: r, label: (locale === 'en' ? RANGE_LABELS_EN : RANGE_LABELS)[r], href: rangeHref(r) }))}
        />
        {prevText && <span className={styles.small}>{t('Karşılaştırma:', 'Compared with:')} {prevText}</span>}
      </div>

      {error && <Notice tone="warning" title={t('Rapor yüklenemedi', 'The report could not be loaded')}>{error}. {t('API sunucusunun çalıştığından emin olun.', 'Make sure the API server is running.')}</Notice>}

      {report && s && stages && (
        <>
          <Card padding="none" as="section" aria-labelledby="eng-title">
            <CardStrip
              title={<span id="eng-title">{t('Misafir etkileşimi · katkı niyeti', 'Guest engagement · contribution intent')}</span>}
              subtitle={t('Tekil oturum · widget verisi · ödeme değildir', 'Unique sessions · widget data · not payments')}
            />
            <MetricGrid
              items={[
                { key: 'v', label: t('Görüntülenme', 'Views'), value: n(stages.viewed), hint: compare(stages.viewed, p?.viewed) ?? t('Misafir ekranını gören oturum', 'Sessions that saw the guest screen') },
                { key: 's', label: t('Katkı seçimi', 'Contribution choices'), value: n(stages.selected), hint: compare(stages.selected, p?.selected) ?? t('Seçeneği işaretleyen oturum', 'Sessions that ticked the option') },
                { key: 'c', label: t('Katkı niyeti', 'Contribution intent'), value: n(stages.clicked), hint: compare(stages.clicked, p?.clicked) ?? t('Tercihini kaydeden oturum', 'Sessions that saved a preference') },
                { key: 'r', label: t('Seçim oranı', 'Selection rate'), value: pct(selRate, 1), hint: selRate === null ? t('Görüntülenme yok — oran hesaplanmaz', 'No views — rate not calculated') : t('Katkı seçimi / görüntülenme', 'Contribution choices / views') },
              ]}
            />
            <div className={styles.reportFoot}>
              <span>{t('Uçtan uca oran:', 'End-to-end rate:')} <strong>{pct(e2eRate, 1) ?? '—'}</strong> <span className={styles.small}>{t('(katkı niyeti / görüntülenme)', '(contribution intent / views)')}</span></span>
              <details className={`${styles.details} ${styles.detailsInline}`}>
                <summary>{t('Bu metrikler ne anlama gelir?', 'What do these metrics mean?')}</summary>
                <dl className={styles.glossary}>
                  {metricGlossary(locale).map((g) => (
                    <div key={g.term}><dt>{g.term}</dt><dd>{g.text}</dd></div>
                  ))}
                </dl>
              </details>
            </div>
          </Card>

          <Card as="section" aria-labelledby="daily-title">
            <CardHeader
              id="daily-title"
              title={t('Günlük görüntülenme', 'Daily views')}
              headingLevel={2}
              description={t('Her gün misafir ekranını gören tekil oturum sayısı. Koyu sütun: katkı niyeti olan gün.', 'Unique sessions that saw the guest screen each day. Dark bars: days with contribution intent.')}
            />
            {daily && daily.days.some((d) => d.viewed > 0) ? (
              <ColumnChart
                caption={t('Günlük görüntülenme (tekil oturum)', 'Daily views (unique sessions)')}
                legendLabels={{ on: t('Görüntülenme', 'Views'), current: t('Katkı niyeti olan gün', 'Day with contribution intent'), missing: null }}
                data={daily.days.map((d) => ({
                  key: d.date,
                  label: dayLabel(d.date, locale),
                  value: d.viewed,
                  valueText: locale === 'en' ? `${n(d.viewed)} views · ${n(d.selected)} choices · ${n(d.clicked)} contribution intents` : `${n(d.viewed)} görüntülenme · ${n(d.selected)} seçim · ${n(d.clicked)} katkı niyeti`,
                  current: d.clicked > 0,
                }))}
              />
            ) : (
              <EmptyState
                illustration="chart"
                headingLevel={3}
                title={t('Bu dönemde görüntülenme yok', 'No views in this period')}
                description={daily ? t('Widget sitenizde göründükçe günlük seri burada oluşur.', 'The daily series builds up here as the widget appears on your site.') : t('Günlük seri şu anda alınamadı.', 'The daily series could not be loaded right now.')}
                actions={<Link className={styles.textLink} href={links.integration}>{t('Entegrasyonu kontrol edin', 'Check the integration')} <IconArrow /></Link>}
              />
            )}
          </Card>

          <div className={`${styles.grid3} ${styles.twoUp}`}>
            <Card as="section" aria-labelledby="pay-title">
              <CardHeader
                id="pay-title"
                title={t('Gerçek ödeme', 'Actual payments')}
                headingLevel={2}
                description={t('Yalnız rezervasyon sisteminin bildirdiği tahsilatlar. Katkı niyetinden ayrıdır.', 'Only payments reported by the booking system. Separate from contribution intent.')}
                actions={<StatusPill tone="neutral" dot={false}>{t('Faz 2', 'Phase 2')}</StatusPill>}
              />
              {hasRealPayments && contributions ? (
                <dl className={styles.facts}>
                  {contributions.totals.map((t) => (
                    <div key={t.currency}><dt>{tx(locale, 'Net tahsil edilen', 'Net collected')} ({t.currency})</dt><dd>{money(t.net_contribution_minor, t.currency, locale)}</dd></div>
                  ))}
                  <div><dt>{t('Tahsilatı bekleyen kayıt', 'Records awaiting collection')}</dt><dd>{n(contributions.pending_count)}</dd></div>
                </dl>
              ) : (
                <p className={styles.small}>
                  {t('Henüz bağlı bir rezervasyon sistemi tahsilat bildirmedi. Widget’taki “katkı niyeti” bir ödeme değildir; gerçek tahsilat rezervasyon sistemi üzerinden yapılır.', 'No connected booking system has reported a payment yet. A “contribution intent” in the widget is not a payment; actual payments are collected through the booking system.')}{' '}
                  <Link className={styles.textLink} href={links.payments}>{t('Tahsilatlar', 'Payments')}</Link>
                </p>
              )}
            </Card>
            <Card as="section" aria-labelledby="co2-title">
              <CardHeader
                id="co2-title"
                title={t('Emisyon', 'Emissions')}
                headingLevel={2}
                description={t('Katkı niyeti bildiren konaklamaların emisyonu.', 'Emissions of stays with a contribution intent.')}
                actions={<Link className={styles.textLink} href={links.carbon}>{t('Yöntem', 'Method')} <IconArrow /></Link>}
              />
              <p className={styles.big}>
                {fmtMax(report.carbon.estimated_co2_kg, 1, locale) ?? '—'}<span>kg CO₂e</span>
              </p>
              <p className={`${styles.small} ${styles.gapTopSm}`}>
                {n(report.carbon.total_selected_nights) ?? '—'} {t('oda-gece', 'room-nights')} × {fmtMax(report.carbon.co2_per_night_kg, 3, locale) ?? '—'} {t('kg CO₂e/oda-gece.', 'kg CO₂e/room-night.')}
                {previous ? ` ${t('Önceki dönem:', 'Previous period:')} ${fmtMax(previous.carbon.estimated_co2_kg, 1, locale)} kg CO₂e.` : ''}
              </p>
            </Card>
          </div>
        </>
      )}
    </div>
  );
}
