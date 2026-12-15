import { requireAccessToken } from '@/lib/auth';
import { getHotel, getApiBaseUrl } from '@/lib/api';
import { PageHeader, Notice } from '../components/ui';
import { HotelPanelFrame } from '../components/panel/HotelPanelFrame';
import { GuestDemoWidget } from '../components/GuestDemoWidget';
import { DEMO_WIDGET_PREVIEW } from '@/lib/demo/dataset';
import { getLocale } from '@/lib/i18n/server';
import { tx } from '@/lib/i18n/locale';

export default async function GuestPreviewPage() {
  const token = await requireAccessToken();
  const locale = await getLocale();
  const t = (tr: string, en: string) => tx(locale, tr, en);

  const hotelRes = await getHotel(token);
  const hotel = hotelRes.data;

  return (
    <HotelPanelFrame
      hotelName={hotel?.hotel_name}
      city={hotel?.city}
      title={t('Misafir önizleme', 'Guest preview')}
      isDemo={hotel?.role === 'demo_viewer'}
    >
      <div className="gg-page gg-page--framed">
        <PageHeader
          size="compact"
          eyebrow={t('Misafir deneyimi', 'Guest experience')}
          title={t('Misafir önizleme', 'Guest preview')}
          description={<>{t('Widget’ın misafire nasıl göründüğünün canlı önizlemesi', 'A live preview of how the widget looks to guests')}</>}
          actions={<>
          <span className="rounded-full border border-[var(--ds-color-border)] bg-[var(--ds-palette-sage-50)] px-4 py-2 text-[10px] font-bold uppercase tracking-[0.14em] text-[var(--ds-palette-pine-700)]">
            {t('• Önizleme modu', '• Preview mode')}
          </span>
          </>}
        />

        <div className="gg-notice mt-7 flex items-center gap-3 px-5 py-4 text-sm">
          <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-[var(--ds-palette-pine-700)] font-semibold text-white">✓</span>
          <div>
            <div className="font-semibold">{t('Güvenli önizleme modu', 'Safe preview mode')}</div>
            <div className="mt-0.5 text-xs text-[var(--ds-color-text-muted)]">{t('Bu ekrandaki etkileşimler raporlara yansımaz ve ödeme alınmaz.', 'Interactions on this screen are not counted in reports and no payment is taken.')}</div>
          </div>
        </div>

        {hotelRes.error && (
          <Notice tone="warning" className="mt-6">
            {t('Otel bilgileri yüklenemedi:', 'Hotel details could not be loaded:')} {hotelRes.error}. {t('API sunucusunun çalıştığından emin olun.', 'Make sure the API server is running.')}
          </Notice>
        )}

        {hotel && (
          <GuestDemoWidget
            publicKey={hotel.public_widget_key}
            apiBase={getApiBaseUrl()}
            allowStoredPreview={hotel.role === 'demo_viewer'}
            fixedPreview={hotel.role === 'demo_viewer' ? DEMO_WIDGET_PREVIEW : null}
            initialNights={hotel.role === 'demo_viewer' ? 2 : 1}
          />
        )}
      </div>
    </HotelPanelFrame>
  );
}
