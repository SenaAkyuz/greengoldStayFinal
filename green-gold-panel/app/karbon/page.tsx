import Link from '@/lib/i18n/link';
import { requireAccessToken } from '@/lib/auth';
import { getHotel, getCarbonSummary } from '@/lib/api';
import { RANGE_LABELS, RANGE_LABELS_EN, normalizeRange, type RangeKey } from '@/lib/range';
import { formatNumber } from '@/lib/carbon-ui/status';
import { formatRange } from '@/lib/panel/overview';
import { fmtMax } from '@/lib/panel/report';
import { Card, CardHeader, EmptyState, HeroBand, Notice, SegmentedTabs } from '../components/ui';
import { HotelPanelFrame } from '../components/panel/HotelPanelFrame';
import { pricingSourceLabel } from '../components/panel/OverviewView';
import { IconArrow } from '../components/panel/icons';
import styles from '../components/panel/panel.module.css';
import { getLocale } from '@/lib/i18n/server';
import { tx } from '@/lib/i18n/locale';

const RANGES: RangeKey[] = ['month', '7d', '30d'];

/**
 * Karbon etkisi (UX-5.6 / 5.7 / 5.8): katkı niyeti bildiren konaklamaların
 * TAHMİNİ emisyonu, yöntemi ve ağaç-yılı göstergesinin dayanağı. Ödeme ya da
 * doğrulanmış dengeleme göstermez; birim her yerde kg CO₂e.
 */
export default async function CarbonPage({
  searchParams,
}: {
  searchParams: Promise<{ range?: string | string[] }>;
}) {
  const token = await requireAccessToken();
  const locale = await getLocale();
  const t = (tr: string, en: string) => tx(locale, tr, en);
  const sp = await searchParams;
  const range = normalizeRange(Array.isArray(sp.range) ? sp.range[0] : sp.range);

  const [carbonRes, hotelRes] = await Promise.all([getCarbonSummary(token, range), getHotel(token)]);
  const hotel = hotelRes.data;
  const carbon = carbonRes.data;
  const loadError = carbonRes.error ?? hotelRes.error;
  const isEmpty = !!carbon && carbon.contributions_count === 0;
  const periodText = formatRange(carbon?.period, locale);

  return (
    <HotelPanelFrame hotelName={hotel?.hotel_name} city={hotel?.city} title={t('Karbon etkisi', 'Carbon impact')} isDemo={hotel?.role === 'demo_viewer'}>
      <div className={`gg-page gg-page--framed ${styles.stack}`}>
        <div className={styles.pageBar}>
          <SegmentedTabs
            label={t('Tarih aralığı', 'Date range')}
            activeKey={range}
            items={RANGES.map((r) => ({ key: r, label: (locale === 'en' ? RANGE_LABELS_EN : RANGE_LABELS)[r], href: r === 'month' ? '/karbon' : `/karbon?range=${r}` }))}
          />
          {periodText && <span className={styles.small}>{t('Dönem:', 'Period:')} {periodText}</span>}
        </div>

        {loadError && <Notice tone="warning" title={t('Veriler yüklenemedi', 'Data could not be loaded')}>{loadError}. {t('API sunucusunun çalıştığından emin olun.', 'Make sure the API server is running.')}</Notice>}

        {carbon && (
          <>
            <HeroBand
              eyebrow={t('Karbon etkisi', 'Carbon impact')}
              title={locale === 'en' ? <>Emissions of <em>selected stays</em></> : <>Seçilen konaklamaların <em>emisyonu</em></>}
              lead={t('Gönüllü katkı niyeti bildiren misafirlerin konaklamaları için hesaplanır. Tahsil edilmiş tutarları ya da doğrulanmış bir dengelemeyi göstermez.', 'Calculated for the stays of guests who indicated a voluntary contribution. It does not show collected amounts or verified offsetting.')}
              stats={[
                { key: 'co2', label: t('Emisyon', 'Emissions'), value: fmtMax(carbon.estimated_co2_kg, 1, locale), unit: 'kg CO₂e' },
                { key: 'n', label: t('Oda-gece (katkı niyeti olan)', 'Room-nights (with contribution intent)'), value: formatNumber(carbon.total_selected_nights, 0, locale) },
                { key: 'c', label: t('Katkı niyeti (tekil oturum)', 'Contribution intent (unique sessions)'), value: formatNumber(carbon.contributions_count, 0, locale) },
              ]}
            />

            {isEmpty && (
              <Card>
                <EmptyState
                  illustration="leaf"
                  title={t('Bu dönemde katkı niyeti yok', 'No contribution intent in this period')}
                  description={t('Misafirler widget’ta tercihlerini kaydettikçe, o konaklamaların emisyonu burada görünür.', 'As guests save their preference in the widget, the emissions of those stays appear here.')}
                  actions={<Link className={styles.textLink} href="/misafir-onizleme">{t('Misafir ekranını önizleyin', 'Preview the guest screen')} <IconArrow /></Link>}
                />
              </Card>
            )}

            <div className={`${styles.grid3} ${styles.twoUp}`}>
              <Card as="section" aria-labelledby="method-title">
                <CardHeader id="method-title" title={t('Nasıl hesaplanır?', 'How is it calculated?')} headingLevel={2} />
                <dl className={styles.facts}>
                  <div><dt>{t('Gecelik emisyon', 'Emissions per night')}</dt><dd>{fmtMax(carbon.co2_per_night_kg, 3, locale) ?? '—'} {t('kg CO₂e / oda-gece', 'kg CO₂e / room-night')}</dd></div>
                  <div><dt>{t('Katsayının kaynağı', 'Source of the coefficient')}</dt><dd>{pricingSourceLabel(hotel?.carbon_pricing?.provider, locale)}</dd></div>
                  <div><dt>{t('Hesap', 'Calculation')}</dt><dd>{t('oda-gece × gecelik katsayı', 'room-nights × coefficient per night')}</dd></div>
                </dl>
                <p className={`${styles.small} ${styles.gapTop}`}>
                  {t('Ölçüm ortağı verisine dayanan katsayı yalnız Kapsam 1 ve 2’yi (yakıt, gaz, satın alınan elektrik) içerir. Resmi envanter raporu ölçüm ortağındadır.', 'A coefficient based on measurement-partner data covers Scope 1 and 2 only (fuel, gas, purchased electricity). The official inventory report is held by the measurement partner.')}{' '}
                  <Link className={styles.textLink} href="/karbon-olcumu">{t('Karbon ölçümü', 'Carbon measurement')}</Link>
                </p>
              </Card>
              <Card as="section" aria-labelledby="tree-title">
                <CardHeader
                  id="tree-title"
                  title={t('Ağaç-yılı eşdeğeri', 'Tree-year equivalent')}
                  headingLevel={2}
                  description={t('Yalnız büyüklük fikri vermek için kaba bir karşılaştırma.', 'A rough comparison, only to give a sense of scale.')}
                />
                <p className={styles.big}>{fmtMax(carbon.tree_equivalent, 1, locale) ?? '—'}<span>{t('ağaç-yılı', 'tree-years')}</span></p>
                <details className={styles.details}>
                  <summary>{t('Bu gösterge neye dayanıyor?', 'What is this based on?')}</summary>
                  <p className={styles.small}>
                    {t('Emisyon (kg CO₂e) / 21 kg. 21 kg, bir ağacın bir yılda bağladığı CO₂ için sık kullanılan yuvarlak bir ortalamadır; ağacın türüne, yaşına ve iklime göre büyük ölçüde değişir ve belirli bir ölçüme dayanmaz. Ağaç dikildiği, emisyonun dengelendiği ya da nötrlendiği anlamına gelmez; bu nedenle misafir ekranında ve raporlarda gösterilmez.', 'Emissions (kg CO₂e) / 21 kg. 21 kg is a commonly used round average for the CO₂ a tree absorbs in a year; it varies widely with species, age and climate and is not based on a specific measurement. It does not mean trees were planted or that emissions were offset or neutralised, so it is not shown on the guest screen or in reports.')}
                  </p>
                </details>
              </Card>
            </div>
          </>
        )}
      </div>
    </HotelPanelFrame>
  );
}
