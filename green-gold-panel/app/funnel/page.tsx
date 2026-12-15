import { requireAccessToken } from '@/lib/auth';
import { getHotel, getFunnel } from '@/lib/api';
import { normalizeRange } from '@/lib/range';
import { PageHeader, Notice } from '../components/ui';
import { HotelPanelFrame } from '../components/panel/HotelPanelFrame';
import { formatPercent } from '@/lib/format';
import { RangePills } from '../components/RangePills';
import { FunnelBars } from '../components/FunnelBars';
import { getLocale } from '@/lib/i18n/server';
import { tx } from '@/lib/i18n/locale';

export default async function FunnelPage({
  searchParams,
}: {
  searchParams: Promise<{ range?: string | string[] }>;
}) {
  const token = await requireAccessToken();
  const locale = await getLocale();
  const t = (tr: string, en: string) => tx(locale, tr, en);

  const sp = await searchParams;
  const range = normalizeRange(Array.isArray(sp.range) ? sp.range[0] : sp.range);

  const [funnelRes, hotelRes] = await Promise.all([
    getFunnel(token, range),
    getHotel(token),
  ]);

  const hotel = hotelRes.data;
  const funnel = funnelRes.data;
  const loadError = funnelRes.error ?? hotelRes.error;

  const isEmpty = !!funnel && funnel.stages.viewed === 0;

  return (
    <HotelPanelFrame
      hotelName={hotel?.hotel_name}
      city={hotel?.city}
      title={t('Dönüşüm', 'Conversion')}
      isDemo={hotel?.role === 'demo_viewer'}
    >
      <div className="gg-page gg-page--framed">
        <PageHeader
          size="compact"
          eyebrow={t('Misafir etkileşimleri', 'Guest interactions')}
          title={t('Dönüşüm', 'Conversion')}
          description={<>{t('Oturum bazlı etkileşim hunisi', 'Session-based interaction funnel')}
              {funnel?.period
                ? ` · ${funnel.period.from} – ${funnel.period.to}`
                : ''}</>}
          actions={<>
          <RangePills active={range} basePath="/funnel" />
          </>}
        />

        {loadError && (
          <Notice tone="warning" className="mt-6">
            {t('Veriler yüklenemedi:', 'Data could not be loaded:')} {loadError}. {t('API sunucusunun çalıştığından emin olun.', 'Make sure the API server is running.')}
          </Notice>
        )}

        {funnel && (
          <>
            {/* Vurgulu: Görüntülenme → Katkı butonu */}
            <section className="gg-card mt-7 bg-gradient-to-br from-[var(--ds-palette-sage-50)] to-white p-7">
              <div className="text-sm font-medium text-emerald-800">
                {t('Görüntülenme → Katkı butonu', 'Views → Contribution button')}
              </div>
              <div className="mt-2 font-sans tracking-tight text-5xl font-medium tracking-tight text-[var(--ds-color-heading)] tabular-nums">
                {formatPercent(funnel.rates.view_to_button_pct, locale)}
              </div>
              <p className="mt-2 max-w-2xl text-sm leading-relaxed text-neutral-600">
                {t('Oturum bazlı etkileşim hunisi — her aşama, o adıma ulaşan tekil ziyaretçi oturumunu sayar. Ödeme/rezervasyon onayını göstermez.', 'Session-based interaction funnel — each stage counts the unique visitor sessions that reached that step. It does not show payments or booking confirmations.')}
              </p>
            </section>

            {isEmpty ? (
              <div className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
                {t('Henüz etkileşim yok — misafirler widget&apos;ı gördükçe huni burada oluşacak.', 'No interactions yet — the funnel builds up here as guests see the widget.')}
              </div>
            ) : (
              <section className="gg-card mt-6 p-6">
                <FunnelBars
                  funnel={funnel}
                  labels={[t('Görüntülenme', 'Views'), t('Seçim', 'Choices'), t('Katkı butonu tıklaması', 'Contribution button clicks')]}
                  variant="full"
                  locale={locale}
                  className="space-y-4"
                />
              </section>
            )}
          </>
        )}
      </div>
    </HotelPanelFrame>
  );
}
