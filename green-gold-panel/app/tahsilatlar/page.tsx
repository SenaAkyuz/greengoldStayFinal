import { requireAccessToken } from '@/lib/auth';
import { getHotel, getContributionsSummary, type CurrencyContributionTotals } from '@/lib/api';
import { formatMinorAmount } from '@/lib/money';
import { PageHeader, Notice } from '../components/ui';
import { HotelPanelFrame } from '../components/panel/HotelPanelFrame';
import { ComingSoon } from '../components/ComingSoon';
import { getLocale } from '@/lib/i18n/server';
import { tx, type Locale } from '@/lib/i18n/locale';

export async function generateMetadata() {
  return { title: tx(await getLocale(), 'Tahsilatlar', 'Payments') };
}

export default async function PaymentsPage() {
  const token = await requireAccessToken();
  const locale = await getLocale();
  const t = (tr: string, en: string) => tx(locale, tr, en);

  const [hotelRes, summaryRes] = await Promise.all([
    getHotel(token),
    getContributionsSummary(token, 'month'),
  ]);
  const hotel = hotelRes.data;
  const summary = summaryRes.data;
  const hasContributions =
    !!summary && (summary.contributions_count > 0 || summary.pending_count > 0);

  return (
    <HotelPanelFrame hotelName={hotel?.hotel_name} city={hotel?.city} title={t('Tahsilatlar', 'Payments')} isDemo={hotel?.role === 'demo_viewer'}>
      <div className="gg-page gg-page--framed">
        <PageHeader
          size="compact"
          eyebrow={t('Rezervasyon sisteminden gelen katkılar', 'Contributions from your booking system')}
          title={t('Tahsilatlar', 'Payments')}
          description={t('Misafirin rezervasyonda seçtiği katkılar ve doğrulanmış tahsilatlar · bu ay', 'Contributions guests chose when booking, and verified payments · this month')}
        />

        {summaryRes.error && (
          <Notice tone="warning" className="mt-6">
            {t('Katkı verisi yüklenemedi:', 'Contribution data could not be loaded:')} {summaryRes.error}
          </Notice>
        )}

        {hasContributions ? (
          <ContributionsSummaryView
            totals={summary!.totals}
            count={summary!.contributions_count}
            pendingCount={summary!.pending_count}
            locale={locale}
          />
        ) : (
          !summaryRes.error && (
            <ComingSoon
              title={t('Bu ay katkı içeren rezervasyon yok', 'No bookings with a contribution this month')}
              badge={t('Rezervasyon bağlantısı', 'Booking connection')}
              whatItShows={t("Misafirin rezervasyon sırasında seçtiği Green Gold katkıları (ör. HotelRunner'daki Green Gold ekstrası) ve ödeme sistemi tahsilatı bildirdiğinde doğrulanmış tutarlar.", 'Green Gold contributions guests chose while booking (for example, the Green Gold add-on in HotelRunner), plus verified amounts once your payment system reports the payment.')}
              whyEmpty={t("Bu ay, rezervasyon sisteminizden Green Gold katkısı seçilmiş bir rezervasyon gelmedi ya da rezervasyon sistemi bağlantınız henüz kurulmadı. Widget'taki buton tıklaması burada sayılmaz.", 'Either no booking with a Green Gold contribution came in from your booking system this month, or your booking system is not connected yet. Button clicks in the widget are not counted here.')}
              requirements={[
                t('Rezervasyon sisteminizle (ör. HotelRunner) bağlantının kurulması', 'A connection to your booking system (e.g. HotelRunner)'),
                t('Rezervasyon motorunuzda Green Gold ekstrasının tanımlı olması', 'The Green Gold add-on set up in your booking engine'),
                t('Misafirin rezervasyonda ekstrayı seçmesi', 'A guest choosing the add-on when booking'),
              ]}
              notice={t("'Tahsil edildi' ifadesi yalnızca ödeme sisteminden gelen gerçek tahsilat bildirimiyle kullanılır.", '“Collected” is only shown when your payment system reports an actual payment.')}
              ctaHref="/entegrasyon"
              ctaLabel={t('Entegrasyon sayfasına git', 'Go to Integration')}
            />
          )
        )}
      </div>
    </HotelPanelFrame>
  );
}

function ContributionsSummaryView({
  totals,
  count,
  pendingCount,
  locale,
}: {
  totals: CurrencyContributionTotals[];
  count: number;
  pendingCount: number;
  locale: Locale;
}) {
  const tr = (a: string, b: string) => tx(locale, a, b);
  const en = locale === 'en';
  const hasPartialRefund = totals.some((t) => t.refunded_total_minor > 0);
  return (
    <section className="gg-card mt-6 p-6">
      <p className="text-sm text-neutral-500">
        {en ? (
          <>
            This month: <strong>{pendingCount}</strong> {pendingCount === 1 ? 'contribution' : 'contributions'} chosen ·{' '}
            <strong>{count}</strong> verified {count === 1 ? 'payment/refund line' : 'payment/refund lines'}
          </>
        ) : (
          <>
            Bu ay: <strong>{pendingCount}</strong> seçilmiş katkı ·{' '}
            <strong>{count}</strong> doğrulanmış tahsilat/iade satırı
          </>
        )}
      </p>
      <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
        {totals.map((t) => (
          <div key={t.currency} className="rounded-xl border border-neutral-200 p-4">
            <div className="text-[11px] font-bold uppercase tracking-[0.12em] text-neutral-500">
              {t.currency}
            </div>
            <div className="mt-2 text-2xl font-semibold text-[var(--ds-color-heading)]">
              {formatMinorAmount(t.pending_total_minor + t.net_contribution_minor, t.currency, locale)}
            </div>
            <div className="mt-1 text-xs text-neutral-500">
              {tr('Misafirlerin seçtiği toplam katkı', 'Total contribution chosen by guests')}
            </div>
            <dl className="mt-3 space-y-1 text-xs text-neutral-600">
              <div className="flex justify-between">
                <dt>{tr('Seçildi · tahsilat otelin ödeme sisteminde', 'Chosen · collected through the hotel’s payment system')}</dt>
                <dd>{formatMinorAmount(t.pending_total_minor, t.currency, locale)}</dd>
              </div>
              <div className="flex justify-between">
                <dt>{tr('Tahsilatı doğrulandı (net)', 'Payment verified (net)')}</dt>
                <dd>{formatMinorAmount(t.net_contribution_minor, t.currency, locale)}</dd>
              </div>
              {t.refunded_total_minor > 0 && (
                <div className="flex justify-between">
                  <dt>{tr('İade edilen / kısmi iade', 'Refunded / partially refunded')}</dt>
                  <dd>{formatMinorAmount(t.refunded_total_minor, t.currency, locale)}</dd>
                </div>
              )}
            </dl>
          </div>
        ))}
      </div>
      <div
        role="status"
        className="mt-6 rounded-xl border border-sky-100 bg-sky-50/60 px-4 py-3 text-xs leading-relaxed text-sky-900"
      >
        {tr('“Seçildi” satırları, misafirin rezervasyonda Green Gold katkısını seçtiğini gösterir. Ücret odayla birlikte otelin kendi ödeme sisteminden alınır; HotelRunner tahsilatı bize bildirmediği için bu tutarlar “tahsil edildi” olarak işaretlenmez. İptal edilen rezervasyonların katkısı otomatik olarak düşülür.', '“Chosen” rows show that the guest chose the Green Gold contribution when booking. The charge is taken with the room through the hotel’s own payment system. Because HotelRunner does not report payments to us, these amounts are not marked as “collected”. Contributions from cancelled bookings are deducted automatically.')}
      </div>
      {hasPartialRefund && (
        <div
          role="status"
          className="mt-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs leading-relaxed text-amber-800"
        >
          {tr('Kısmi iadelerde iade edilen tutar ayrı bildirilmediği için satırın tamamı iade edilmiş sayılır; net katkı hiçbir zaman olduğundan yüksek gösterilmez.', 'For partial refunds, the refunded amount is not reported separately, so the whole line is counted as refunded. Net contributions are never overstated.')}
        </div>
      )}
    </section>
  );
}
