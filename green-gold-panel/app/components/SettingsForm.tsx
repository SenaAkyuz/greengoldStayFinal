'use client';

import { useActionState, useState } from 'react';
import { CarbonSettings } from './CarbonSettings';
import type {
  CarbonOptions,
  CarbonProviderStatus,
  HotelInfo,
} from '@/lib/api';
import { saveSettings, type SettingsState } from '../ayarlar/actions';
import { useLocale } from '@/lib/i18n/client';
import { intlLocale, tx } from '@/lib/i18n/locale';

const COMMON_TZ = [
  'Europe/Istanbul',
  'Europe/London',
  'Europe/Berlin',
  'Europe/Paris',
  'America/New_York',
  'America/Los_Angeles',
  'Asia/Dubai',
  'Asia/Tokyo',
];

const initialState: SettingsState = { status: 'idle', message: '' };

export function SettingsForm({
  hotel,
  carbonOptions,
  providerStatus,
}: {
  hotel: HotelInfo;
  carbonOptions: CarbonOptions | null;
  providerStatus: CarbonProviderStatus | null;
}) {
  const locale = useLocale();
  const t = (tr: string, en: string) => tx(locale, tr, en);
  const [state, formAction, isPending] = useActionState(
    saveSettings,
    initialState,
  );
  const [origins, setOrigins] = useState<string[]>(hotel.allowed_origins ?? []);
  const [originDraft, setOriginDraft] = useState('');
  const [logoUrl, setLogoUrl] = useState(hotel.logo_url ?? '');
  const [brandColor, setBrandColor] = useState(hotel.brand_color ?? '');

  const HEX6 = /^#[0-9a-fA-F]{6}$/;
  const validColor = HEX6.test(brandColor) ? brandColor : '';
  const accent = validColor || '#1a7f5a';
  const validLogo = /^https:\/\//.test(logoUrl) ? logoUrl : '';
  const isDemo = hotel.role === 'demo_viewer';
  const hotelTypeLabel =
    hotel.hotel_type === 'premium'
      ? 'Premium'
      : hotel.hotel_type === 'resort'
        ? 'Resort'
        : t('Şehir (city)', 'City');

  const addOrigin = () => {
    const v = originDraft.trim().replace(/\/+$/, '');
    if (v && !origins.includes(v)) setOrigins([...origins, v]);
    setOriginDraft('');
  };
  const removeOrigin = (o: string) =>
    setOrigins(origins.filter((x) => x !== o));

  return (
    <form action={formAction} className="mt-6 space-y-8">
      {isDemo && (
        <div
          role="status"
          className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800"
        >
          {t('Görüntüleme hesabı · değişiklikler kaydedilmez.', 'View-only account · changes are not saved.')}
        </div>
      )}

      <CarbonSettings
        hotel={hotel}
        options={carbonOptions}
        providerStatus={providerStatus}
        disabled={isPending}
      />

      {/* fieldset disabled: demo modunda tüm form kontrollerini tek yerden kapatır */}
      <fieldset
        disabled={isDemo}
        className="space-y-8 border-0 p-0 disabled:opacity-70"
      >
      {/* Düzenlenebilir */}
      <section className="gg-card p-6">
        <h2 className="text-sm font-semibold text-neutral-900">
          {t('Otel bilgileri', 'Hotel details')}
        </h2>
        <div className="mt-4 grid grid-cols-1 gap-5 sm:grid-cols-2">
          <Field label={t('Otel adı', 'Hotel name')} htmlFor="name">
            <input
              id="name"
              name="name"
              type="text"
              required
              maxLength={120}
              defaultValue={hotel.hotel_name}
              className={inputCls}
            />
          </Field>

          <Field label={t('Şehir', 'City')} htmlFor="city">
            <input
              id="city"
              name="city"
              type="text"
              maxLength={120}
              defaultValue={hotel.city ?? ''}
              className={inputCls}
            />
          </Field>

          <Field
            label={t('Zaman dilimi', 'Time zone')}
            htmlFor="timezone"
            hint={t('Raporların gün/ay sınırları bu diline göre hesaplanır.', 'Day and month boundaries in reports are calculated in this time zone.')}
          >
            <input
              id="timezone"
              name="timezone"
              type="text"
              list="tz-list"
              required
              defaultValue={hotel.timezone}
              className={inputCls}
            />
            <datalist id="tz-list">
              {COMMON_TZ.map((tz) => (
                <option key={tz} value={tz} />
              ))}
            </datalist>
          </Field>
        </div>
      </section>

      {/* İzin verilen origin'ler — Entegrasyon ekranı bu çapaya bağlanır (UX-6.2). */}
      <section id="izinli-domainler" className="gg-card p-6" style={{ scrollMarginTop: 'calc(var(--ds-topbar-height) + 16px)' }}>
        <h2 className="text-sm font-semibold text-neutral-900">
          {t('İzin verilen alan adları (origin)', 'Allowed domains (origins)')}
        </h2>
        <p className="mt-1 text-xs text-neutral-500">
          {t('Widget yalnızca bu domain’lerden çalışır. Canlıya almadan önce otelin sitesini ekleyin', 'The widget only runs on these domains. Add the hotel’s site before going live')} ({t('ör.', 'e.g.')} <code>https://oteliniz.com</code>).
        </p>

        {/* Hidden input'lar: origins formData ile gider (boşsa temizlenir). */}
        {origins.map((o) => (
          <input key={o} type="hidden" name="allowed_origins" value={o} />
        ))}

        <div className="mt-4 flex flex-wrap gap-2">
          {origins.length === 0 && (
            <span className="text-sm text-neutral-400">
              {t('Henüz origin yok — widget hiçbir sitede çalışmaz.', 'No origins yet — the widget will not run on any site.')}
            </span>
          )}
          {origins.map((o) => (
            <span
              key={o}
              className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-sm text-emerald-800"
            >
              <span className="font-mono text-xs">{o}</span>
              <button
                type="button"
                onClick={() => removeOrigin(o)}
                aria-label={locale === 'en' ? `Remove ${o}` : `${o} kaldır`}
                className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded text-emerald-600 hover:text-emerald-900 focus:outline-none focus:ring-2 focus:ring-emerald-600/40"
              >
                ×
              </button>
            </span>
          ))}
        </div>

        <div className="mt-3 flex items-center gap-2">
          <input
            type="text"
            value={originDraft}
            onChange={(e) => setOriginDraft(e.currentTarget.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                addOrigin();
              }
            }}
            placeholder="https://oteliniz.com"
            className={inputCls}
          />
          <button
            type="button"
            onClick={addOrigin}
            className="inline-flex min-h-[44px] shrink-0 items-center rounded-lg border border-neutral-300 px-3 text-sm font-medium text-neutral-700 transition hover:bg-neutral-50 focus:outline-none focus:ring-2 focus:ring-[var(--ds-color-data-1)]/40"
          >
            {t('Ekle', 'Add')}
          </button>
        </div>
      </section>

      {/* Marka (otel düzenleyebilir) */}
      <section className="gg-card p-6">
        <h2 className="text-sm font-semibold text-neutral-900">{t('Marka', 'Brand')}</h2>
        <p className="mt-1 text-xs text-neutral-500">
          {t('Logo ve aksan rengi widget’ta görünür. Logo yalnızca', 'The logo and accent colour appear in the widget. The logo must be an')}{' '}
          <code>https</code> {t('adres olabilir; renk 6 haneli hex (#RRGGBB).', 'address; the colour must be 6-digit hex (#RRGGBB).')}
        </p>

        <div className="mt-4 grid grid-cols-1 gap-5 sm:grid-cols-2">
          <Field
            label={t('Logo URL (https)', 'Logo URL (https)')}
            htmlFor="logo_url"
            hint={t('Boş bırakılırsa varsayılan yaprak simgesi kullanılır.', 'If left empty, the default leaf icon is used.')}
          >
            <input
              id="logo_url"
              type="url"
              inputMode="url"
              maxLength={500}
              placeholder="https://oteliniz.com/logo.png"
              value={logoUrl}
              onChange={(e) => setLogoUrl(e.currentTarget.value)}
              className={inputCls}
            />
          </Field>

          <Field label={t('Marka rengi', 'Brand colour')} htmlFor="brand_color_text">
            <div className="flex items-center gap-2">
              <input
                type="color"
                aria-label={t('Renk seçici', 'Colour picker')}
                value={accent}
                onChange={(e) => setBrandColor(e.currentTarget.value)}
                className="h-9 w-10 shrink-0 cursor-pointer rounded-lg border border-neutral-300 bg-white p-0.5"
              />
              <input
                id="brand_color_text"
                type="text"
                maxLength={7}
                placeholder="#1a7f5a"
                value={brandColor}
                onChange={(e) => setBrandColor(e.currentTarget.value)}
                className={inputCls}
              />
              {brandColor && (
                <button
                  type="button"
                  onClick={() => setBrandColor('')}
                  className="inline-flex min-h-[44px] shrink-0 items-center rounded-lg border border-neutral-300 px-2.5 text-xs font-medium text-neutral-600 hover:bg-neutral-50 focus:outline-none focus:ring-2 focus:ring-[var(--ds-color-data-1)]/40"
                >
                  {t('Temizle', 'Clear')}
                </button>
              )}
            </div>
            {brandColor && !validColor && (
              <span className="mt-1 block text-xs text-amber-600">
                {t('Geçersiz renk — #RRGGBB biçiminde olmalı.', 'Invalid colour — it must be in #RRGGBB format.')}
              </span>
            )}
          </Field>
        </div>

        {/* boşsa gönderme: action boş değeri atlar, backend'e geçersiz gitmez */}
        <input type="hidden" name="logo_url" value={validLogo} />
        <input type="hidden" name="brand_color" value={validColor} />

        {/* Canlı küçük önizleme */}
        <div className="mt-5">
          <span className="text-xs font-medium text-neutral-500">{t('Önizleme', 'Preview')}</span>
          <div className="mt-2 inline-flex items-center gap-2.5 rounded-xl border border-neutral-200 bg-white px-3 py-2">
            <span
              className="grid h-8 w-8 place-items-center overflow-hidden rounded-lg text-white"
              style={{ backgroundColor: accent }}
            >
              {validLogo ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={validLogo}
                  alt=""
                  className="h-full w-full object-contain"
                />
              ) : (
                <LeafGlyph />
              )}
            </span>
            <span className="text-sm font-semibold" style={{ color: accent }}>
              {t('Katkıyı ekle', 'Add contribution')}
            </span>
          </div>
        </div>
      </section>

      {/* Read-only / korumalı */}
      <section className="gg-card p-6">
        <h2 className="text-sm font-semibold text-neutral-900">
          {t('Sabit alanlar', 'Fixed fields')}
        </h2>
        <p className="mt-1 text-xs text-neutral-500">
          {t('Bu alanlar panelden değiştirilemez.', 'These fields cannot be changed from the dashboard.')}
        </p>
        <div className="mt-4 grid grid-cols-1 gap-5 sm:grid-cols-2">
          <ReadOnlyField
            label={t('Para birimi', 'Currency')}
            value={hotel.currency}
            note={t('Şimdilik sabit (çoklu para birimi Faz 2).', 'Fixed for now (multiple currencies in Phase 2).')}
          />
          <ReadOnlyField
            label={t('Komisyon oranı', 'Commission rate')}
            value={locale === 'en' ? `${hotel.commission_rate.toLocaleString(intlLocale(locale))}%` : `%${hotel.commission_rate.toLocaleString('tr-TR')}`}
            note={t('Green Gold sözleşmesi; buradan değiştirilemez.', 'Set by the Green Gold contract; it cannot be changed here.')}
          />
          <ReadOnlyField
            label={t('Otel tipi', 'Hotel type')}
            value={hotelTypeLabel}
            note={t('Tanımlayıcı alan (şehir/premium ayrımı); Green Gold belirler.', 'Descriptive field (city/premium); set by Green Gold.')}
          />
          <ReadOnlyField
            label={t('Kayıtlı CO₂e katsayısı', 'Saved CO₂e coefficient')}
            value={`${hotel.estimated_co2_per_night_kg.toLocaleString(intlLocale(locale))} ${t('kgCO₂e/oda-gece', 'kgCO₂e/room-night')}`}
            note={hotel.carbon_pricing ? t('Son kaydedilen hesap.', 'The last saved calculation.') : t('Karbon hesabı henüz oluşturulmadı; varsayılan katsayı kullanılıyor.', 'No carbon calculation has been created yet; the default coefficient is used.')}
          />
          <ReadOnlyField
            label={t('Widget anahtarı', 'Widget key')}
            value={hotel.public_widget_key}
            note={t('Entegrasyon kodundaki genel anahtar.', 'The public key in the integration code.')}
            mono
          />
        </div>
      </section>

      <div className="flex items-center gap-3">
        <button
          type="submit"
          disabled={isPending}
          className="min-h-[44px] rounded-lg bg-[var(--ds-palette-pine-700)] px-5 text-sm font-semibold text-white transition hover:bg-[var(--ds-color-heading)] focus:outline-none focus:ring-2 focus:ring-[var(--ds-color-data-1)]/30 disabled:opacity-60"
        >
          {isPending ? t('Kaydediliyor…', 'Saving…') : t('Kaydet', 'Save')}
        </button>
        {state.status === 'success' && (
          <span className="text-sm font-medium text-emerald-700">
            {state.message}
          </span>
        )}
        {state.status === 'error' && (
          <span className="text-sm font-medium text-amber-700">
            {state.message}
          </span>
        )}
      </div>
      </fieldset>
    </form>
  );
}

const inputCls =
  'w-full rounded-lg border border-[var(--ds-color-border)] bg-[var(--ds-color-bg-soft)] px-3 py-2.5 text-sm text-[var(--ds-color-heading)] focus:border-[var(--ds-palette-pine-600)] focus:outline-none focus:ring-2 focus:ring-[var(--ds-color-data-1)]/20';

function LeafGlyph() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M4 20c0-8 6-14 16-14 0 10-6 14-14 14"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M8 16c3-3 6-4.5 9-5"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
      />
    </svg>
  );
}

function Field({
  label,
  htmlFor,
  hint,
  children,
}: {
  label: string;
  htmlFor: string;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <label htmlFor={htmlFor} className="block">
      <span className="text-sm font-medium text-neutral-700">{label}</span>
      <div className="mt-1.5">{children}</div>
      {hint && <span className="mt-1 block text-xs text-neutral-400">{hint}</span>}
    </label>
  );
}

function ReadOnlyField({
  label,
  value,
  note,
  mono,
}: {
  label: string;
  value: string;
  note: string;
  mono?: boolean;
}) {
  return (
    <div>
      <span className="text-sm font-medium text-neutral-700">{label}</span>
      <div className="mt-1.5">
        <input
          type="text"
          value={value}
          disabled
          readOnly
          className={
            'w-full cursor-not-allowed rounded-lg border border-neutral-200 bg-neutral-50 px-3 py-2 text-sm text-neutral-500 ' +
            (mono ? 'font-mono text-xs' : '')
          }
        />
      </div>
      <span className="mt-1 block text-xs text-neutral-400">{note}</span>
    </div>
  );
}
