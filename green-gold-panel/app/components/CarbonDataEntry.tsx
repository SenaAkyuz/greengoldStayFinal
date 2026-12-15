'use client';
import { useCallback, useEffect, useMemo, useState, useTransition } from 'react';
import type {
  Airport,
  CarbonEntry,
  CarbonEntryInput,
  EmissionResource,
  ProviderUnit,
} from '@/lib/api';
import { liveSource, type CarbonEntrySource } from './carbon-entry-source';
import { useLocale } from '@/lib/i18n/client';
import { intlLocale, tx } from '@/lib/i18n/locale';

/**
 * 3pmetrics veri girişi — otel emisyon verisini (fatura/sayaç miktarları) bu
 * panelden girer, kayıt 3pmetrics'e yazılır ve 3pmetrics emisyonu hesaplar.
 *
 * Otelden İSTENEN bilgiler sabit değildir: seçilen birimin emisyon
 * kaynakları 3pmetrics'ten okunur ve form her kaynağın tanımından çizilir
 * (miktar + birim/yakıt türü seçeneği + varsa kullanıcı seçeneği; uçuş
 * kaynaklarında miktar yerine rota).
 *
 * GERİ ALINAMAZLIK: 3pmetrics API'si kayıt silmez. Gönderimden önce otel
 * özeti görür ve açıkça onaylar; yanlış kayıt 3pmetrics arayüzünden silinir.
 *
 * Bu bileşen ayarlar <form>'unun İÇİNDE çizilir: kendi <form>'u yoktur,
 * alanlarının `name`'i yoktur (ayarlar kaydına karışmaz) ve Enter tuşu
 * ayarlar formunu göndermez.
 */

const inputClass =
  'mt-1.5 w-full rounded-lg border border-[var(--ds-color-border)] bg-white px-3 py-2.5 text-sm text-[var(--ds-color-heading)] focus:outline-none focus:ring-2 focus:ring-emerald-200';
const buttonClass =
  'rounded-lg bg-[var(--ds-palette-pine-700)] px-5 py-2.5 text-sm font-semibold text-white disabled:opacity-50';
const secondaryButtonClass =
  'rounded-lg border border-[var(--ds-color-border)] bg-white px-4 py-2 text-sm font-medium text-[var(--ds-color-heading)] disabled:opacity-50';

const FLIGHT_MODE = 'flight-route-v1';
const MAX_DOCUMENT_BYTES = 4 * 1024 * 1024;
const DOCUMENT_ACCEPT = '.pdf,.jpg,.jpeg,.png,.doc,.docx,.xls,.xlsx';

const STATUS_TEXT: Record<CarbonEntry['status'], string> = {
  sending: 'Gönderiliyor',
  sent: "3pmetrics'e gönderildi",
  failed: '3pmetrics kabul etmedi',
  outcome_unknown: 'Sonucu belirsiz',
  deleted_in_provider: "3pmetrics'ten silindi",
};

const STATUS_TEXT_EN: Record<CarbonEntry['status'], string> = {
  sending: 'Sending',
  sent: 'Sent to 3pmetrics',
  failed: 'Rejected by 3pmetrics',
  outcome_unknown: 'Outcome unknown',
  deleted_in_provider: 'Deleted in 3pmetrics',
};

const STATUS_CLASS: Record<CarbonEntry['status'], string> = {
  sending: 'bg-neutral-100 text-neutral-700',
  sent: 'bg-emerald-50 text-emerald-800',
  failed: 'bg-red-50 text-red-700',
  outcome_unknown: 'bg-amber-50 text-amber-800',
  deleted_in_provider: 'bg-neutral-100 text-neutral-500 line-through',
};

const today = () => new Date().toISOString().slice(0, 10);

const stopEnter = (e: React.KeyboardEvent) => {
  if (e.key === 'Enter') e.preventDefault();
};

interface Draft {
  date: string;
  value: string;
  systemOption: string;
  userOption: string;
  flightName: string;
  departure: string;
  arrival: string;
}

const emptyDraft = (): Draft => ({
  date: today(),
  value: '',
  systemOption: '',
  userOption: '',
  flightName: '',
  departure: '',
  arrival: '',
});

/** "1.250,50" / "1250,5" / "1250.50" -> "1250.50" */
function normalizeAmount(raw: string): string | null {
  const trimmed = raw.trim().replace(/\s/g, '');
  if (!trimmed) return null;
  const normalized =
    trimmed.includes(',') && trimmed.includes('.')
      ? trimmed.replace(/\./g, '').replace(',', '.')
      : trimmed.replace(',', '.');
  return /^\d{1,12}(\.\d{1,6})?$/.test(normalized) && Number(normalized) > 0
    ? normalized
    : null;
}

function AirportPicker({
  label,
  value,
  onChange,
  disabled,
  source,
}: {
  label: string;
  value: string;
  onChange: (iata: string) => void;
  disabled: boolean;
  source: CarbonEntrySource;
}) {
  const locale = useLocale();
  const t = (tr: string, en: string) => tx(locale, tr, en);
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<Airport[]>([]);
  const [error, setError] = useState('');
  const [pending, startTransition] = useTransition();

  const search = () =>
    startTransition(async () => {
      setError('');
      if (query.trim().length < 2) {
        setError(t('En az 2 karakter girin.', 'Enter at least 2 characters.'));
        return;
      }
      const res = await source.findAirports(query.trim());
      if (res.error || !res.data) {
        setError(res.error ?? t('Havalimanı aranamadı.', 'The airport search failed.'));
        return;
      }
      setResults(res.data);
      if (res.data.length === 0) setError(t('Sonuç bulunamadı.', 'No results found.'));
    });

  return (
    <div className="text-sm font-medium text-neutral-700">
      {label}
      {value ? (
        <div className="mt-1.5 flex items-center gap-3">
          <span className="rounded-lg bg-emerald-50 px-3 py-2 font-semibold text-emerald-900">
            {value}
          </span>
          <button
            type="button"
            className="text-xs text-neutral-500 underline"
            onClick={() => onChange('')}
            disabled={disabled}
          >
            {t('Değiştir', 'Change')}
          </button>
        </div>
      ) : (
        <>
          <div className="mt-1.5 flex gap-2">
            <input
              className={inputClass + ' mt-0'}
              placeholder={t('Şehir veya kod (ör. ist)', 'City or code (e.g. lhr)')}
              value={query}
              disabled={disabled}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  search();
                }
              }}
              onChange={(e) => setQuery(e.target.value)}
            />
            <button
              type="button"
              className={secondaryButtonClass}
              onClick={search}
              disabled={disabled || pending}
            >
              {pending ? t('Aranıyor…', 'Searching…') : t('Ara', 'Search')}
            </button>
          </div>
          {results.length > 0 && (
            <div className="mt-2 flex flex-wrap gap-2">
              {results.map((airport) => (
                <button
                  key={airport.iata}
                  type="button"
                  className={secondaryButtonClass}
                  onClick={() => {
                    onChange(airport.iata);
                    setResults([]);
                    setQuery('');
                  }}
                >
                  {airport.iata}
                  {airport.city ? ` · ${airport.city}` : ''}
                </button>
              ))}
            </div>
          )}
          {error && <p className="mt-1 text-xs text-amber-700">{error}</p>}
        </>
      )}
    </div>
  );
}

function EntryRow({
  entry,
  locked,
  onChanged,
  source,
}: {
  entry: CarbonEntry;
  locked: boolean;
  onChanged: (entry: CarbonEntry) => void;
  source: CarbonEntrySource;
}) {
  const locale = useLocale();
  const t = (tr: string, en: string) => tx(locale, tr, en);
  const [error, setError] = useState('');
  const [pending, startTransition] = useTransition();

  const upload = (file: File | undefined) => {
    if (!file) return;
    setError('');
    if (file.size > MAX_DOCUMENT_BYTES) {
      setError(t('Belge en fazla 4 MB olabilir.', 'Documents can be up to 4 MB.'));
      return;
    }
    startTransition(async () => {
      const form = new FormData();
      form.append('file', file, file.name);
      const res = await source.attach(entry.id, form);
      if (res.error || !res.data) {
        setError(res.error ?? t('Belge yüklenemedi.', 'The document could not be uploaded.'));
        return;
      }
      onChanged(res.data);
    });
  };

  const markDeleted = () => {
    if (
      !window.confirm(
        t("Bu kaydı 3pmetrics arayüzünden sildiyseniz onaylayın. Bu işlem 3pmetrics'te bir şey silmez; yalnızca listenizi günceller.", 'Confirm only if you have already deleted this record in 3pmetrics. This does not delete anything in 3pmetrics; it only updates your list.'),
      )
    ) {
      return;
    }
    startTransition(async () => {
      const res = await source.markDeleted(entry.id);
      if (res.error || !res.data) {
        setError(res.error ?? t('Kayıt güncellenemedi.', 'The record could not be updated.'));
        return;
      }
      onChanged(res.data);
    });
  };

  const amount = entry.flight
    ? `${entry.flight.departureIata} → ${entry.flight.arrivalIata} (${entry.flight.passengerOrFlightName})`
    : `${entry.value?.toLocaleString(intlLocale(locale)) ?? '—'} ${entry.system_option?.label ?? ''}`;

  return (
    <li className="py-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <p className="text-sm font-medium text-[var(--ds-color-heading)]">
            {entry.resource_title ?? entry.resource_slug}
            {entry.ghg_scope ? (
              <span className="ml-2 text-xs font-normal text-neutral-500">
                {entry.ghg_scope}
              </span>
            ) : null}
          </p>
          <p className="mt-0.5 text-xs text-neutral-500">
            {entry.date} · {entry.unit_name ?? entry.unit_id}
            {entry.user_option?.label ? ` · ${entry.user_option.label}` : ''}
          </p>
          <p className="mt-0.5 text-sm text-neutral-700">{amount}</p>
          {entry.documents.length > 0 && (
            <p className="mt-0.5 text-xs text-neutral-500">
              {t('Belgeler:', 'Documents:')} {entry.documents.map((d) => d.file_name).join(', ')}
            </p>
          )}
        </div>
        <span
          className={`rounded-full px-3 py-1 text-xs font-medium ${STATUS_CLASS[entry.status]}`}
        >
          {source.sample && entry.status === 'sent'
            ? t('Örnek kayıt · gönderilmedi', 'Sample record · not sent')
            : (locale === 'en' ? STATUS_TEXT_EN : STATUS_TEXT)[entry.status]}
          {!source.sample &&
          entry.status === 'sent' &&
          entry.reply_id !== null
            ? ` · no ${entry.reply_id}`
            : ''}
        </span>
      </div>
      {entry.status === 'outcome_unknown' && (
        <p className="mt-1 text-xs text-amber-700">
          {t('3pmetrics’ten yanıt alınamadı; kayıt oluşmuş olabilir. Tekrar girmeden önce 3pmetrics hesabınızdan kontrol edin.', '3pmetrics did not respond, so the record may already have been created. Check your 3pmetrics account before entering it again.')}
        </p>
      )}
      {(entry.status === 'sent' || entry.status === 'outcome_unknown') && (
        <div className="mt-2 flex flex-wrap items-center gap-3">
          {entry.status === 'sent' && (
            <label
              className={`${secondaryButtonClass} cursor-pointer ${locked || pending ? 'pointer-events-none opacity-50' : ''}`}
            >
              {pending ? t('İşleniyor…', 'Processing…') : t('Belge ekle (fatura vb.)', 'Attach a document (e.g. invoice)')}
              <input
                type="file"
                className="sr-only"
                accept={DOCUMENT_ACCEPT}
                disabled={locked || pending}
                onChange={(e) => {
                  upload(e.target.files?.[0]);
                  e.target.value = '';
                }}
              />
            </label>
          )}
          <button
            type="button"
            className="text-xs text-neutral-500 underline disabled:opacity-50"
            onClick={markDeleted}
            disabled={locked || pending}
          >
            {t('3pmetrics’ten sildim', 'I deleted it in 3pmetrics')}
          </button>
        </div>
      )}
      {error && (
        <p role="alert" className="mt-1 text-xs text-red-700">
          {error}
        </p>
      )}
    </li>
  );
}

export function CarbonDataEntry({
  locked,
  environment,
  source = liveSource,
}: {
  locked: boolean;
  environment: 'sandbox' | 'production' | undefined;
  /** Varsayılan gerçek kaynak; örnek akışta hiçbir şey gönderilmez. */
  source?: CarbonEntrySource;
}) {
  const locale = useLocale();
  const t = (tr: string, en: string) => tx(locale, tr, en);
  const [units, setUnits] = useState<ProviderUnit[] | null>(null);
  const [unitId, setUnitId] = useState('');
  const [resources, setResources] = useState<EmissionResource[] | null>(null);
  const [resourceSlug, setResourceSlug] = useState('');
  const [draft, setDraft] = useState<Draft>(emptyDraft);
  const [idempotencyKey, setIdempotencyKey] = useState(() =>
    crypto.randomUUID(),
  );
  const [review, setReview] = useState<CarbonEntryInput | null>(null);
  const [acknowledged, setAcknowledged] = useState(false);
  const [duplicateWarning, setDuplicateWarning] = useState('');
  const [entries, setEntries] = useState<CarbonEntry[]>([]);
  const [entriesReady, setEntriesReady] = useState(true);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [pending, startTransition] = useTransition();

  const resource = useMemo(
    () => resources?.find((r) => r.slug === resourceSlug) ?? null,
    [resources, resourceSlug],
  );
  const isFlight = resource?.inputMode === FLIGHT_MODE;
  const unsupportedMode =
    resource !== null && resource.inputMode !== null && !isFlight;

  const refreshEntries = useCallback(async () => {
    const res = await source.loadEntries();
    if (res.data) {
      setEntries(res.data.items);
      setEntriesReady(res.data.schema_ready);
    }
  }, [source]);

  const selectUnit = useCallback((id: string) => {
    setUnitId(id);
    setResources(null);
    setResourceSlug('');
    if (!id) return;
    startTransition(async () => {
      const res = await source.loadResources(id);
      if (res.error || !res.data) {
        setError(res.error ?? tx(locale, 'Emisyon kaynakları alınamadı.', 'Emission sources could not be loaded.'));
        return;
      }
      setResources(res.data);
    });
  }, [source, locale]);

  useEffect(() => {
    startTransition(async () => {
      const [unitRes] = await Promise.all([
        source.loadUnits(),
        refreshEntries(),
      ]);
      if (unitRes.error || !unitRes.data) {
        setError(unitRes.error ?? tx(locale, '3pmetrics birimleri alınamadı.', '3pmetrics units could not be loaded.'));
        setUnits([]);
        return;
      }
      setUnits(unitRes.data);
      if (unitRes.data.length === 1) {
        selectUnit(unitRes.data[0].externalUnitId);
      }
    });
  }, [refreshEntries, selectUnit, source, locale]);

  const resetForm = () => {
    setDraft(emptyDraft());
    setReview(null);
    setAcknowledged(false);
    setDuplicateWarning('');
    setIdempotencyKey(crypto.randomUUID());
  };

  const prepareReview = () => {
    setError('');
    setMessage('');
    setDuplicateWarning('');
    if (!resource || !unitId) {
      setError(t('Birim ve emisyon kaynağı seçin.', 'Select a unit and an emission source.'));
      return;
    }
    if (!draft.date || draft.date > today()) {
      setError(t('Geçerli bir tarih seçin (ileri tarih olamaz).', 'Select a valid date (future dates are not allowed).'));
      return;
    }
    const input: CarbonEntryInput = {
      idempotency_key: idempotencyKey,
      unit_id: unitId,
      resource_slug: resource.slug,
      date: draft.date,
      confirm_irreversible: true,
    };
    if (isFlight) {
      if (!draft.flightName.trim() || !draft.departure || !draft.arrival) {
        setError(t('Uçuş kodu, kalkış ve varış havalimanını girin.', 'Enter the flight number and the departure and arrival airports.'));
        return;
      }
      if (draft.departure === draft.arrival) {
        setError(t('Kalkış ve varış havalimanı aynı olamaz.', 'The departure and arrival airports cannot be the same.'));
        return;
      }
      input.flight_name = draft.flightName.trim();
      input.departure_iata = draft.departure;
      input.arrival_iata = draft.arrival;
    } else {
      const amount = normalizeAmount(draft.value);
      if (!amount) {
        setError(t('Miktar sıfırdan büyük bir sayı olmalı.', 'The amount must be a number greater than zero.'));
        return;
      }
      input.value = amount;
    }
    if (resource.systemOptions) {
      if (!draft.systemOption) {
        setError(
          locale === 'en' ? `Select a value for ${resource.systemOptions.description || 'Option'}.` : `${resource.systemOptions.description || t('Seçenek', 'Option')} seçilmeli.`,
        );
        return;
      }
      input.system_option_value = draft.systemOption;
    }
    if (resource.userOptions && draft.userOption) {
      input.user_option_value = draft.userOption;
    }
    setAcknowledged(false);
    setReview(input);
  };

  const send = (allowDuplicate: boolean) =>
    startTransition(async () => {
      if (!review) return;
      setError('');
      setMessage('');
      const res = await source.submit({
        ...review,
        ...(allowDuplicate ? { allow_duplicate: true } : {}),
      });
      if (res.error || !res.data) {
        if (res.code === 'carbon_entry_possible_duplicate') {
          setDuplicateWarning(res.error ?? '');
          return;
        }
        setError(res.error ?? t('Kayıt gönderilemedi.', 'The record could not be sent.'));
        await refreshEntries();
        return;
      }
      setMessage(
        res.data.replayed
          ? t('Bu kayıt zaten gönderilmişti; ikinci kez gönderilmedi.', 'This record had already been sent, so it was not sent again.')
          : source.sample
            ? t('Örnek kayıt listeye eklendi (3pmetrics’e gönderilmedi). Gerçek kullanımda kayıt 3pmetrics’e gider ve bir kayıt numarası alır.', 'The sample record was added to the list (it was not sent to 3pmetrics). In real use, the record goes to 3pmetrics and receives a record number.')
            : locale === 'en' ? `Record sent to 3pmetrics (no. ${res.data.entry.reply_id}). You can attach a document below if you like.` : `Kayıt 3pmetrics'e gönderildi (no ${res.data.entry.reply_id}). İsterseniz aşağıdan belge ekleyebilirsiniz.`,
      );
      resetForm();
      await refreshEntries();
    });

  const optionName = (
    group: EmissionResource['systemOptions'],
    value: string | undefined,
  ) => group?.options.find((o) => o.value === value)?.name ?? '';

  const unitName =
    units?.find((u) => u.externalUnitId === unitId)?.name ?? unitId;
  const formLocked = locked || pending || review !== null;

  return (
    <div className="space-y-6">
      {source.sample && (
        <p className="rounded-lg border border-sky-200 bg-sky-50 px-3 py-2 text-xs text-sky-900">
          {t('Örnek akış: tesis ve emisyon kaynakları örnek veridir. Bu ekrandan hiçbir kayıt 3pmetrics’e gönderilmez.', 'Sample flow: the property and emission sources are sample data. Nothing on this screen is sent to 3pmetrics.')}
        </p>
      )}
      {!source.sample && environment === 'sandbox' && (
        <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800">
          {t('Test ortamı: kayıtlar 3pmetrics test hesabına gider.', 'Test environment: records go to the 3pmetrics test account.')}
        </p>
      )}

      {units !== null && units.length === 0 && !error && (
        <div className="rounded-xl border border-[var(--ds-color-border)] bg-[var(--ds-color-bg-soft)] p-4 text-sm text-neutral-600">
          <p className="font-semibold text-[var(--ds-color-heading)]">
            {t('3pmetrics hesabınızda henüz tesis tanımlı değil', 'No property has been set up in your 3pmetrics account yet')}
          </p>
          <p className="mt-2">
            {t('Veri girebilmek için tesisinizin 3pmetrics hesabınızda bir birim olarak tanımlanması gerekir. Birimler 3pmetrics arayüzünden oluşturulur; tanımlandıktan sonra bu ekranı yenileyin.', 'To enter data, your property needs to be set up as a unit in your 3pmetrics account. Units are created in 3pmetrics; refresh this page once yours is set up.')}
          </p>
        </div>
      )}

      {units !== null && units.length > 0 && (
        <fieldset disabled={formLocked} className="grid gap-4 sm:grid-cols-2">
          <label className="block text-sm font-medium text-neutral-700">
            Tesis (3pmetrics birimi)
            <select
              className={inputClass}
              value={unitId}
              onChange={(e) => selectUnit(e.target.value)}
            >
              <option value="">{t('Seçin', 'Select')}</option>
              {units.map((unit) => (
                <option key={unit.externalUnitId} value={unit.externalUnitId}>
                  {unit.name}
                  {unit.type ? ` (${unit.type})` : ''}
                </option>
              ))}
            </select>
          </label>

          <label className="block text-sm font-medium text-neutral-700">
            {t('Emisyon kaynağı', 'Emission source')}
            <select
              className={inputClass}
              value={resourceSlug}
              disabled={!resources}
              onChange={(e) => {
                setResourceSlug(e.target.value);
                setDraft((d) => ({
                  ...emptyDraft(),
                  date: d.date,
                }));
              }}
            >
              <option value="">
                {unitId && !resources ? t('Yükleniyor…', 'Loading…') : t('Seçin', 'Select')}
              </option>
              {(resources ?? []).map((r) => (
                <option key={r.slug} value={r.slug}>
                  {r.title}
                  {r.ghgScope?.name ? ` — ${r.ghgScope.name}` : ''}
                </option>
              ))}
            </select>
            {resources?.length === 0 && (
              <span className="mt-1 block text-xs font-normal text-amber-700">
                {t('Bu birim için 3pmetrics’te tanımlı emisyon kaynağı yok.', 'No emission sources are set up in 3pmetrics for this unit.')}
              </span>
            )}
          </label>

          {resource && (
            <div className="rounded-lg bg-[var(--ds-color-bg-soft)] p-3 text-sm text-neutral-600 sm:col-span-2">
              <p className="font-medium text-[var(--ds-color-heading)]">
                {resource.header ?? resource.title}
              </p>
              {resource.description && (
                <p className="mt-1">{resource.description}</p>
              )}
              {resource.ghgScope?.name && (
                <p className="mt-1 text-xs text-neutral-500">
                  {t('GHG kapsamı:', 'GHG scope:')} {resource.ghgScope.name}
                </p>
              )}
            </div>
          )}

          {unsupportedMode && (
            <p className="text-sm text-amber-700 sm:col-span-2">
              {t('Bu kaynağın veri biçimi panelde henüz desteklenmiyor; bu kaynak için veriyi 3pmetrics üzerinden girin.', 'The dashboard does not support this source’s data format yet. Enter data for this source directly in 3pmetrics.')}
            </p>
          )}

          {resource && !unsupportedMode && (
            <>
              <label className="block text-sm font-medium text-neutral-700">
                {isFlight ? t('Uçuş tarihi', 'Flight date') : t('Tarih (fatura/dönem tarihi)', 'Date (invoice or period date)')}
                <input
                  className={inputClass}
                  type="date"
                  max={today()}
                  value={draft.date}
                  onKeyDown={stopEnter}
                  onChange={(e) =>
                    setDraft((d) => ({ ...d, date: e.target.value }))
                  }
                />
              </label>

              {isFlight ? (
                <>
                  <label className="block text-sm font-medium text-neutral-700">
                    {t('Uçuş kodu', 'Flight number')}
                    <input
                      className={inputClass}
                      placeholder={t('ör. TK 1983', 'e.g. TK 1983')}
                      maxLength={120}
                      value={draft.flightName}
                      onKeyDown={stopEnter}
                      onChange={(e) =>
                        setDraft((d) => ({ ...d, flightName: e.target.value }))
                      }
                    />
                    <span className="mt-1 block text-xs font-normal text-neutral-500">
                      {t('3pmetrics yolcu adı da kabul eder; kişisel veri paylaşmamak için uçuş kodunu girmeniz önerilir.', '3pmetrics also accepts a passenger name, but we recommend entering the flight number so no personal data is shared.')}
                    </span>
                  </label>
                  <AirportPicker
                    label={t('Kalkış havalimanı', 'Departure airport')}
                    value={draft.departure}
                    disabled={formLocked}
                    source={source}
                    onChange={(iata) =>
                      setDraft((d) => ({ ...d, departure: iata }))
                    }
                  />
                  <AirportPicker
                    label={t('Varış havalimanı', 'Arrival airport')}
                    value={draft.arrival}
                    disabled={formLocked}
                    source={source}
                    onChange={(iata) =>
                      setDraft((d) => ({ ...d, arrival: iata }))
                    }
                  />
                </>
              ) : (
                <label className="block text-sm font-medium text-neutral-700">
                  Miktar
                  <input
                    className={inputClass}
                    inputMode="decimal"
                    placeholder={t('ör. 15000', 'e.g. 15000')}
                    value={draft.value}
                    onKeyDown={stopEnter}
                    onChange={(e) =>
                      setDraft((d) => ({ ...d, value: e.target.value }))
                    }
                  />
                </label>
              )}

              {resource.systemOptions && (
                <label className="block text-sm font-medium text-neutral-700">
                  {resource.systemOptions.description || t('Seçenek', 'Option')}
                  <select
                    className={inputClass}
                    value={draft.systemOption}
                    onChange={(e) =>
                      setDraft((d) => ({ ...d, systemOption: e.target.value }))
                    }
                  >
                    <option value="">{t('Seçin', 'Select')}</option>
                    {resource.systemOptions.options.map((o) => (
                      <option key={o.value} value={o.value}>
                        {o.name}
                      </option>
                    ))}
                  </select>
                </label>
              )}

              {resource.userOptions && (
                <label className="block text-sm font-medium text-neutral-700">
                  {resource.userOptions.description || t('Ek seçenek', 'Additional option')}{' '}
                  <span className="font-normal text-neutral-500">
                    {t('(isteğe bağlı)', '(optional)')}
                  </span>
                  <select
                    className={inputClass}
                    value={draft.userOption}
                    onChange={(e) =>
                      setDraft((d) => ({ ...d, userOption: e.target.value }))
                    }
                  >
                    <option value="">{t('Seçilmedi', 'None')}</option>
                    {resource.userOptions.options.map((o) => (
                      <option key={o.value} value={o.value}>
                        {o.name}
                      </option>
                    ))}
                  </select>
                </label>
              )}
            </>
          )}
        </fieldset>
      )}

      {resource && !unsupportedMode && !review && (
        <button
          type="button"
          className={buttonClass}
          onClick={prepareReview}
          disabled={locked || pending}
        >
          Kontrol et
        </button>
      )}

      {review && resource && (
        <div className="rounded-xl border border-amber-200 bg-amber-50/60 p-4 text-sm">
          <p className="font-semibold text-[var(--ds-color-heading)]">
            {t('3pmetrics’e gönderilecek kayıt', 'Record to send to 3pmetrics')}
          </p>
          <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-neutral-700">
            <dt className="text-neutral-500">{t('Tesis', 'Property')}</dt>
            <dd>{unitName}</dd>
            <dt className="text-neutral-500">{t('Kaynak', 'Source')}</dt>
            <dd>{resource.title}</dd>
            <dt className="text-neutral-500">{t('Tarih', 'Date')}</dt>
            <dd>{review.date}</dd>
            {review.value !== undefined && (
              <>
                <dt className="text-neutral-500">{t('Miktar', 'Amount')}</dt>
                <dd>
                  {Number(review.value).toLocaleString('tr-TR')}{' '}
                  {optionName(
                    resource.systemOptions,
                    review.system_option_value,
                  )}
                </dd>
              </>
            )}
            {review.value === undefined && review.system_option_value && (
              <>
                <dt className="text-neutral-500">
                  {resource.systemOptions?.description || t('Seçenek', 'Option')}
                </dt>
                <dd>
                  {optionName(
                    resource.systemOptions,
                    review.system_option_value,
                  )}
                </dd>
              </>
            )}
            {review.user_option_value && (
              <>
                <dt className="text-neutral-500">
                  {resource.userOptions?.description || t('Ek seçenek', 'Additional option')}
                </dt>
                <dd>
                  {optionName(resource.userOptions, review.user_option_value)}
                </dd>
              </>
            )}
            {review.departure_iata && (
              <>
                <dt className="text-neutral-500">{t('Uçuş', 'Flight')}</dt>
                <dd>
                  {review.flight_name} · {review.departure_iata} →{' '}
                  {review.arrival_iata}
                </dd>
              </>
            )}
          </dl>
          <label className="mt-4 flex items-start gap-2 text-neutral-700">
            <input
              type="checkbox"
              className="mt-0.5"
              checked={acknowledged}
              disabled={pending}
              onChange={(e) => setAcknowledged(e.target.checked)}
            />
            <span>
              {t('Bu kaydın 3pmetrics’e gönderildikten sonra buradan silinemeyeceğini, yanlışsa yalnızca 3pmetrics arayüzünden silinebileceğini anlıyorum.', 'I understand that once this record is sent to 3pmetrics it cannot be deleted here, and that a wrong record can only be deleted in 3pmetrics.')}
            </span>
          </label>
          {duplicateWarning && (
            <p className="mt-3 text-amber-800">{duplicateWarning}</p>
          )}
          <div className="mt-4 flex flex-wrap gap-3">
            <button
              type="button"
              className={buttonClass}
              disabled={!acknowledged || pending || locked}
              onClick={() => send(duplicateWarning !== '')}
            >
              {pending
                ? t('Gönderiliyor…', 'Sending…')
                : duplicateWarning
                  ? t('Yine de gönder', 'Send anyway')
                  : source.sample
                    ? t('Örnek olarak gönder', 'Send as a sample')
                    : t("3pmetrics'e gönder", 'Send to 3pmetrics')}
            </button>
            <button
              type="button"
              className={secondaryButtonClass}
              disabled={pending}
              onClick={() => {
                setReview(null);
                setDuplicateWarning('');
              }}
            >
              {t('Düzenle', 'Edit')}
            </button>
          </div>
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

      <div className="border-t border-neutral-100 pt-4">
        <h4 className="text-sm font-semibold text-[var(--ds-color-heading)]">
          {t('Gönderilen kayıtlar', 'Sent records')}
        </h4>
        <p className="mt-1 text-xs text-neutral-500">
          {t('Yanlış girilen bir kaydı 3pmetrics arayüzünden silebilirsiniz; sildikten sonra burada "3pmetrics’ten sildim" ile işaretleyin.', 'You can delete an incorrect record in 3pmetrics. Once you have, mark it here with “I deleted it in 3pmetrics”.')}
        </p>
        {!entriesReady ? (
          <p className="mt-3 text-sm text-neutral-500">
            {t('Kayıt listesi kurulum bekliyor.', 'The record list is not set up yet.')}
          </p>
        ) : entries.length === 0 ? (
          <p className="mt-3 text-sm text-neutral-500">{t('Henüz kayıt yok.', 'No records yet.')}</p>
        ) : (
          <ul className="mt-2 divide-y divide-neutral-100">
            {entries.map((entry) => (
              <EntryRow
                key={entry.id}
                entry={entry}
                locked={locked}
                source={source}
                onChanged={(updated) =>
                  setEntries((list) =>
                    list.map((e) => (e.id === updated.id ? updated : e)),
                  )
                }
              />
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
