import { requireAccessToken } from '@/lib/auth';
import { getHotel, getReservations, type ReservationSummary } from '@/lib/api';
import { formatMinorAmount } from '@/lib/money';
import { PageHeader, Notice } from '../components/ui';
import { HotelPanelFrame } from '../components/panel/HotelPanelFrame';
import { ComingSoon } from '../components/ComingSoon';
import { getLocale } from '@/lib/i18n/server';
import { intlLocale, tx, type Locale } from '@/lib/i18n/locale';
import { co2Text, stayText } from '@/lib/panel/reservations';

const BOOKING_STATUS_LABEL: Record<string, string> = {
  confirmed: 'Onaylandı',
  modified: 'Güncellendi',
  cancelled: 'İptal edildi',
  no_show: 'Gelmedi (no-show)',
  stayed: 'Konakladı',
};

const BOOKING_STATUS_LABEL_EN: Record<string, string> = {
  confirmed: 'Confirmed',
  modified: 'Modified',
  cancelled: 'Cancelled',
  no_show: 'No-show',
  stayed: 'Stayed',
};

// Katkı durumu: 'pending' tahsilat DEĞİL — misafir seçti, ücret otelin kendi
// ödeme sisteminden alınır (HotelRunner tahsilatı bildirmez).
const CONTRIBUTION_STATUS_LABEL: Record<string, string> = {
  pending: 'Seçildi · tahsilat otelde',
  collected: 'Tahsil edildi',
  refunded: 'İade edildi',
  partially_refunded: 'Kısmi iade',
  voided: 'Geçersiz (iptal)',
};

const CONTRIBUTION_STATUS_LABEL_EN: Record<string, string> = {
  pending: 'Chosen · collected by the hotel',
  collected: 'Collected',
  refunded: 'Refunded',
  partially_refunded: 'Partially refunded',
  voided: 'Void (cancelled)',
};

const BOOKING_STATUS_CLASS: Record<string, string> = {
  confirmed: 'border-emerald-200 bg-emerald-50 text-emerald-800',
  modified: 'border-sky-200 bg-sky-50 text-sky-800',
  cancelled: 'border-red-200 bg-red-50 text-red-800',
  no_show: 'border-amber-200 bg-amber-50 text-amber-800',
  stayed: 'border-neutral-200 bg-neutral-50 text-neutral-700',
};

export async function generateMetadata() {
  return { title: tx(await getLocale(), 'Rezervasyonlar', 'Bookings') };
}

export default async function ReservationsPage() {
  const token = await requireAccessToken();
  const locale = await getLocale();
  const t = (tr: string, en: string) => tx(locale, tr, en);

  const [hotelRes, reservationsRes] = await Promise.all([
    getHotel(token),
    getReservations(token, 'month'),
  ]);
  const hotel = hotelRes.data;
  const reservations = reservationsRes.data;
  const hasReservations = !!reservations && reservations.items.length > 0;

  return (
    <HotelPanelFrame hotelName={hotel?.hotel_name} city={hotel?.city} title={t('Rezervasyonlar', 'Bookings')} isDemo={hotel?.role === 'demo_viewer'}>
      <div className="gg-page gg-page--framed">
        <PageHeader
          size="compact"
          eyebrow={t('Rezervasyon sistemi bağlantısı', 'Booking system connection')}
          title={t('Rezervasyonlar', 'Bookings')}
          description={t('Rezervasyon sisteminizden (ör. HotelRunner) gelen rezervasyonlar · bu ay', 'Bookings received from your booking system (e.g. HotelRunner) · this month')}
        />

        {reservationsRes.error && (
          <Notice tone="warning" className="mt-6">
            {t('Rezervasyonlar yüklenemedi:', 'Bookings could not be loaded:')} {reservationsRes.error}
          </Notice>
        )}

        {hasReservations ? (
          <ReservationsTable items={reservations!.items} truncated={reservations!.truncated} locale={locale} />
        ) : (
          !reservationsRes.error && (
            <ComingSoon
              title={t('Bu ay rezervasyon gelmedi', 'No bookings this month')}
              badge={t('Rezervasyon bağlantısı', 'Booking connection')}
              whatItShows={t('Rezervasyon sisteminizden otomatik gelen rezervasyonlar; rezervasyon numarası, durum, konaklama (tarih, gece, oda), karbon ayak izi ve Green Gold katkısı seçilip seçilmediği. Misafirin adı, e-postası ve telefonu kaydedilmez.', 'Bookings that arrive automatically from your booking system: the booking number, status, stay (dates, nights, rooms), carbon footprint and whether the Green Gold contribution was chosen. Guest names, email addresses and phone numbers are not stored.')}
              whyEmpty={t("Rezervasyon sistemi bağlantınız henüz kurulmadı ya da bu ay yeni/değişen rezervasyon olmadı. Widget'taki buton tıklaması bir rezervasyon değildir.", 'Either your booking system is not connected yet, or there were no new or changed bookings this month. A button click in the widget is not a booking.')}
              requirements={[
                t('HotelRunner kullanıyorsanız: Green Gold uygulamasının otel kimliği (HR_ID) ve anahtarı (TOKEN)', 'If you use HotelRunner: the hotel ID (HR_ID) and key (TOKEN) from the Green Gold app'),
                t('Green Gold ekibinin ilettiği bildirim adresinin rezervasyon sisteminize girilmesi', 'The notification URL from the Green Gold team entered in your booking system'),
                t('Bağlantının Green Gold ekibi tarafından etkinleştirilmesi', 'The connection activated by the Green Gold team'),
              ]}
              ctaHref="/entegrasyon"
              ctaLabel={t('Entegrasyon sayfasına git', 'Go to Integration')}
            />
          )
        )}
      </div>
    </HotelPanelFrame>
  );
}

// Misafir adı/e-posta/telefon YOK — API zaten döndürmüyor (bkz. reservations
// migration'ı: PII varsayılan olarak saklanmaz).
function ReservationsTable({
  items,
  truncated,
  locale,
}: {
  items: ReservationSummary[];
  truncated: boolean;
  locale: Locale;
}) {
  const t = (tr: string, en: string) => tx(locale, tr, en);
  const en = locale === 'en';
  return (
    <section className="gg-card mt-6 overflow-hidden">
      {truncated && (
        <div className="border-b border-amber-200 bg-amber-50 px-4 py-2 text-xs text-amber-800">
          {t('Bu dönemde gösterilenden daha fazla rezervasyon var — liste ilk 200 kayıtla sınırlıdır.', 'There are more bookings in this period than shown here. The list is limited to the first 200.')}
        </div>
      )}
      <div className="overflow-x-auto">
        <table className="w-full min-w-[860px] text-sm">
          <thead>
            <tr className="border-b border-neutral-200 text-left text-[11px] font-bold uppercase tracking-[0.08em] text-neutral-500">
              <th className="px-4 py-3">{t('Rezervasyon no', 'Booking no.')}</th>
              <th className="px-4 py-3">{t('Durum', 'Status')}</th>
              <th className="px-4 py-3">{t('Konaklama', 'Stay')}</th>
              <th className="px-4 py-3" title={t('Oda-gece × otelin güncel oda-gece katsayısı', 'Room-nights × the hotel’s current per-room-night factor')}>
                {t('Karbon ayak izi', 'Carbon footprint')}
              </th>
              <th className="px-4 py-3">{t('Green Gold seçildi mi?', 'Green Gold chosen?')}</th>
              <th className="px-4 py-3">{t('Katkı tutarı', 'Contribution')}</th>
              <th className="px-4 py-3">{t('Katkı durumu', 'Contribution status')}</th>
              <th className="px-4 py-3">{t('Son güncelleme', 'Last updated')}</th>
            </tr>
          </thead>
          <tbody>
            {items.map((r) => (
              <tr key={r.id} className="border-b border-neutral-100 last:border-0">
                <td className="px-4 py-3 font-mono text-xs text-neutral-700">
                  {r.provider_reservation_id}
                </td>
                <td className="px-4 py-3">
                  <span
                    className={`inline-flex items-center rounded-full border px-2.5 py-1 text-xs font-semibold ${BOOKING_STATUS_CLASS[r.booking_status] ?? 'border-neutral-200 bg-neutral-50 text-neutral-700'}`}
                  >
                    {(en ? BOOKING_STATUS_LABEL_EN : BOOKING_STATUS_LABEL)[r.booking_status] ?? r.booking_status}
                  </span>
                </td>
                <td className="px-4 py-3 whitespace-nowrap text-neutral-700">{stayText(r, locale)}</td>
                <td className="px-4 py-3 whitespace-nowrap text-neutral-700">{co2Text(r, locale)}</td>
                <td className="px-4 py-3">
                  {r.contribution?.selected ? t('Evet', 'Yes') : t('Hayır', 'No')}
                </td>
                <td className="px-4 py-3">
                  {r.contribution
                    ? formatMinorAmount(r.contribution.amount_minor, r.contribution.currency, locale)
                    : '—'}
                </td>
                <td className="px-4 py-3 text-neutral-600">
                  {r.contribution
                    ? ((en ? CONTRIBUTION_STATUS_LABEL_EN : CONTRIBUTION_STATUS_LABEL)[r.contribution.status] ?? r.contribution.status)
                    : '—'}
                </td>
                <td className="px-4 py-3 text-neutral-500">
                  {new Date(r.updated_at).toLocaleString(intlLocale(locale))}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="border-t border-neutral-100 px-4 py-3 text-xs text-neutral-500">
        {t(
          'Karbon ayak izi = oda-gece × otelinizin misafir ekranındaki güncel oda-gece katsayısı. Konaklama bilgisi rezervasyon sisteminden gelir; misafirin adı ve iletişim bilgileri kaydedilmez.',
          'Carbon footprint = room-nights × your hotel’s current per-room-night factor shown on the guest screen. Stay details come from your booking system; guest names and contact details are not stored.',
        )}
      </p>
    </section>
  );
}
