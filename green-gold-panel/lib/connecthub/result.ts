/**
 * Hesap sonucu → kullanıcının anlayacağı görünüm modeli (saf fonksiyon).
 *
 * Ekran yalnız bunu çizer. Kurallar:
 *  - Sonuç durumları backend'den gelir (awaiting_approval / no_data /
 *    blocked / preview_only / calculated); burada yeniden karar verilmez.
 *  - Faktör yoksa tahmin yok: blocked'da tutar GÖSTERİLMEZ.
 *  - preview_only ve INTERNAL_USE yayın kapısı `publishGate`'ten gelir;
 *    backend aktivasyon ucu da aynı kuralla 409 verir (publication-policy.ts).
 *  - "Tahmini" dili korunur; dengeleme/sertifika iddiası yok.
 */
import type { UiTone } from '../carbon-ui/status';
import {
  calculationUiStatus,
  providerFactorReasonText,
  publishGate,
  publishGateText,
  uomLabel,
  type PublishGate,
} from './logic';
import type {
  BlockingCode,
  CalculatePeriodResult,
  CalculationLine,
  CalculationPricing,
  LineCountryStatus,
  StoredMeasurement,
  StoredMeasurementChange,
} from './types';
import { intlLocale, tx, type Locale } from '../i18n/locale';
import { coverageLabel, serverText } from './server-text';

const BLOCKING_TEXT: Record<BlockingCode, string> = {
  ITEM_NOT_IN_PACKAGE: 'Bu kalem ölçüm ortağının faktör paketinde yok.',
  UOM_UNKNOWN: 'Kaydın ölçü birimi faktör paketinde tanımlı değil.',
  NO_MAPPING: 'Bu kalem için tesisinize uygun faktör eşlemesi yok.',
  OPTION_REQUIRED: 'Bu kalem için yakıt/tür seçimi gerekiyor; seçimsiz kayıt hesaplanamaz.',
  FACTOR_NOT_AVAILABLE: 'Bu kalem için emisyon faktörü mevcut değil.',
  FACTOR_MISSING: 'Eşlenen faktör pakette bulunamadı.',
  UOM_CONVERSION_UNSUPPORTED: 'Kaydın birimi faktörün birimine dönüştürülemiyor.',
  NO_FACTOR_VALUE: 'Faktörün değeri tanımlı değil.',
  PERIOD_OUTSIDE_INVENTORY: 'Kaydın dönemi faktör envanterinin yılı dışında.',
  INVALID_QUANTITY: 'Kaydın miktarı geçersiz.',
};

/**
 * Backend'in bilinen bekleme nedenleri panel diliyle; tanınmayan metin aynen.
 */
export function pendingReason(reason: string, locale: Locale = 'tr'): string {
  if (/sonucu belli değil|sonucu belirsiz/i.test(reason)) {
    return tx(locale, 'Gönderim sonucu belirsiz; dönem sayfasında güvenle yeniden gönderin.', 'The submission outcome is unknown; you can safely re-send it on the period page.');
  }
  if (/onay bekliyor/i.test(reason)) return tx(locale, 'Ölçüm ortağımızda onay bekliyor.', 'Awaiting approval by our measurement partner.');
  return serverText(reason, locale);
}

const BLOCKING_TEXT_EN: Record<BlockingCode, string> = {
  ITEM_NOT_IN_PACKAGE: 'This item is not in the measurement partner’s factor package.',
  UOM_UNKNOWN: 'The record’s unit is not defined in the factor package.',
  NO_MAPPING: 'There is no factor mapping for this item that fits your property.',
  OPTION_REQUIRED: 'This item needs a fuel/type choice; records without that choice cannot be calculated.',
  FACTOR_NOT_AVAILABLE: 'No emission factor is available for this item.',
  FACTOR_MISSING: 'The mapped factor was not found in the package.',
  UOM_CONVERSION_UNSUPPORTED: 'The record’s unit cannot be converted to the factor’s unit.',
  NO_FACTOR_VALUE: 'The factor has no value defined.',
  PERIOD_OUTSIDE_INVENTORY: 'The record’s period is outside the factor inventory year.',
  INVALID_QUANTITY: 'The record’s amount is invalid.',
};

export function blockingText(code: string, providerReason?: string | null, locale: Locale = 'tr'): string {
  if (code === 'FACTOR_NOT_AVAILABLE' && providerReason) return providerFactorReasonText(providerReason, locale);
  return (locale === 'en' ? BLOCKING_TEXT_EN : BLOCKING_TEXT)[code as BlockingCode] ?? tx(locale, 'Bu kalem için faktör uygulanamadı.', 'A factor could not be applied to this item.');
}

const COUNTRY_VIEW_EN: Record<LineCountryStatus, string> = {
  country_match: 'Country matches',
  country_independent: 'Country-independent',
  provider_matched: 'Matched by partner',
  country_mismatch: 'Another country’s factor',
  country_unverified: 'Country not verified',
};

const COUNTRY_VIEW: Record<LineCountryStatus, { label: string; tone: UiTone }> = {
  country_match: { label: 'Ülke uygun', tone: 'success' },
  country_independent: { label: 'Ülkeden bağımsız', tone: 'neutral' },
  provider_matched: { label: 'Ortak eşledi', tone: 'info' },
  country_mismatch: { label: 'Başka ülkenin faktörü', tone: 'warning' },
  country_unverified: { label: 'Ülke doğrulanamadı', tone: 'warning' },
};

export function countryView(status: LineCountryStatus, locale: Locale = 'tr') {
  return locale === 'en' ? { ...COUNTRY_VIEW[status], label: COUNTRY_VIEW_EN[status] } : COUNTRY_VIEW[status];
}

export function regionNameTr(code: string | null | undefined, locale: Locale = 'tr'): string | null {
  if (!code) return null;
  try {
    return new Intl.DisplayNames([locale], { type: 'region' }).of(code.toUpperCase()) ?? code;
  } catch {
    return code;
  }
}

export function scopeLabel(scope: number | null, locale: Locale = 'tr'): string {
  const t = (tr: string, en: string) => tx(locale, tr, en);
  if (scope === 1) return t('Kapsam 1 · doğrudan', 'Scope 1 · direct');
  if (scope === 2) return t('Kapsam 2 · satın alınan enerji', 'Scope 2 · purchased energy');
  if (scope === 3) return t('Kapsam 3 · diğer dolaylı', 'Scope 3 · other indirect');
  return t('Kapsam belirtilmemiş', 'No scope specified');
}

const nf = (min: number, max: number, locale: Locale = 'tr') =>
  new Intl.NumberFormat(intlLocale(locale), { minimumFractionDigits: min, maximumFractionDigits: max });

/** kg → okunur ("469,7 kg CO₂e" / "35,35 t CO₂e"). */
export function emission(kg: number, locale: Locale = 'tr'): string {
  return Math.abs(kg) >= 1000 ? `${nf(2, 2, locale).format(kg / 1000)} t CO₂e` : `${nf(1, 1, locale).format(kg)} kg CO₂e`;
}

export function money(amount: number, currency: string, locale: Locale = 'tr'): string {
  try {
    return new Intl.NumberFormat(intlLocale(locale), { style: 'currency', currency, minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(amount);
  } catch {
    return `${nf(2, 2, locale).format(amount)} ${currency}`;
  }
}

const percent = (ratio: number, locale: Locale = 'tr') =>
  locale === 'en' ? `${nf(0, 1, locale).format(ratio * 100)}%` : `%${nf(0, 1).format(ratio * 100)}`;

export interface ResultLine {
  record_id: string;
  name: string;
  scope: string;
  amount: string;
  kg: number;
  kgText: string;
  excluded: boolean;
  factor: string | null;
  /** Kaynak, sürüm ve veri yılı (ör. "DEFRA 2025 · veri yılı 2025"). */
  factorSource: string | null;
  /**
   * Kaynağın lisans ve atıf metni (paketteki `source.license` / `attribution`,
   * aynen). Faktörün DEĞERİ değildir; yalnız otel panelinde gösterilir,
   * misafire gitmez.
   */
  factorCredit: string | null;
  /** Kaynak bağlantısı — yalnız https ise (sağlayıcı verisi güvenilmez girdi). */
  factorUrl: string | null;
  country: { label: string; tone: UiTone; message: string; factorCountry: string | null } | null;
  notes: string[];
}

export interface ResultModel {
  status: ReturnType<typeof calculationUiStatus>;
  title: string;
  message: string;
  tone: UiTone;
  pending?: { name: string; amount: string; reason: string }[];
  blocking?: { name: string; text: string }[];
  /** Tutar ve emisyon yalnız preview_only / calculated'da dolu. */
  totals?: {
    totalText: string;
    scopes: { key: string; label: string; kgText: string; share: string }[];
    coverage: string;
    biogenic: string | null;
  };
  lines?: ResultLine[];
  allocation?: {
    roomShare: string;
    guestroomsText: string;
    perNightKg: string;
    amount: string;
    pricePerTonne: string;
    occupancy: string;
    sentence: string;
  };
  countryMessages: string[];
  warnings: string[];
  ignored: string[];
  inventory?: string;
  measurementId?: string;
  duplicate?: boolean;
  gate: PublishGate;
  gateText: string | null;
}

function lineModel(line: CalculationLine, country: ResultLine['country'], locale: Locale = 'tr'): ResultLine {
  const t = (tr: string, en: string) => tx(locale, tr, en);
  const src = line.factor_source;
  const sourceParts = [src ? [src.name, src.version].filter(Boolean).join(' ') : null, line.data_year ? `${t('veri yılı', 'data year')} ${line.data_year}` : null]
    .filter(Boolean)
    .join(' · ');
  const notes: string[] = [];
  if (line.excluded) notes.push(t('Envanter dışı; toplama girmez.', 'Outside the inventory; not included in the total.'));
  if (line.warnings.includes('FACTOR_YEAR_FALLBACK')) {
    notes.push(
      line.data_year
        ? locale === 'en'
          ? `No factor for the record year yet; the latest year (${line.data_year}) was used.`
          : `Kayıt yılının faktörü henüz yok; en güncel yıl (${line.data_year}) kullanıldı.`
        : t('Kayıt yılının faktörü henüz yok; önceki yılın faktörü kullanıldı.', 'No factor for the record year yet; the previous year’s factor was used.'),
    );
  }
  if (line.company_declared) notes.push(t('Şirket tarafından beyan edilen faktör.', 'Company-declared factor.'));
  if (line.biogenic_co2_kg) {
    notes.push(
      locale === 'en'
        ? `Biogenic CO₂ ${emission(line.biogenic_co2_kg, locale)} (outside scopes, not included in the total).`
        : `Biyojenik CO₂ ${emission(line.biogenic_co2_kg)} (kapsam dışı, toplama girmez).`,
    );
  }
  return {
    record_id: line.record_id,
    name: line.item_name,
    scope: scopeLabel(line.scope, locale),
    amount: `${nf(0, 6, locale).format(line.quantity)} ${uomLabel(line.uom, locale)}`,
    kg: line.kg_co2e,
    kgText: emission(line.kg_co2e, locale),
    excluded: line.excluded,
    factor: line.factor_name,
    factorSource: sourceParts || null,
    factorCredit:
      [src?.license ? `${t('Lisans', 'Licence')}: ${src.license}` : null, src?.attribution ? `${t('Atıf', 'Attribution')}: ${src.attribution}` : null]
        .filter(Boolean)
        .join(' · ') || null,
    factorUrl: src?.url && /^https:\/\//i.test(src.url) ? src.url : null,
    country,
    notes,
  };
}

function allocationModel(pricing: CalculationPricing, period: string, occupied: number | null, locale: Locale = 'tr') {
  const perNight = nf(2, 2, locale).format(pricing.coefficient_kg);
  const amount = money(pricing.amount_per_night, pricing.currency, locale);
  const en = locale === 'en';
  return {
    roomShare: percent(pricing.room_share, locale),
    guestroomsText: emission(pricing.guestrooms_kg, locale),
    perNightKg: `${perNight} kg CO₂e`,
    amount,
    pricePerTonne: `${money(pricing.price_per_tonne, pricing.currency, locale)} / t`,
    occupancy: en ? `${nf(0, 1, locale).format(pricing.occupancy_percent)}%` : `%${nf(0, 1).format(pricing.occupancy_percent)}`,
    sentence: en
      ? `The property’s ${period} emissions are ${emission(pricing.total_kg, locale)}. ` +
        `By area share, ${percent(pricing.room_share, locale)} of this (${emission(pricing.guestrooms_kg, locale)}) is allocated to guest stays` +
        (occupied ? ` and divided across ${nf(0, 0, locale).format(occupied)} occupied room-nights` : '') +
        `: ${perNight} kg CO₂e per room-night. ` +
        `At ${money(pricing.price_per_tonne, pricing.currency, locale)} per tonne, the contribution per night is ${amount}.`
      :
      `Tesisin ${period} emisyonu ${emission(pricing.total_kg)}. ` +
      `Alan payına göre bunun ${percent(pricing.room_share)}'i (${emission(pricing.guestrooms_kg)}) konaklamaya düşer` +
      (occupied ? ` ve ${nf(0, 0).format(occupied)} dolu oda-geceye bölünür` : '') +
      `: oda-gece başına ${perNight} kg CO₂e. ` +
      `Ton başına ${money(pricing.price_per_tonne, pricing.currency)} fiyatla gece başı katkı ${amount}.`,
  };
}

/**
 * @param periodLabel  ör. "Ekim 2026"
 * @param occupied     dönemin dolu oda-gecesi (cümle için; yoksa null)
 */
export function explainResult(result: CalculatePeriodResult, periodLabel: string, occupied: number | null, locale: Locale = 'tr'): ResultModel {
  const t = (tr: string, en: string) => tx(locale, tr, en);
  const gate = publishGate(result);
  const base = {
    status: calculationUiStatus(result),
    countryMessages: [] as string[],
    warnings: [] as string[],
    ignored: [] as string[],
    gate,
    gateText: publishGateText(gate, locale),
  };
  switch (result.status) {
    case 'awaiting_approval':
      return {
        ...base,
        tone: 'pending',
        title: t('Onay bekleyen kayıtlar var', 'Some records are awaiting approval'),
        message: t(
          'Eksik toplamla yanlış katkı tutarı üretmemek için hesap yapılmadı. Kayıtlar ölçüm ortağımızda onaylanınca yeniden hesaplayın.',
          'No calculation was run, to avoid producing a wrong contribution from an incomplete total. Recalculate once our measurement partner approves the records.',
        ),
        pending: result.pending.map((p) => ({
          name: p.item_name ?? t('Kalem', 'Item'),
          amount: `${nf(0, 6, locale).format(p.quantity)} ${uomLabel(p.uom, locale)}`,
          reason: pendingReason(p.reason, locale),
        })),
      };
    case 'no_data':
      return {
        ...base,
        tone: 'neutral',
        title: t('Hesaplanacak onaylı kayıt yok', 'No approved records to calculate'),
        message: locale === 'en'
          ? `No approved records were found at our measurement partner for ${periodLabel}. Submit consumption and calculate once it is approved.`
          : `${periodLabel} için ölçüm ortağımızda onaylanmış kayıt bulunamadı. Tüketimi gönderip onaylandıktan sonra hesaplayın.`,
      };
    case 'blocked': {
      const calc = result.calculation;
      return {
        ...base,
        tone: 'danger',
        title: t('Hesap tamamlanamadı', 'The calculation could not be completed'),
        message: calc?.blocking.length
          ? t('Bazı kalemler için ölçüm ortağının emisyon faktörü uygulanamadı. Varsayılan bir değer kullanılmaz; bu ay için katkı tutarı üretilmedi.', 'The measurement partner’s emission factor could not be applied to some items. No default value is used; no contribution was produced for this month.')
          : `${serverText(result.reason, locale)} ${t('Varsayılan bir değer kullanılmaz; bu ay için katkı tutarı üretilmedi.', 'No default value is used; no contribution was produced for this month.')}`,
        blocking: (calc?.blocking ?? []).map((b) => ({ name: b.item_name, text: blockingText(b.code, b.provider_reason, locale) })),
        inventory: calc ? `${calc.inventory.name} (${calc.inventory.year})` : undefined,
      };
    }
    case 'preview_only':
    case 'calculated': {
      const calc = result.calculation;
      const byRecord = new Map(result.country_check.lines.map((l) => [l.record_id, l]));
      const total = calc.total_kg;
      const share = (kg: number) => (total > 0 ? percent(kg / total, locale) : '—');
      const scopes = [
        { key: 's1', label: scopeLabel(1, locale), kg: calc.scope_totals_kg.scope_1 },
        { key: 's2', label: scopeLabel(2, locale), kg: calc.scope_totals_kg.scope_2 },
        { key: 's3', label: scopeLabel(3, locale), kg: calc.scope_totals_kg.scope_3 },
        { key: 'sx', label: scopeLabel(null, locale), kg: calc.scope_totals_kg.unscoped },
      ].filter((s) => s.kg > 0);
      const preview = result.status === 'preview_only';
      return {
        ...base,
        tone: preview ? 'info' : 'success',
        title: preview ? t('Hesaplandı — yalnız önizleme', 'Calculated — preview only') : t('Hesaplandı', 'Calculated'),
        message: preview
          ? t('Bir faktörün tesisinizin ülkesine uygunluğu doğrulanamadı. Sonucu inceleyebilirsiniz; ölçüm kaydedilmedi ve misafir ekranına alınamaz.', 'A factor could not be confirmed for your property’s country. You can review the result; the measurement was not saved and cannot be published to the guest screen.')
          : result.duplicate
            ? t('Aynı verilerle daha önce hesaplanmış; yeni ölçüm kaydı oluşturulmadı.', 'This was already calculated with the same data; no new measurement record was created.')
            : t('Ölçüm kaydedildi. Misafir ekranındaki katkı, ancak siz yayına aldığınızda değişir.', 'The measurement was saved. The contribution on the guest screen changes only when you publish it.'),
        totals: {
          totalText: emission(total, locale),
          scopes: scopes.map((s) => ({ key: s.key, label: s.label, kgText: emission(s.kg, locale), share: share(s.kg) })),
          coverage: `${t('Hesap kapsamı:', 'Calculation coverage:')} ${coverageLabel(calc.coverage, locale)}.`,
          biogenic: calc.biogenic_co2_kg > 0
            ? locale === 'en'
              ? `Biogenic CO₂ of ${emission(calc.biogenic_co2_kg, locale)} is reported separately; it is outside the scopes.`
              : `Biyojenik CO₂ ${emission(calc.biogenic_co2_kg)} ayrıca raporlanır; kapsamlar dışındadır.`
            : null,
        },
        lines: calc.lines.map((l) => {
          const c = byRecord.get(l.record_id);
          return lineModel(
            l,
            c
              ? { ...countryView(c.status, locale), message: serverText(c.message, locale), factorCountry: regionNameTr(c.factor_country_code, locale) }
              : null,
            locale,
          );
        }),
        allocation: allocationModel(result.pricing, periodLabel, occupied, locale),
        countryMessages: result.country_check.messages.map((m) => serverText(m, locale)),
        warnings: result.pricing.warnings.map((w) => serverText(w, locale)),
        ignored: result.ignored_records.map((r) => `${r.item_name || r.item} (${r.period}): ${serverText(r.reason, locale)}`),
        inventory: `${calc.inventory.name} (${calc.inventory.year})`,
        measurementId: result.status === 'calculated' ? result.measurement_id : undefined,
        duplicate: result.status === 'calculated' ? result.duplicate : undefined,
      };
    }
  }
}

/** Misafir ekranındaki mevcut değer ile yeni değerin karşılaştırması. */
export function priceComparison(
  current: { amount_per_night: number; currency: string; estimated_co2_per_night_kg: number } | null,
  next: CalculationPricing | null,
  locale: Locale = 'tr',
): { current: string | null; next: string | null; changes: boolean } {
  const unit = tx(locale, 'kg CO₂e / oda-gece', 'kg CO₂e / room-night');
  const cur = current ? `${money(current.amount_per_night, current.currency, locale)} · ${nf(2, 2, locale).format(current.estimated_co2_per_night_kg)} ${unit}` : null;
  const nx = next ? `${money(next.amount_per_night, next.currency, locale)} · ${nf(2, 2, locale).format(next.coefficient_kg)} ${unit}` : null;
  return {
    current: cur,
    next: nx,
    changes: !!current && !!next && (Math.abs(current.amount_per_night - next.amount_per_night) > 0.0001 || current.currency !== next.currency),
  };
}

/** Hesap eyleminin sonucu (Server Action ↔ ekran). */
export interface CalcState {
  status: 'idle' | 'error' | 'result';
  message?: string;
  result?: CalculatePeriodResult;
}
export const CALC_IDLE: CalcState = { status: 'idle' };

/** Yayın eyleminin sonucu. */
export interface PublishState {
  status: 'idle' | 'error' | 'success';
  message: string;
}
export const PUBLISH_IDLE: PublishState = { status: 'idle', message: '' };

// --- Kaydedilmiş ölçüm ↔ önizleme ayrımı ---------------------------------------

/**
 * Kaydedilmiş ölçümü ekranın tek sonuç tipine çevirir (yeniden hesap yok).
 * `duplicate: true` → "yeni ölçüm kaydı oluşturulmadı" dili korunur.
 */
export function storedToResult(stored: StoredMeasurement, period: string): CalculatePeriodResult {
  return {
    status: 'calculated',
    period,
    duplicate: true,
    measurement_id: stored.id,
    calculation: stored.calculation,
    country_check: stored.country_check,
    pricing: stored.pricing,
    ignored_records: stored.ignored_records,
  };
}

const CHANGE_TEXT: Record<StoredMeasurementChange, string> = {
  records: 'tüketim kayıtları',
  occupancy: 'dolu oda-gece',
  profile: 'tesis profili',
};
const CHANGE_TEXT_EN: Record<StoredMeasurementChange, string> = {
  records: 'consumption records',
  occupancy: 'occupied room-nights',
  profile: 'property profile',
};

export function formatDateTimeTr(iso: string | null | undefined, locale: Locale = 'tr'): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  return new Intl.DateTimeFormat(intlLocale(locale), {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Europe/Istanbul',
  }).format(d);
}

/** Ekranda gösterilen sonucun KAYNAĞI: kaydedilmiş ölçüm mü, yalnız önizleme mi. */
export interface ResultSource {
  kind: 'saved' | 'preview';
  /** Rozet: "Kaydedilmiş ölçüm" / "Yalnız önizleme · kaydedilmedi". */
  label: string;
  tone: UiTone;
  /** Kısa açıklama (ne zaman kaydedildi / neden kaydedilmedi). */
  detail: string;
  /** Kayıttan sonra değişen girdiler varsa uyarı. */
  staleText: string | null;
}

/**
 * @param shown    ekrandaki sonuç (yeni hesap ya da kaydedilmiş ölçüm)
 * @param stored   dönemin kaydedilmiş ölçümü (varsa)
 * @param fromStored  ekrandaki sonuç kaydedilmiş ölçümden mi okundu
 */
export function resultSource(
  shown: CalculatePeriodResult,
  stored: StoredMeasurement | null,
  fromStored: boolean,
  locale: Locale = 'tr',
): ResultSource | null {
  const en = locale === 'en';
  if (shown.status === 'preview_only') {
    const savedAt = stored ? formatDateTimeTr(stored.calculated_at, locale) : null;
    return {
      kind: 'preview',
      label: en ? 'Preview only · not saved' : 'Yalnız önizleme · kaydedilmedi',
      tone: 'info',
      detail: en
        ? 'This result was not saved as a measurement and disappears when the page is refreshed. ' +
          (stored
            ? `The period’s saved measurement${savedAt ? ` (${savedAt})` : ''} is unchanged.`
            : 'There is no saved measurement for this period.')
        : 'Bu sonuç ölçüm olarak kaydedilmedi ve sayfa yenilenince görünmez. ' +
          (stored
            ? `Dönemin kaydedilmiş ölçümü${savedAt ? ` (${savedAt})` : ''} değişmedi.`
            : 'Bu dönem için kaydedilmiş bir ölçüm yok.'),
      staleText: null,
    };
  }
  if (shown.status !== 'calculated') return null;
  const isStored = fromStored || (!!stored && stored.id === shown.measurement_id);
  const at = isStored && stored ? formatDateTimeTr(stored.calculated_at, locale) : null;
  const changes = fromStored && stored ? stored.changes : [];
  if (fromStored && stored && stored.is_current === false) {
    return {
      kind: 'saved',
      label: stored.is_active ? (en ? 'Earlier version · on the guest screen' : 'Önceki sürüm · misafir ekranında') : (en ? 'Earlier version' : 'Önceki sürüm'),
      tone: 'neutral',
      detail: en
        ? `An earlier saved version of this period${at ? ` · calculated: ${at}` : ''}. For review only; it was not recalculated.`
        : `Bu dönemin önceki kayıtlı sürümü${at ? ` · hesap: ${at}` : ''}. Yalnız inceleme içindir; yeniden hesaplanmadı.`,
      staleText: null,
    };
  }
  const changeText = (en ? CHANGE_TEXT_EN : CHANGE_TEXT);
  return {
    kind: 'saved',
    label: stored?.is_active && stored.id === shown.measurement_id
      ? (en ? 'Saved measurement · on the guest screen' : 'Kaydedilmiş ölçüm · misafir ekranında')
      : (en ? 'Saved measurement' : 'Kaydedilmiş ölçüm'),
    tone: 'success',
    detail: fromStored
      ? en
        ? `Showing the saved result${at ? ` · calculated: ${at}` : ''}. Not recalculated; no request was sent to the measurement partner.`
        : `Kayıtlı sonuç gösteriliyor${at ? ` · hesap: ${at}` : ''}. Yeniden hesaplanmadı; ölçüm ortağına istek atılmadı.`
      : shown.duplicate
        ? en
          ? `The measurement saved with the same data${at ? ` (${at})` : ''} was used; no new record or version was created.`
          : `Aynı verilerle kaydedilmiş ölçüm${at ? ` (${at})` : ''} kullanıldı; yeni kayıt veya sürüm oluşmadı.`
        : en ? 'Just saved as a new measurement.' : 'Az önce yeni ölçüm olarak kaydedildi.',
    staleText: changes.length
      ? en
        ? `Since this calculation, the ${changes.map((c) => changeText[c]).join(', ')} changed. The saved result does not change; recalculate for an up-to-date result.`
        : `Bu hesaptan sonra ${changes.map((c) => changeText[c]).join(', ')} değişti. Kayıtlı sonuç değişmez; güncel sonuç için yeniden hesaplayın.`
      : null,
  };
}

/**
 * Kaydedilmiş ölçümün görünüm modeli. Kayıttan sonra girdiler değiştiyse
 * yayın düğmesi bu sonuçtan açılmaz (yayın eylemi zaten yeniden hesaplayıp
 * ölçüm kimliğini karşılaştırır; burada yalnız erken ve açık uyarı).
 */
export function explainStored(
  stored: StoredMeasurement,
  period: string,
  periodLabel: string,
  occupied: number | null,
  locale: Locale = 'tr',
): ResultModel {
  const t = (tr: string, en: string) => tx(locale, tr, en);
  const model = explainResult(storedToResult(stored, period), periodLabel, occupied, locale);
  if (stored.is_current === false) {
    return {
      ...model,
      title: t('Önceki sürüm', 'Earlier version'),
      message: t('Dönemin daha önce kaydedilmiş bir hesabı. Sonraki bir hesap bu sürümün yerini aldı.', 'An earlier saved calculation of this period. A later calculation replaced this version.'),
      tone: 'neutral',
      gate: { allowed: false, reason: 'not_calculated' },
      gateText: t('Önceki sürümler yayına alınamaz; yalnız dönemin güncel hesabı yayına alınabilir.', 'Earlier versions cannot be published; only the period’s current calculation can be published.'),
    };
  }
  const base: ResultModel = {
    ...model,
    title: t('Kaydedilmiş hesap', 'Saved calculation'),
    message: stored.is_active
      ? t('Bu dönemin kaydedilmiş ölçümü misafir ekranında kullanılıyor.', 'This period’s saved measurement is in use on the guest screen.')
      : t('Bu dönemin kaydedilmiş ölçümü. Misafir ekranındaki katkı, ancak siz yayına aldığınızda değişir.', 'This period’s saved measurement. The contribution on the guest screen changes only when you publish it.'),
  };
  if (!stored.changes.length) return base;
  return {
    ...base,
    gate: { allowed: false, reason: 'not_calculated' },
    gateText: t('Kayıttan sonra veriler değişti; yayına almadan önce dönemi yeniden hesaplayın.', 'The data changed after it was saved; recalculate the period before publishing.'),
  };
}
