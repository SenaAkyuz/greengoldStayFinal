import { requireAccessToken } from '@/lib/auth';
import { getHotel } from '@/lib/api';
import { PageHeader } from '../components/ui';
import { HotelPanelFrame } from '../components/panel/HotelPanelFrame';
import Link from '@/lib/i18n/link';
import { getLocale } from '@/lib/i18n/server';
import { intlLocale, localizePath, tx } from '@/lib/i18n/locale';

export async function generateMetadata() {
  return { title: tx(await getLocale(), 'Sertifikalar', 'Certificates') };
}

export default async function CertificatesPage() {
  const token = await requireAccessToken();
  const locale = await getLocale();
  const t = (tr: string, en: string) => tx(locale, tr, en);

  const hotelRes = await getHotel(token);
  const hotel = hotelRes.data;

  return (
    <HotelPanelFrame hotelName={hotel?.hotel_name} city={hotel?.city} title={t('Sertifikalar', 'Certificates')} isDemo={hotel?.role === 'demo_viewer'}>
      <div className="gg-page gg-page--framed">
        <PageHeader
          size="compact"
          eyebrow={t('Belge arşivi', 'Document archive')}
          title={t('Sertifikalar', 'Certificates')}
          description={t('Karbon hesaplama kayıtları ve dengeleme belgeleri', 'Carbon calculation records and offset documents')}
        />

        {hotelRes.error && <p role="alert" className="mt-6 text-sm text-red-700">{t('Belgeler yüklenemedi:', 'Documents could not be loaded:')} {hotelRes.error}</p>}
        <section className="gg-card mt-6 p-6">
          <h2 className="text-lg font-semibold text-[var(--ds-color-heading)]">{t('Karbon hesaplama belgeleri', 'Carbon calculation documents')}</h2>
          {!hotel?.carbon_reports?.length ? <div className="mt-4"><p className="text-sm text-neutral-500">{t('Henüz kayıtlı hesaplama belgesi yok.', 'No calculation documents saved yet.')}</p><Link href="/ayarlar" className="mt-4 inline-block rounded-lg bg-[var(--ds-palette-pine-700)] px-4 py-2.5 text-sm font-semibold text-white">{t('Otel hesabını oluştur', 'Create the hotel calculation')}</Link></div> : <div className="mt-4 divide-y divide-neutral-100">{hotel.carbon_reports.map(report => <article key={report.id} className="flex flex-wrap items-center justify-between gap-4 py-4">
            <div><p className="font-medium text-[var(--ds-color-heading)]">{report.result.input.period_start} — {report.result.input.period_end}</p><p className="mt-1 text-sm text-neutral-500">{report.result.coefficient_kg.toLocaleString(intlLocale(locale), { maximumFractionDigits: 2 })} kgCO₂e / {t('oda-gece', 'room-night')} · {report.result.input.mode === 'report' ? t('Rapor beyanı', 'Reported figure') : t('Tüketime dayalı hesap', 'Consumption-based calculation')}</p><p className="mt-1 font-mono text-xs text-neutral-400">{report.id}</p></div>
            <div className="flex flex-wrap gap-2"><a href={localizePath('/sertifikalar/' + report.id + '/belge', locale)} target="_blank" rel="noreferrer" className="rounded-lg bg-[var(--ds-palette-pine-700)] px-4 py-2.5 text-sm font-medium text-white">{t('Görüntüle / PDF', 'View / PDF')}</a><a href={localizePath('/sertifikalar/' + report.id + '/belge?download=1', locale)} className="rounded-lg border border-neutral-200 px-4 py-2.5 text-sm">{t('HTML indir', 'Download HTML')}</a></div>
          </article>)}</div>}
        </section>
        <section className="gg-card mt-5 p-6"><div className="flex flex-wrap items-center justify-between gap-3"><h2 className="text-lg font-semibold text-[var(--ds-color-heading)]">{t('Dengeleme sertifikaları', 'Offset certificates')}</h2><span className="rounded-full bg-neutral-100 px-3 py-1 text-xs text-neutral-500">{t('İtfa kaydı bekleniyor', 'Awaiting retirement record')}</span></div><p className="mt-3 text-sm text-neutral-500">{t('Doğrulanmış kredi itfasına ait belgeler burada yer alacak.', 'Documents for verified credit retirements will appear here.')}</p></section>

      </div>
    </HotelPanelFrame>
  );
}
