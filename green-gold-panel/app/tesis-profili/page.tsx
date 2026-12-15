import type { Metadata } from 'next';
import { requireAccessToken } from '@/lib/auth';
import { getHotel } from '@/lib/api';
import { connecthub, userMessage } from '@/lib/connecthub';
import { HotelPanelFrame } from '../components/panel/HotelPanelFrame';
import { ProfileView } from '../components/panel/ProfileView';
import { saveFacilityProfile } from './actions';
import { getLocale } from '@/lib/i18n/server';
import { tx } from '@/lib/i18n/locale';

export async function generateMetadata(): Promise<Metadata> {
  return { title: tx(await getLocale(), 'Tesis profili', 'Property profile') };
}

/** Tesis profili (D aşaması) — GET/PUT …/connecthub/status · /profile. */
export default async function FacilityProfilePage() {
  const token = await requireAccessToken();
  const locale = await getLocale();
  const [hotelRes, statusRes] = await Promise.all([getHotel(token), connecthub.status(token)]);
  const hotel = hotelRes.data;
  const isDemo = hotel?.role === 'demo_viewer';

  return (
    <HotelPanelFrame hotelName={hotel?.hotel_name} city={hotel?.city} isDemo={isDemo} title={tx(locale, 'Tesis profili', 'Property profile')}>
      <ProfileView
        status={statusRes.data}
        statusError={statusRes.error ? userMessage(statusRes, locale) : null}
        isDemo={isDemo}
        action={saveFacilityProfile}
        locale={locale}
      />
    </HotelPanelFrame>
  );
}
