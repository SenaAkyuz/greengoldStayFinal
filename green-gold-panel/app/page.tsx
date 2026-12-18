import type { Metadata } from 'next';
import { requireAccessToken } from '@/lib/auth';
import { createClient } from '@/lib/supabase/server';
import { LandingPage } from './components/landing/LandingPage';
import {
  getContributionsSummary,
  getHotel,
  getIntegrationHealth,
  getReport,
} from '@/lib/api';
import { connecthub, lastCompletedPeriod } from '@/lib/connecthub';
import { normalizeRange } from '@/lib/range';
import { LIVE_LINKS, overviewNextActions } from '@/lib/panel/overview';
import { HotelPanelFrame } from './components/panel/HotelPanelFrame';
import { OverviewView } from './components/panel/OverviewView';
import { getLocale, localizedRedirect } from '@/lib/i18n/server';
import { getPlatformAdminStatus } from '@/lib/admin-api';
import { tx } from '@/lib/i18n/locale';

/**
 * Genel bakış (D aşaması: yeni tasarım). Veri çağrıları önceki sürümle aynı
 * (/dashboard/report, /hotel, /contributions-summary); ek olarak entegrasyon
 * sağlığı, karbon ölçümü durumu ve dönem listesi yalnız "sıradaki işlemler" ve entegrasyon
 * kartı için okunur — biri hata verirse ilgili parça sessizce gizlenir.
 */
/** Girişsiz ziyaretçi ürün ana sayfasını görür (KD-1); başlık ona göre. */
export async function generateMetadata(): Promise<Metadata> {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  const locale = await getLocale();
  if (user) return { title: tx(locale, 'Genel bakış · GreenGold Stay', 'Overview · GreenGold Stay') };
  return {
    title: tx(locale, 'GreenGold Stay · Oteller için karbon ayak izi ve gönüllü katkı', 'GreenGold Stay · Carbon footprint and voluntary contributions for hotels'),
    description: tx(
      locale,
      'Misafir, rezervasyon adımında konaklamasının karbon ayak izini görür ve isterse gönüllü katkı verir. Değer, otelin onaylı enerji tüketimine (Kapsam 1 ve 2) dayanır.',
      'At the booking step, guests see the carbon footprint of their stay and can choose to make a voluntary contribution. The value is based on the hotel’s approved energy use (Scope 1 and 2).',
    ),
    alternates: { languages: { tr: '/', en: '/en' } },
    openGraph: {
      title: 'GreenGold Stay',
      description: tx(locale, 'Oteller için karbon ayak izi ve isteğe bağlı gönüllü katkı.', 'Carbon footprint and optional voluntary contributions for hotels.'),
      type: 'website',
      locale: locale === 'en' ? 'en_GB' : 'tr_TR',
      images: [{ url: '/marketing/og-greengold-stay.jpg', width: 1200, height: 630, alt: 'GreenGold Stay' }],
    },
    twitter: { card: 'summary_large_image', images: ['/marketing/og-greengold-stay.jpg'] },
  };
}

export default async function OverviewPage({
  searchParams,
}: {
  searchParams: Promise<{ range?: string | string[] }>;
}) {
  // KD-1: aynı adres — girişsiz ziyaretçi ürün ana sayfası, otel yöneticisi
  // genel bakış. Oturum sunucuda doğrulanır (getUser).
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  const locale = await getLocale();
  if (!user) return <LandingPage locale={locale} />;

  const token = await requireAccessToken();

  const sp = await searchParams;
  const range = normalizeRange(Array.isArray(sp.range) ? sp.range[0] : sp.range);

  const now = new Date();
  // Tek rapor çağrısı: summary + funnel + carbon aynı dönem için tutarlı gelsin.
  const [reportRes, hotelRes, contributionsRes, integrationsRes, carbonRes, periodsRes] =
    await Promise.all([
      getReport(token, range),
      getHotel(token),
      getContributionsSummary(token, range),
      getIntegrationHealth(token),
      connecthub.status(token),
      // Yalnız "sıradaki işlemler" için; yerel veri, sağlayıcıya istek atmaz.
      connecthub.periods(token, Number(lastCompletedPeriod(now).slice(0, 4))),
    ]);

  const hotel = hotelRes.data;

  // Otele bağlı olmayan platform yöneticisi (Green Gold ekibi) için otel
  // paneli boş kalır; onu yönetim bölümüne götür. Karar API'den (/admin/me).
  if (!hotel && (await getPlatformAdminStatus(token, locale)) === true) {
    return localizedRedirect('/yonetim/oteller');
  }

  return (
    <HotelPanelFrame
      hotelName={hotel?.hotel_name}
      city={hotel?.city}
      isDemo={hotel?.role === 'demo_viewer'}
      title={tx(locale, 'Genel bakış', 'Overview')}
    >
      <OverviewView
        range={range}
        rangeHref={(r) => (r === 'month' ? '/' : `/?range=${r}`)}
        links={LIVE_LINKS}
        locale={locale}
        data={{
          hotel,
          report: reportRes.data,
          contributions: contributionsRes.data,
          integrations: integrationsRes.data,
          nextActions: overviewNextActions({ hotel, carbon: carbonRes.data, periods: periodsRes.data, links: LIVE_LINKS, now, locale }),
          carbonStatus: carbonRes.data,
          periods: periodsRes.data,
          loadError: reportRes.error ?? hotelRes.error,
        }}
      />
    </HotelPanelFrame>
  );
}
