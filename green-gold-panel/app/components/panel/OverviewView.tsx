import Link from '@/lib/i18n/link';
import type {
  ContributionsSummary,
  DashboardReport,
  HotelInfo,
  IntegrationHealthSummary,
} from '@/lib/api';
import { RANGE_LABELS, RANGE_LABELS_EN, type RangeKey } from '@/lib/range';
import { intlLocale, tx, type Locale } from '@/lib/i18n/locale';
import { formatEmission, formatNumber, formatPercent, formatPeriod } from '@/lib/carbon-ui/status';
import type { ConnectHubStatus, PeriodList } from '@/lib/connecthub/types';
import {
  formatRange,
  integrationBadge,
  overviewHeadline,
  providerLabel,
  type NextAction,
  type OverviewLinks,
} from '@/lib/panel/overview';
import { fmtMax } from '@/lib/panel/report';
import {
  BarList,
  ButtonLink,
  Card,
  CardBody,
  CardHeader,
  CardStrip,
  EmptyState,
  HeroBand,
  MetricGrid,
  Notice,
  SegmentedTabs,
  StatusPill,
} from '../ui';
import { IconArrow } from './icons';
import styles from './panel.module.css';

const RANGES: RangeKey[] = ['month', '7d', '30d'];

function money(minor: number, currency: string, locale: Locale = 'tr') {
  return new Intl.NumberFormat(intlLocale(locale), { style: 'currency', currency, maximumFractionDigits: 2 }).format(minor / 100);
}
/** Misafir ekranındaki tahminin kaynağı (yalnız API'deki sağlayıcı alanından). */
export function pricingSourceLabel(provider: string | undefined | null, locale: Locale = 'tr'): string {
  const t = (tr: string, en: string) => tx(locale, tr, en);
  switch (provider) {
    case 'threepmetrics':
      return t('Ölçüm ortağının onaylı verisi (3P Metrics)', 'Measurement partner’s approved data (3P Metrics)');
    case 'hotel-input-demo':
      return t('Otelin girdiği tüketim verisi', 'Consumption data entered by the hotel');
    case 'greenview-demo':
      return t('Bölgesel ortalama', 'Regional average');
    default:
      return t('Henüz seçilmedi', 'Not selected yet');
  }
}
function dateTime(iso: string | null, locale: Locale = 'tr') {
  if (!iso) return null;
  return new Intl.DateTimeFormat(intlLocale(locale), {
    day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Istanbul',
  }).format(new Date(iso));
}

export interface OverviewData {
  hotel: HotelInfo | null;
  report: DashboardReport | null;
  contributions: ContributionsSummary | null;
  integrations: IntegrationHealthSummary | null;
  nextActions: NextAction[];
  /** Karbon ölçümü bağlantı durumu (okunamadıysa null). */
  carbonStatus?: ConnectHubStatus | null;
  /** Ölçüm dönemleri — yayındaki ölçümü bulmak için (okunamadıysa null). */
  periods?: PeriodList | null;
  /** Rapor veya otel bilgisi alınamadıysa API iletisi. */
  loadError?: string | null;
}

/**
 * GENEL BAKIŞ — misafir tarafı performansı (karbon ölçümünden ayrı).
 * Yalnız /dashboard/report, /contributions-summary, /hotel ve
 * /integration-health alanları gösterilir; olmayan veri "—".
 * Gerçek sayfa (`/`) ve önizleme (`/onizleme/panel`) bu bileşeni ORTAK
 * kullanır; fark yalnız veri kaynağı ve bağlantı adresleridir.
 */
export function OverviewView({
  data,
  range,
  rangeHref,
  links,
  locale = 'tr',
}: {
  data: OverviewData;
  range: RangeKey;
  rangeHref: (range: RangeKey) => string;
  links: OverviewLinks;
  locale?: Locale;
}) {
  const t = (tr: string, en: string) => tx(locale, tr, en);
  const n = (v: number | null | undefined, d = 0) => formatNumber(v, d, locale);
  const pct = (v: number | null | undefined, d = 0) => formatPercent(v, d, locale);
  const { hotel, report, contributions, integrations, nextActions, loadError, carbonStatus, periods } = data;
  const activeMeasurement = periods?.schema_ready
    ? [...periods.periods].reverse().find((e) => e.measurement?.is_active) ?? null
    : null;
  const lastMeasured = periods?.schema_ready
    ? [...periods.periods].reverse().find((e) => e.measurement?.total_tonnes != null) ?? null
    : null;
  const s = report?.summary ?? null;
  const conversion = s && s.views > 0 ? s.selections / s.views : null;
  const headline = overviewHeadline(hotel?.hotel_name, report, locale);
  const periodText = formatRange(report?.period, locale);
  const hasContributions =
    !!contributions && contributions.pending_count + contributions.contributions_count > 0;
  const integration = integrations?.integrations[0] ?? null;

  return (
    <div className={styles.stack}>
      <div className={styles.pageBar}>
        <SegmentedTabs
          label={t('Tarih aralığı', 'Date range')}
          activeKey={range}
          items={RANGES.map((r) => ({ key: r, label: (locale === 'en' ? RANGE_LABELS_EN : RANGE_LABELS)[r], href: rangeHref(r) }))}
        />
        {periodText && <span className={styles.small}>{t('Dönem:', 'Period:')} {periodText} · {t('otel saat dilimine göre', 'in the hotel’s time zone')}</span>}
      </div>

      {loadError && (
        <Notice tone="warning" title={t('Veriler yüklenemedi', 'Data could not be loaded')}>
          {loadError}. {t('API sunucusunun çalıştığından emin olun.', 'Make sure the API server is running.')}
        </Notice>
      )}

      <HeroBand
        eyebrow={t('Sürdürülebilir konaklama', 'Sustainable stay')}
        title={<>{headline.lead} <em>{headline.emphasis}</em></>}
        lead={t('Misafir ekranındaki gönüllü katkı seçimlerinin özeti. Widget etkileşimine dayanır; ödeme veya tahsilat göstermez.', 'A summary of voluntary contribution choices on the guest screen. Based on widget interactions; it does not show payments.')}
        actions={
          <>
            <ButtonLink href={links.guestPreview} variant="inverse">{t('Misafir ekranını önizle', 'Preview the guest screen')}</ButtonLink>
            <ButtonLink href={links.funnel}>{t('Dönüşüm hunisi', 'Conversion funnel')}</ButtonLink>
          </>
        }
        stats={[
          { key: 'views', label: t('Widget görüntülenme (oturum)', 'Widget views (sessions)'), value: s ? n(s.views) : null },
          { key: 'sel', label: t('Katkı seçimi (oturum)', 'Contribution choices (sessions)'), value: s ? n(s.selections) : null },
          {
            key: 'co2',
            label: t('Seçilen konaklamaların emisyonu', 'Emissions of selected stays'),
            value: report ? n(report.carbon.estimated_co2_kg) : null,
            unit: 'kg CO₂e',
          },
        ]}
      />

      {report && s && s.views === 0 && (
        <Card as="section" aria-labelledby="empty-title">
          <EmptyState
            illustration="chart"
            title={<span id="empty-title">{t('Bu dönemde henüz misafir etkileşimi yok', 'No guest interaction in this period yet')}</span>}
            headingLevel={2}
            description={t('Widget sitenize eklenip ilk misafir onu gördüğünde görüntülenme, seçim ve dönüşüm burada görünür. Aşağıdaki adımları tamamlayın.', 'Once the widget is on your site and the first guest sees it, views, choices and conversion appear here. Complete the steps below.')}
            actions={<ButtonLink href={links.integration}>{t('Entegrasyon kodunu kullanın', 'Use the integration code')}</ButtonLink>}
          />
          <ul className={`${styles.checklist} ${styles.gapTop}`}>
            <li className={styles.checkRow}>
              <span>{t('İzinli domain eklendi', 'Allowed domain added')}</span>
              <StatusPill tone={hotel && hotel.allowed_origins.length > 0 ? 'success' : 'neutral'}>
                {hotel && hotel.allowed_origins.length > 0 ? t('Tamam', 'Done') : t('Bekliyor', 'Waiting')}
              </StatusPill>
            </li>
            <li className={styles.checkRow}>
              <span>{t('Otel aktifleştirildi', 'Hotel activated')}</span>
              <StatusPill tone={hotel?.status === 'active' ? 'success' : 'neutral'}>
                {hotel?.status === 'active' ? t('Tamam', 'Done') : t('Bekliyor', 'Waiting')}
              </StatusPill>
            </li>
            <li className={styles.checkRow}>
              <span>{t('İlk etkileşim', 'First interaction')}</span>
              <StatusPill tone="pending">{t('Bekleniyor', 'Pending')}</StatusPill>
            </li>
          </ul>
        </Card>
      )}

      {report && s && s.views > 0 && (
        <Card padding="none" as="section" aria-labelledby="engagement-title">
          <CardStrip
            title={<span id="engagement-title">{t('Misafir etkileşimi', 'Guest engagement')}</span>}
            subtitle={t('Widget oturumları · seçilen tarih aralığı', 'Widget sessions · selected date range')}
            actions={<Link className={styles.textLink} href={links.funnel}>{t('Tüm dönüşüm hunisi', 'Full conversion funnel')} <IconArrow /></Link>}
          />
          <MetricGrid
            items={[
              { key: 'vs', label: t('Seçim oranı', 'Selection rate'), value: pct(conversion, 1), hint: t('Katkı seçimi / görüntülenme', 'Contribution choices / views') },
              {
                key: 'sb',
                label: t('Butona geçiş', 'Button click-through'),
                value: report.funnel.stages.selected > 0 ? pct(report.funnel.rates.select_to_button_pct / 100, 1) : null,
                hint: t('Katkı ekle / katkı seçimi', 'Add contribution / contribution choices'),
              },
              { key: 'vb', label: t('Uçtan uca dönüşüm', 'End-to-end conversion'), value: pct(report.funnel.rates.view_to_button_pct / 100, 1), hint: t('Katkı ekle / görüntülenme', 'Add contribution / views') },
            ]}
          />
          <CardBody className={styles.bodyRule}>
            <div className={styles.reportBody}>
              <div>
                <h2 className={styles.h3}>{t('Katkı hunisi', 'Contribution funnel')}</h2>
                <BarList
                  layout="stacked"
                  label={t('Widget etkileşim hunisi', 'Widget interaction funnel')}
                  rows={[
                    { key: 'v', label: t('Widget görüntülendi', 'Widget viewed'), primary: report.funnel.stages.viewed, valueText: n(report.funnel.stages.viewed) ?? '—' },
                    { key: 's', label: t('Katkı seçeneği işaretlendi', 'Contribution option ticked'), primary: report.funnel.stages.selected, valueText: n(report.funnel.stages.selected) ?? '—' },
                    { key: 'c', label: t('Katkı ekle butonuna basıldı', 'Add contribution pressed'), primary: report.funnel.stages.clicked, valueText: n(report.funnel.stages.clicked) ?? '—' },
                  ]}
                />
                <p className={`${styles.small} ${styles.gapTop}`}>{t('Oturum bazlı etkileşim akışı — ödeme veya rezervasyon onayını göstermez.', 'Session-based interaction flow — it does not show payments or booking confirmations.')}</p>
              </div>
              <div className={styles.highlight}>
                <div>
                  <p className={styles.muted}>{t('Seçilen konaklamaların emisyonu', 'Emissions of selected stays')}</p>
                  <p className={styles.big}>{n(report.carbon.estimated_co2_kg) ?? '—'}<span>kg CO₂e</span></p>
                  <p className={`${styles.small} ${styles.gapTopSm}`}>
                    {n(report.carbon.total_selected_nights) ?? '—'} {t('oda-gece', 'room-nights')} × {fmtMax(report.carbon.co2_per_night_kg, 3, locale) ?? '—'} {t('kg CO₂e/oda-gece.', 'kg CO₂e/room-night.')}
                  </p>
                </div>
                <Link className={styles.textLink} href={links.carbon}>{t('Hesap yöntemi', 'Calculation method')} <IconArrow /></Link>
              </div>
            </div>
          </CardBody>
        </Card>
      )}

      {hotel && (
        <div className={`${styles.grid3} ${styles.twoUp}`}>
          <Card as="section" aria-labelledby="price-title">
            <CardHeader
              id="price-title"
              title={t('Misafir ekranındaki katkı', 'Contribution on the guest screen')}
              headingLevel={2}
              description={t('Misafirin şu anda gördüğü gecelik değerler.', 'The nightly values guests currently see.')}
              actions={<Link className={styles.textLink} href={links.guestPreview}>{t('Önizle', 'Preview')} <IconArrow /></Link>}
            />
            <dl className={styles.facts}>
              <div><dt>{t('Gecelik gönüllü katkı', 'Voluntary contribution per night')}</dt><dd>{new Intl.NumberFormat(intlLocale(locale), { style: 'currency', currency: hotel.currency || 'EUR', maximumFractionDigits: 4 }).format(hotel.amount_per_night)}</dd></div>
              <div><dt>{t('Emisyon / oda-gece', 'Emissions / room-night')}</dt><dd>{hotel.estimated_co2_per_night_kg > 0 ? `${fmtMax(hotel.estimated_co2_per_night_kg, 3, locale)} kg CO₂e` : '—'}</dd></div>
              <div><dt>{t('Değerin kaynağı', 'Source of the value')}</dt><dd>{pricingSourceLabel(hotel.carbon_pricing?.provider, locale)}</dd></div>
              <div>
                <dt>{t('Widget durumu', 'Widget status')}</dt>
                <dd><StatusPill tone={hotel.status === 'active' ? 'success' : 'neutral'}>{hotel.status === 'active' ? t('Yayında', 'Live') : t('Kapalı', 'Off')}</StatusPill></dd>
              </div>
            </dl>
          </Card>
          <Card as="section" aria-labelledby="measure-title">
            <CardHeader
              id="measure-title"
              title={t('Karbon ölçümü', 'Carbon measurement')}
              headingLevel={2}
              description={t('Ölçüm ortağının onaylı verileriyle yapılan aylık hesaplar.', 'Monthly calculations from the measurement partner’s approved data.')}
              actions={<Link className={styles.textLink} href={links.measurement}>{t('Dönemler', 'Periods')} <IconArrow /></Link>}
            />
            <dl className={styles.facts}>
              <div>
                <dt>{t('Ölçüm ortağı bağlantısı', 'Measurement partner connection')}</dt>
                <dd>
                  {carbonStatus === undefined || carbonStatus === null
                    ? '—'
                    : <StatusPill tone={carbonStatus.link ? 'success' : 'neutral'}>{carbonStatus.link ? t('Bağlı', 'Connected') : t('Bağlı değil', 'Not connected')}</StatusPill>}
                </dd>
              </div>
              <div>
                <dt>{t('Misafir ekranındaki ölçüm', 'Measurement on the guest screen')}</dt>
                <dd>{activeMeasurement ? <><StatusPill tone="success">{t('Yayında', 'Live')}</StatusPill> {formatPeriod(activeMeasurement.period, locale)}</> : t('Yok', 'None')}</dd>
              </div>
              <div>
                <dt>{t('Son hesaplanan dönem', 'Last calculated period')}</dt>
                <dd>
                  {lastMeasured
                    ? `${formatPeriod(lastMeasured.period, locale)} · ${formatEmission((lastMeasured.measurement?.total_tonnes ?? 0) * 1000, locale).value} ${formatEmission((lastMeasured.measurement?.total_tonnes ?? 0) * 1000, locale).unit}`
                    : t('Henüz yok', 'None yet')}
                </dd>
              </div>
            </dl>
          </Card>
        </div>
      )}

      <div className={hasContributions && contributions ? styles.grid3 : `${styles.grid3} ${styles.twoUp}`}>
        {hasContributions && contributions && (
          <Card as="section" aria-labelledby="res-title">
            <CardHeader
              id="res-title"
              title={t('Rezervasyon katkıları', 'Booking contributions')}
              headingLevel={2}
              description={t('Rezervasyon sisteminden gelen katkılar; widget sayılarından ayrıdır.', 'Contributions reported by the booking system; separate from widget counts.')}
              actions={<Link className={styles.textLink} href={links.payments}>{t('Ayrıntılar', 'Details')} <IconArrow /></Link>}
            />
            <dl className={styles.facts}>
              {contributions.totals.map((t) => (
                <div key={`net-${t.currency}`}>
                  <dt>{tx(locale, 'Net tahsil edilen', 'Net collected')}{contributions.totals.length > 1 ? ` (${t.currency})` : ''}</dt>
                  <dd>{money(t.net_contribution_minor, t.currency, locale)}</dd>
                </div>
              ))}
              {contributions.totals.map((t) => (
                <div key={`pending-${t.currency}`}>
                  <dt>{tx(locale, 'Tahsilatı bekleyen', 'Awaiting collection')}{contributions.totals.length > 1 ? ` (${t.currency})` : ''}</dt>
                  <dd>{money(t.pending_total_minor, t.currency, locale)}</dd>
                </div>
              ))}
              <div><dt>{t('Bekleyen katkı', 'Pending contributions')}</dt><dd>{n(contributions.pending_count)}</dd></div>
              <div><dt>{t('Tahsil/iade kaydı', 'Collection/refund records')}</dt><dd>{n(contributions.contributions_count)}</dd></div>
            </dl>
          </Card>
        )}
        <Card as="section" aria-labelledby="int-title">
          <CardHeader
            id="int-title"
            title={t('Entegrasyon', 'Integration')}
            headingLevel={2}
            description={t('Embed kodu, izinli domainler ve rezervasyon sistemi bildirimleri.', 'Embed code, allowed domains and booking system notifications.')}
            actions={<Link className={styles.textLink} href={links.integration}>{t('Entegrasyon', 'Integration')} <IconArrow /></Link>}
          />
          {integration ? (
            <dl className={styles.facts}>
              <div>
                <dt>{t('Sağlayıcı', 'Provider')}</dt>
                <dd>
                  {providerLabel(integration.provider)}{' '}
                  <StatusPill tone={integrationBadge(integration, locale).tone}>{integrationBadge(integration, locale).label}</StatusPill>
                </dd>
              </div>
              <div><dt>{t('Son bildirim', 'Last notification')}</dt><dd>{dateTime(integration.last_delivery_at, locale) ?? t('Henüz yok', 'None yet')}</dd></div>
              <div>
                <dt>{t('İmza doğrulaması', 'Signature verification')}</dt>
                <dd>
                  {integration.last_delivery_signature_verified === null
                    ? '—'
                    : integration.last_delivery_signature_verified
                      ? t('Doğrulandı', 'Verified')
                      : t('Doğrulanmadı', 'Not verified')}
                </dd>
              </div>
            </dl>
          ) : (
            <p className={styles.small}>
              {integrations ? t('Henüz bağlı bir rezervasyon sistemi yok.', 'No booking system is connected yet.') : t('Entegrasyon durumu şu anda alınamadı.', 'The integration status could not be loaded right now.')}
            </p>
          )}
        </Card>
        <Card as="section" variant="muted" aria-labelledby="next-title">
          <CardHeader id="next-title" title={t('Sıradaki işlemler', 'Next steps')} headingLevel={2} />
          {nextActions.length === 0 && <p className={styles.small}>{t('Şu anda bekleyen bir işlem yok.', 'Nothing needs your attention right now.')}</p>}
          <ul className={styles.todo}>
            {nextActions.map((a) => (
              <li key={a.key}>
                <Link href={a.href}>
                  <span>{a.label}</span>
                  {a.status ? <StatusPill tone={a.status.tone}>{a.status.label}</StatusPill> : <IconArrow />}
                </Link>
              </li>
            ))}
          </ul>
        </Card>
      </div>
    </div>
  );
}
