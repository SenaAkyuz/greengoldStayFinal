'use client';

import { useEffect, useState } from 'react';
import type { CarbonOptions, HotelInfo } from '@/lib/api';
import { useLocale } from '@/lib/i18n/client';
import { intlLocale, tx, type Locale } from '@/lib/i18n/locale';

const input = 'mt-2 w-full rounded-lg border border-[var(--ds-color-border)] bg-white px-3 py-2.5 text-sm';
const sorted = (values: string[]) => [...new Set(values)].sort((a, b) => a.localeCompare(b));
const classLabel = (value: string, locale: Locale) => locale === 'en' ? (value === 'All Hotels' ? 'All hotel classes' : value.replace(' Star', '-star')) : value === 'All Hotels' ? 'Tüm otel sınıfları' : value.replace(' Star', ' yıldız');

export function CarbonPricingCalculator({ hotel, options, disabled }: { hotel: HotelInfo; options: CarbonOptions | null; disabled: boolean }) {
  const locale = useLocale();
  const t = (tr: string, en: string) => tx(locale, tr, en);
  const saved = hotel.carbon_pricing;
  const rows = options?.rows ?? [];
  const savedCountry = rows.some(r => r.country === saved?.country) ? saved?.country ?? '' : '';
  const savedRegion = rows.some(r => r.country === savedCountry && r.state === saved?.state) ? saved?.state ?? '' : '';
  const savedClasses = rows.filter(r => r.country === savedCountry && r.state === savedRegion).map(r => r.class);
  const savedClass = savedClasses.includes(saved?.hotel_class ?? '')
    ? saved?.hotel_class ?? ''
    : savedClasses.includes('All Hotels') ? 'All Hotels' : savedClasses[0] ?? '';
  const [country, setCountry] = useState(savedCountry);
  const [region, setRegion] = useState(savedRegion);
  const [hotelClass, setHotelClass] = useState(savedClass);
  const [nights, setNights] = useState('3');
  if (!options) return <section role="alert" className="gg-card p-6">{t('Karbon hesaplayıcı yüklenemedi. API bağlantısını kontrol edin. Mevcut gecelik tutar korunur.', 'The carbon calculator could not be loaded. Check the API connection. The current nightly amount is kept.')}</section>;

  const countries = sorted(options.rows.map(r => r.country));
  const countryRows = options.rows.filter(r => r.country === country);
  const regions = sorted(countryRows.filter(r => r.state).map(r => r.state));
  const hasCountryWide = countryRows.some(r => !r.state);
  const classes = sorted(countryRows.filter(r => r.state === region).map(r => r.class));
  const matches = options.rows.filter(r => r.country === country && r.state === region && r.class === hotelClass);
  const coefficient = matches.length ? matches.reduce((sum, r) => sum + r.room, 0) / matches.length : null;
  const supported = ['EUR', 'USD', 'TRY', 'GBP'].includes(hotel.currency);
  const amount = coefficient === null ? null : Math.round((coefficient / 1000 * options.demo_price_per_tonne + Number.EPSILON) * 100) / 100;
  const valid = supported && amount !== null && amount > 0 && amount <= 1000;
  const count = Number(nights);
  const validNights = Number.isInteger(count) && count >= 1 && count <= 365;
  const money = (n: number) => `${n.toLocaleString(intlLocale(locale), { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${hotel.currency}`;
  const num = (n: number) => n.toLocaleString(intlLocale(locale), { maximumFractionDigits: 4 });

  return <section className="gg-card overflow-hidden">
    {hotel.role === 'demo_viewer' && <DemoPreviewSync amount={valid ? amount : null} coefficient={valid ? coefficient : null} currency={hotel.currency} />}
    <div className="border-b border-emerald-100 bg-emerald-50/60 p-6">
      <span className="text-xs font-semibold uppercase tracking-wider text-emerald-700">{t('Karbon ve katkı hesabı', 'Carbon and contribution calculation')}</span>
      <h2 className="mt-2 text-xl font-semibold text-[var(--ds-color-heading)]">{t('Oteliniz için gecelik katkıyı hesaplayın', 'Calculate the nightly contribution for your hotel')}</h2>
      <p className="mt-2 text-sm text-neutral-600">{t('Greenview bölgesel katsayısı.', 'Greenview regional coefficient.')}</p>
    </div>
    <fieldset disabled={disabled} className="space-y-6 p-6">
      <div className="grid gap-4 sm:grid-cols-3">
        <label className="text-sm font-medium">{t('1. Ülke', '1. Country')}
          <select className={input} value={country} onChange={e => {
            const nextCountry = e.target.value;
            const nextRows = options.rows.filter(r => r.country === nextCountry);
            const nextRegions = sorted(nextRows.filter(r => r.state).map(r => r.state));
            const nextRegion = nextRows.some(r => !r.state) ? '' : nextRegions[0] ?? '';
            const nextClasses = sorted(nextRows.filter(r => r.state === nextRegion).map(r => r.class));
            setCountry(nextCountry);
            setRegion(nextRegion);
            setHotelClass(nextClasses.includes('All Hotels') ? 'All Hotels' : nextClasses[0] ?? '');
          }}>
            <option value="">{t('Ülke seçin', 'Select a country')}</option>
            {countries.map(c => <option key={c} value={c}>{c === 'Turkey' ? t('Türkiye', 'Türkiye') : c}</option>)}
          </select>
        </label>
        <label className="text-sm font-medium">{t('2. Bölge / eyalet', '2. Region / state')}
          <select className={input} value={region} disabled={!country || !countryRows.length} onChange={e => {
            const nextRegion = e.target.value;
            const nextClasses = sorted(countryRows.filter(r => r.state === nextRegion).map(r => r.class));
            setRegion(nextRegion);
            setHotelClass(nextClasses.includes('All Hotels') ? 'All Hotels' : nextClasses[0] ?? '');
          }}>
            {hasCountryWide && <option value="">{t('Ülke geneli', 'Country-wide')}</option>}
            {regions.map(r => <option key={r}>{r}</option>)}
          </select>
          <span className="mt-1 block text-xs text-neutral-500">{country && hasCountryWide && !regions.length ? t('Bu ülke için hesap ülke genelinde yapılır.', 'For this country the calculation is country-wide.') : t('Yalnızca kaynakta bulunan bölgeler listelenir.', 'Only regions available in the source are listed.')}</span>
        </label>
        <label className="text-sm font-medium">{t('3. Otel sınıfı', '3. Hotel class')}
          <select className={input} value={hotelClass} disabled={!country || !classes.length} onChange={e => setHotelClass(e.target.value)}>
            {!country && <option value="All Hotels">{t('Önce ülke seçin', 'Select a country first')}</option>}
            {classes.map(c => <option key={c} value={c}>{classLabel(c, locale)}</option>)}
          </select>
        </label>
      </div>
      {/* Doğruluk ibaresi KORUNUR: bu bir referans fiyattır, güncel karbon
          piyasası kotasyonu değildir. Dil profesyonelleştirildi. */}
      <p className="rounded-lg border border-[var(--ds-color-border)] bg-[var(--ds-color-bg-soft)] p-3 text-sm text-neutral-600">{t('Hesaplamada kullanılan ton fiyatı:', 'Price per tonne used in the calculation:')} <strong className="font-medium text-[var(--ds-color-heading)]">{money(options.demo_price_per_tonne)} / tCO₂e</strong>. {t('Sabit referans fiyattır; güncel karbon piyasası kotasyonu değildir.', 'This is a fixed reference price, not a current carbon market quote.')}</p>
      <div aria-live="polite">
        {valid && coefficient !== null && amount !== null ? <>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="rounded-xl border border-emerald-100 p-5"><p className="text-sm text-neutral-500">{t('Karbon ayak izi / oda-gece', 'Carbon footprint / room-night')}</p><p className="mt-2 text-2xl font-semibold text-[var(--ds-palette-pine-700)]">{num(coefficient)} <span className="text-sm">kgCO₂e</span></p></div>
            <div className="rounded-xl bg-[var(--ds-palette-pine-700)] p-5 text-white"><p className="text-sm text-emerald-100">{t('Hesaplanan katkı / oda-gece', 'Calculated contribution / room-night')}</p><p className="mt-2 text-2xl font-semibold">{money(amount)}</p></div>
          </div>
          <p className="mt-3 text-xs text-neutral-500">{num(coefficient)} ÷ {t('1.000', '1,000')} × {money(options.demo_price_per_tonne)}. </p>
          <p className="mt-2 text-xs text-neutral-500">{t('Kaynak yöntemi:', 'Source method:')} {[...new Set(matches.map(r => r.room_method ?? t('Belirtilmemiş', 'Not specified')))].join(' / ')}.</p>
          <div className="mt-5 rounded-xl bg-neutral-50 p-4">
            <label className="text-sm font-medium">{t('Widget önizlemesi · 1 oda için gece sayısı', 'Widget preview · nights for 1 room')}<input type="number" min="1" max="365" step="1" className={input} value={nights} onChange={e => setNights(e.target.value)} /></label>
            {validNights ? <p className="mt-3 text-sm">{money(amount)} × {count} {t('gece', count === 1 ? 'night' : 'nights')} = <strong>{money(Math.round(amount * count * 100) / 100)}</strong> · {num(coefficient * count)} kgCO₂e</p> : <p className="mt-3 text-sm">{t('1–365 arasında tam gece sayısı girin.', 'Enter a whole number of nights between 1 and 365.')}</p>}
          </div>
        </> : <p className="text-sm text-neutral-600">{!country ? t('Hesaplamak için otelinizin ülkesini seçin.', 'Select your hotel’s country to calculate.') : !supported ? t('Bu para birimi hesaplayıcıda desteklenmiyor.', 'This currency is not supported by the calculator.') : t('Bu seçim için kullanılabilir hesap bulunamadı. Seçiminizi değiştirin.', 'No calculation is available for this selection. Change your selection.')}</p>}
      </div>
      <p className="text-xs text-neutral-500"><a className="underline" href={options.source.url} target="_blank" rel="noreferrer">Greenview HFT {options.source.version}</a> · {options.source.data_year}</p>
      <p className="text-sm text-neutral-600">{hotel.role === 'demo_viewer'
        ? t('Bu sonuç aynı sekmedeki Misafir Önizleme widget’ında kullanılacak.', 'This result will be used in the Guest Preview widget in the same tab.')
        : <>{t('Kayıtlı widget fiyatı:', 'Saved widget price:')} <strong>{money(hotel.amount_per_night)} / {t('oda-gece', 'room-night')}</strong>. {t('Sayfanın altındaki Kaydet düğmesiyle widget’a uygulanır.', 'It is applied to the widget with the Save button at the bottom of the page.')}</>}</p>
      {country && <>
        <input type="hidden" name="carbon_country" value={country} />
        <input type="hidden" name="carbon_state" value={region} />
        <input type="hidden" name="carbon_hotel_class" value={hotelClass} />
      </>}
    </fieldset>
  </section>;
}

function DemoPreviewSync({ amount, coefficient, currency }: { amount: number | null; coefficient: number | null; currency: string }) {
  useEffect(() => {
    if (amount === null || coefficient === null) {
      window.sessionStorage.removeItem('greengold_demo_carbon_preview');
      return;
    }
    window.sessionStorage.setItem('greengold_demo_carbon_preview', JSON.stringify({
      amount_per_night: amount,
      estimated_co2_per_night_kg: coefficient,
      currency,
      source: 'regional',
    }));
  }, [amount, coefficient, currency]);
  return null;
}
