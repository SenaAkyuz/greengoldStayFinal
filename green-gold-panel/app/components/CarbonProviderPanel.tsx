'use client';
import { useState, useTransition } from 'react';
import type {
  CarbonProviderStatus,
  HotelCarbonInput,
  HotelInfo,
  ImportMeasurementResult,
  ProviderImportInput,
} from '@/lib/api';
import {
  activateProviderMeasurement,
  importProviderMeasurement,
} from '../ayarlar/actions';
import { CarbonDataEntry } from './CarbonDataEntry';
import { createSampleSource } from './carbon-entry-source';
import { useLocale } from '@/lib/i18n/client';
import { intlLocale, tx } from '@/lib/i18n/locale';
import { serverText } from '@/lib/connecthub/server-text';

/**
 * 3pmetrics ölçümü — OTEL YÖNETİCİSİNE görünen ekran.
 *
 * Akış:
 *   1. Otel emisyon verisini (fatura/sayaç miktarları) BU panelden girer;
 *      kayıt 3pmetrics'e yazılır, 3pmetrics emisyonu hesaplar
 *      (CarbonDataEntry). 3pmetrics arayüzünden girilen veri de sayılır.
 *   2. Dönemi + 3pmetrics'te OLMAYAN otel verisini (oda, dolu oda-gece,
 *      alanlar) girer, "3pmetrics sonucunu getir" der (Carbon Summary).
 *   3. Sonucu görür; onaylarsa "Widget fiyatına uygula" der.
 *
 * DİL KURALI: bu ekran otel müşterisine bakar, geliştirme ekibine değil.
 * Endpoint adı, migration numarası gibi proje içi terimler BURAYA YAZILMAZ.
 *
 * DÜRÜSTLÜK KURALI (korunur): bağlantı hazır değilse ekran "bağlı" görünmez
 * ve ölçüm sonucu için doğrulanmış dengeleme/sertifika iddiası kurulmaz.
 */

const inputClass =
  'mt-1.5 w-full rounded-lg border border-[var(--ds-color-border)] bg-white px-3 py-2.5 text-sm text-[var(--ds-color-heading)] focus:outline-none focus:ring-2 focus:ring-emerald-200';

type NumericField =
  | 'rooms'
  | 'occupied_room_nights'
  | 'total_area_m2'
  | 'guestrooms_area_m2'
  | 'meeting_area_m2';

const NUMERIC_FIELDS: [NumericField, string, string][] = [
  ['rooms', 'Oda sayısı', 'Number of rooms'],
  ['occupied_room_nights', 'Dolu oda-gece (dönem toplamı)', 'Occupied room-nights (period total)'],
  ['total_area_m2', 'Toplam kapalı alan (m²)', 'Total indoor area (m²)'],
  ['guestrooms_area_m2', 'Oda alanı (m²)', 'Guest room area (m²)'],
  ['meeting_area_m2', 'Toplantı alanı (m²)', 'Meeting space (m²)'],
];

function initialForm(hotel: HotelInfo): Record<keyof ProviderImportInput, string> {
  // Otel daha önce "Otele özgü hesap" yaptıysa aynı oda/alan verisi önerilir.
  const prior = (hotel.carbon_pricing as { input?: HotelCarbonInput } | null)
    ?.input;
  const text = (n: number | undefined) => (n === undefined ? '' : String(n));
  return {
    period_start: prior?.period_start ?? '2025-01-01',
    period_end: prior?.period_end ?? '2025-12-31',
    country: prior?.country ?? 'Turkey',
    rooms: text(prior?.rooms),
    occupied_room_nights: text(prior?.occupied_room_nights),
    total_area_m2: text(prior?.total_area_m2),
    guestrooms_area_m2: text(prior?.guestrooms_area_m2),
    meeting_area_m2: text(prior?.meeting_area_m2),
  };
}

export function CarbonProviderPanel({
  hotel,
  status,
  disabled,
}: {
  hotel: HotelInfo;
  status: CarbonProviderStatus | null;
  disabled: boolean;
}) {
  const locale = useLocale();
  const t = (tr: string, en: string) => tx(locale, tr, en);
  const [form, setForm] = useState(() => initialForm(hotel));
  // Tesis/bağlantı hazır olmadan akışı göstermek için: hiçbir şey gönderilmez.
  const [showSample, setShowSample] = useState(false);
  const [sampleSource] = useState(() => createSampleSource(locale));
  const [result, setResult] = useState<ImportMeasurementResult | null>(null);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [pending, startTransition] = useTransition();

  const ready =
    status?.provider_configured === true &&
    status.schema_ready &&
    status.link !== null &&
    status.credentials_ready;
  const isDemo = hotel.role === 'demo_viewer';
  const locked = disabled || pending || !ready || isDemo;
  const fmt = (n: number, digits = 2) =>
    n.toLocaleString(intlLocale(locale), { maximumFractionDigits: digits });

  const fetchSummary = () =>
    startTransition(async () => {
      setMessage('');
      setError('');
      setResult(null);
      const numbers = Object.fromEntries(
        NUMERIC_FIELDS.map(([key]) => [key, Number(form[key])]),
      ) as Record<NumericField, number>;
      if (Object.values(numbers).some((n) => !Number.isFinite(n) || form.rooms === '')) {
        setError(t('Oda, dolu oda-gece ve alan bilgilerini eksiksiz girin.', 'Enter all room, occupied room-night and area details.'));
        return;
      }
      const response = await importProviderMeasurement({
        period_start: form.period_start,
        period_end: form.period_end,
        country: form.country,
        ...numbers,
      });
      if (response.error || !response.data) {
        setError(response.error ?? t('3pmetrics verisi alınamadı.', '3pmetrics data could not be retrieved.'));
        return;
      }
      setResult(response.data);
      if (response.data.duplicate) {
        setMessage(t('Bu dönem ve bilgilerle aynı sonuç daha önce alınmıştı.', 'The same result was already retrieved for this period and these details.'));
      }
    });

  const apply = () =>
    startTransition(async () => {
      if (!result) return;
      setMessage('');
      setError('');
      const response = await activateProviderMeasurement(result.measurement.id);
      if (response.error || !response.data) {
        setError(response.error ?? t('Widget fiyatı güncellenemedi.', 'The widget price could not be updated.'));
        return;
      }
      const price = `${fmt(response.data.pricing.amount_per_night)} ${response.data.pricing.currency}`;
      setMessage(
        locale === 'en'
          ? `Widget price updated: ${price} per night. If you sell the contribution as an extra in a booking engine such as HotelRunner, set the Green Gold extra’s price there to ${price} as well; that price does not change automatically.`
          : `Widget fiyatı güncellendi: gecelik ${price}. Katkıyı HotelRunner gibi bir rezervasyon motorunda ekstra olarak satıyorsanız, oradaki Green Gold ekstrasının fiyatını da ${price} yapın; o fiyat otomatik değişmez.`,
      );
    });

  return (
    <section className="gg-card overflow-hidden">
      <header className="border-b border-emerald-100 bg-emerald-50/60 p-6">
        <span className="text-xs font-semibold uppercase tracking-wider text-emerald-700">
          {t('Karbon ölçümü', 'Carbon measurement')}
        </span>
        <h2 className="mt-2 text-xl font-semibold text-[var(--ds-color-heading)]">
          {t('3pmetrics ölçümü', '3pmetrics measurement')}
        </h2>
        <p className="mt-2 text-sm text-neutral-600">
          {t('Tüketim verilerinizi buradan girersiniz; 3pmetrics emisyonu hesaplar. GreenGold Stay seçtiğiniz dönemin sonucunu alır, oda-gece katsayısına ve gecelik katkıya çevirir.', 'You enter your consumption data here; 3pmetrics calculates the emissions. GreenGold Stay takes the result for the period you choose and converts it into a room-night coefficient and a nightly contribution.')}
        </p>
      </header>

      <div className="space-y-6 p-6">
        {!ready && (
          <div className="rounded-xl border border-[var(--ds-color-border)] bg-[var(--ds-color-bg-soft)] p-4">
            <p className="text-sm font-semibold text-[var(--ds-color-heading)]">
              {t('3pmetrics bağlantısı hazırlanıyor', 'The 3pmetrics connection is being set up')}
            </p>
            <p className="mt-2 text-sm text-neutral-600">
              {status?.link
                ? t('Hesabınız bulundu; erişim anahtarı tanımlandığında bu ekrandan ölçüm sonucunuzu alabilirsiniz.', 'Your account was found; once the access key is set up you can retrieve your measurement result here.')
                : t('3pmetrics müşterisiyseniz hesabınızın bağlanması için destek ekibimizle iletişime geçin. Bağlantı yapıldığında bu ekrandan ölçüm sonucunuzu alabilirsiniz.', 'If you are a 3pmetrics customer, contact our support team to connect your account. Once connected, you can retrieve your measurement result here.')}
            </p>
            <p className="mt-2 text-sm text-neutral-600">
              {t('O zamana kadar karbon hesabınızı', 'Until then, you can create your carbon calculation in the')}{' '}
              <strong className="font-medium text-[var(--ds-color-heading)]">
                {t('Otele özgü hesap', 'Hotel-specific calculation')}
              </strong>{' '}
              {t('veya', 'or')}{' '}
              <strong className="font-medium text-[var(--ds-color-heading)]">
                {t('Bölgesel ortalama', 'Regional average')}
              </strong>{' '}
              {t('sekmesinden oluşturabilirsiniz; widget fiyatınız oradan güncellenir.', 'tab; your widget price is updated from there.')}
            </p>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-sky-100 bg-sky-50/50 p-4">
          <p className="text-sm text-neutral-700">
            {t('Veri girişinin nasıl işlediğini örnek verilerle görün. Örnek akışta hiçbir kayıt 3pmetrics’e gönderilmez.', 'See how data entry works with sample data. No records are sent to 3pmetrics in the sample flow.')}
          </p>
          <button
            type="button"
            onClick={() => setShowSample((v) => !v)}
            className="rounded-lg border border-sky-200 bg-white px-4 py-2 text-sm font-medium text-sky-900"
          >
            {showSample ? t('Örnek akışı kapat', 'Close sample flow') : t('Örnek akışı göster', 'Show sample flow')}
          </button>
        </div>

        {showSample && (
          <div>
            <h3 className="text-sm font-semibold text-[var(--ds-color-heading)]">
              {t('Örnek: tüketim verisi girişi', 'Sample: consumption data entry')}
            </h3>
            <p className="mt-1 mb-4 text-xs text-neutral-500">
              {t('Gerçek kullanımda kaynak listesi otelinizin 3pmetrics tesis tanımından gelir; kayıtlar 3pmetrics’e gönderilir ve emisyon orada hesaplanır.', 'In real use, the source list comes from your hotel’s 3pmetrics property setup; records are sent to 3pmetrics and emissions are calculated there.')}
            </p>
            <CarbonDataEntry
              locked={disabled}
              environment={status?.environment}
              source={sampleSource}
            />
          </div>
        )}

        {status?.link && (
          <div className="rounded-xl border border-emerald-100 p-4 text-sm">
            <p className="text-xs text-neutral-500">{t('Bağlı 3pmetrics hesabı', 'Connected 3pmetrics account')}</p>
            <p className="mt-1 font-medium text-[var(--ds-color-heading)]">
              {status.link.external_property_name ??
                status.link.external_property_id}
            </p>
            {status.environment === 'sandbox' && (
              <p className="mt-1 text-xs text-amber-700">
                {t('Test ortamı — sonuçlar örnek veridir.', 'Test environment — results are sample data.')}
              </p>
            )}
          </div>
        )}

        {ready && !showSample && (
          <div>
            <h3 className="text-sm font-semibold text-[var(--ds-color-heading)]">
              {t('1. Tüketim verilerinizi girin', '1. Enter your consumption data')}
            </h3>
            <p className="mt-1 mb-4 text-xs text-neutral-500">
              {t('Elektrik, doğalgaz, yakıt gibi kaynaklar 3pmetrics hesabınızdaki tanımlara göre listelenir. Her kayıt 3pmetrics’e gönderilir ve emisyon orada hesaplanır.', 'Sources such as electricity, natural gas and fuel are listed according to the setup in your 3pmetrics account. Each record is sent to 3pmetrics and emissions are calculated there.')}
            </p>
            <CarbonDataEntry
              locked={disabled || isDemo}
              environment={status?.environment}
            />
            {isDemo && (
              <p className="mt-2 text-xs text-neutral-500">
                {t('Demo hesabı veri gönderemez.', 'The demo account cannot send data.')}
              </p>
            )}
          </div>
        )}

        <div className={ready ? 'border-t border-neutral-100 pt-6' : ''}>
          <h3 className="text-sm font-semibold text-[var(--ds-color-heading)]">
            {ready ? '2. ' : ''}{t('Ölçüm sonucunu al', 'Get the measurement result')}
          </h3>
          <p className="mt-1 text-xs text-neutral-500">
            {t('Dönem, verilerini girdiğiniz tarihleri kapsamalı. Sonuç, 3pmetrics hesabınızdaki tüm tesislerin bu dönemdeki toplam emisyonudur. Oda ve alan bilgileri bu sonucu konaklamaya ayırmak ve dolu oda-geceye bölmek için kullanılır.', 'The period must cover the dates you entered data for. The result is the total emissions of all properties in your 3pmetrics account for this period. Room and area details are used to allocate this result to stays and divide it by occupied room-nights.')}
          </p>
          <fieldset disabled={locked} className="mt-4 grid gap-4 sm:grid-cols-2">
            <label className="block text-sm font-medium text-neutral-700">
              {t('Dönem başlangıcı', 'Period start')}
              <input
                className={inputClass}
                type="date"
                value={form.period_start}
                onChange={(e) =>
                  setForm((f) => ({ ...f, period_start: e.target.value }))
                }
              />
            </label>
            <label className="block text-sm font-medium text-neutral-700">
              {t('Dönem bitişi', 'Period end')}
              <input
                className={inputClass}
                type="date"
                value={form.period_end}
                onChange={(e) =>
                  setForm((f) => ({ ...f, period_end: e.target.value }))
                }
              />
            </label>
            {NUMERIC_FIELDS.map(([key, trLabel, enLabel]) => (
              <label key={key} className="block text-sm font-medium text-neutral-700">
                {t(trLabel, enLabel)}
                <input
                  className={inputClass}
                  type="number"
                  min={key === 'meeting_area_m2' ? 0 : 1}
                  value={form[key]}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, [key]: e.target.value }))
                  }
                />
              </label>
            ))}
          </fieldset>
          <button
            type="button"
            onClick={fetchSummary}
            disabled={locked}
            className="mt-4 rounded-lg bg-[var(--ds-palette-pine-700)] px-5 py-2.5 text-sm font-semibold text-white disabled:opacity-50"
          >
            {pending && !result ? t('Alınıyor…', 'Retrieving…') : t('3pmetrics sonucunu getir', 'Get 3pmetrics result')}
          </button>
          {isDemo && ready && (
            <p className="mt-2 text-xs text-neutral-500">
              {t('Demo hesabı ölçüm alamaz.', 'The demo account cannot retrieve measurements.')}
            </p>
          )}
        </div>

        {result && (
          <div className="rounded-xl border border-emerald-100 p-4">
            <p className="text-xs text-neutral-500">
              {result.measurement.period_start} — {result.measurement.period_end}
            </p>
            <ul className="mt-2 space-y-1 text-sm text-neutral-700">
              {result.summary.scopes.map((scope) => (
                <li key={scope.scopeLabel} className="flex justify-between">
                  <span>{scope.scopeTitle}</span>
                  <span>{fmt(scope.total, 3)} tCO₂e</span>
                </li>
              ))}
              <li className="flex justify-between border-t border-neutral-100 pt-1 font-medium text-[var(--ds-color-heading)]">
                <span>{t('Toplam', 'Total')}</span>
                <span>{fmt(result.summary.totalEmissions, 3)} tCO₂e</span>
              </li>
            </ul>
            <p className="mt-3 text-sm text-neutral-600">
              {locale === 'en'
                ? `Share allocated to stays ${fmt(result.pricing.room_share * 100, 1)}% · Occupancy ${fmt(result.pricing.occupancy_percent, 1)}%`
                : `Konaklama payı %${fmt(result.pricing.room_share * 100, 1)} · Doluluk %${fmt(result.pricing.occupancy_percent, 1)}`}
            </p>
            <p className="mt-1 text-sm font-medium text-[var(--ds-color-heading)]">
              {fmt(result.pricing.coefficient_kg)} kgCO₂e / {t('oda-gece', 'room-night')} · {t('gecelik', 'per night')}{' '}
              {fmt(result.pricing.amount_per_night)} {result.pricing.currency}
            </p>
            {result.pricing.warnings.map((warning) => (
              <p key={warning} className="mt-1 text-xs text-amber-700">
                {serverText(warning, locale)}
              </p>
            ))}
            <p className="mt-3 text-xs text-neutral-500">
              {t('Bu sonuç henüz uygulanmadı. “Widget fiyatına uygula” dediğinizde oda-gece katsayısı ve gecelik katkı tutarı otelinize kaydedilir; widget yeni fiyatı hemen kullanır.', 'This result has not been applied yet. When you choose “Apply to widget price”, the room-night coefficient and nightly contribution are saved to your hotel and the widget uses the new price immediately.')}
            </p>
            <button
              type="button"
              onClick={apply}
              disabled={disabled || pending || isDemo}
              className="mt-4 rounded-lg bg-[var(--ds-palette-pine-700)] px-5 py-2.5 text-sm font-semibold text-white disabled:opacity-50"
            >
              {pending ? t('Uygulanıyor…', 'Applying…') : t('Widget fiyatına uygula', 'Apply to widget price')}
            </button>
          </div>
        )}

        {status?.active_measurement && (
          <div className="border-t border-neutral-100 pt-6">
            <p className="text-xs text-neutral-500">
              {t('Widget fiyatını belirleyen ölçüm', 'Measurement setting the widget price')}
            </p>
            <p className="mt-1 text-sm font-medium text-[var(--ds-color-heading)]">
              {status.active_measurement.period_start} —{' '}
              {status.active_measurement.period_end}
            </p>
            <p className="mt-1 text-sm text-neutral-600">
              {status.active_measurement.room_night_kg === null
                ? t('Oda-gece katsayısı türetilmedi.', 'No room-night coefficient was derived.')
                : `${fmt(status.active_measurement.room_night_kg)} kgCO₂e / ${t('oda-gece', 'room-night')}`}
            </p>
          </div>
        )}

        {error && (
          <p role="alert" className="text-sm text-red-700">
            {error}
          </p>
        )}
        {message && (
          <p aria-live="polite" className="text-sm text-emerald-800">
            {message}
          </p>
        )}

        {/* Doğruluk ibaresi KORUNUR: ölçüm ile kredi itfası ayrı süreçlerdir,
            ölçüm kaydı dengeleme sertifikası yerine geçmez. */}
        <p className="text-xs text-neutral-500">
          {t('Ölçüm sonucu, tesisinizin dönemsel emisyon hesabını belgeler. Karbon kredisi itfası ve dengeleme sertifikası ayrı süreçlerdir.', 'The measurement result documents your property’s emissions for the period. Carbon credit retirement and offset certificates are separate processes.')}
        </p>
      </div>
    </section>
  );
}
