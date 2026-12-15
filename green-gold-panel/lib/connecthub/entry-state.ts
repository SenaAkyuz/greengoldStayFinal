/**
 * Gönderim sonucu → ekran durumu (saf fonksiyon). Ekran yalnız bunu çizer.
 * Metinler otel kullanıcısına yöneliktir; teknik terim içermez.
 */
import { uomLabel, type PlanIssue, type SubmissionPlan } from './logic';
import type { OccupancyOutcome, SubmitOutcome } from './submit';
import type { SubmitPeriodResult } from './types';
import { intlLocale, tx, type Locale } from '../i18n/locale';

export interface EntryCorrection {
  item_id: string;
  item_name: string;
  from: string;
  to: string;
}

export interface EntryState {
  status: 'idle' | 'success' | 'info' | 'warning' | 'error' | 'confirm';
  message: string;
  /** Kalem bazında hatalar (alanın altında gösterilir). */
  issues?: PlanIssue[];
  /** Onay bekleyen düzeltmeler. */
  corrections?: EntryCorrection[];
  /** Gönderilmeden atlanan kalemler için kısa not. */
  skippedNote?: string;
}

export const ENTRY_IDLE: EntryState = { status: 'idle', message: '' };

const nfFor = (locale: Locale) => new Intl.NumberFormat(intlLocale(locale), { maximumFractionDigits: 6 });
const amount = (q: number, uom: string, locale: Locale) => `${nfFor(locale).format(q)} ${uomLabel(uom, locale)}`;

function skippedNote(plan: SubmissionPlan, locale: Locale): string | undefined {
  const unchanged = plan.skipped.filter((s) => s.reason === 'unchanged').length;
  const inFlight = plan.skipped.filter((s) => s.reason === 'in_flight').map((s) => s.item_name);
  const parts: string[] = [];
  if (unchanged) parts.push(locale === 'en' ? `${unchanged} item(s) were not re-sent because they did not change` : `${unchanged} kalem değişmediği için yeniden gönderilmedi`);
  if (inFlight.length) parts.push(locale === 'en' ? `${inFlight.join(', ')} still sending; try again in a few minutes` : `${inFlight.join(', ')} hâlâ gönderiliyor; birkaç dakika sonra tekrar deneyin`);
  return parts.length ? `${parts.join('. ')}.` : undefined;
}

/** Doluluk kaydı sonucu → ekran durumu. */
export function occupancyStateFromOutcome(outcome: OccupancyOutcome, locale: Locale = 'tr'): EntryState {
  const t = (tr: string, en: string) => tx(locale, tr, en);
  switch (outcome.kind) {
    case 'invalid':
      return {
        status: 'error',
        message: outcome.message,
        issues: [{ item_id: 'occupancy', item_name: t('Dolu oda-gece', 'Occupied room-nights'), message: outcome.message }],
      };
    case 'error':
      return { status: 'error', message: outcome.message };
    case 'unchanged':
      return { status: 'info', message: t('Dolu oda-gece zaten bu değerle kayıtlı.', 'Occupied room-nights is already saved with this value.') };
    case 'saved':
      return {
        status: 'success',
        message: locale === 'en'
          ? `Occupied room-nights saved (${nfFor(locale).format(outcome.occupied_room_nights)}). Nothing was sent to the measurement partner.`
          : `Dolu oda-gece kaydedildi (${nfFor('tr').format(outcome.occupied_room_nights)}). Ölçüm ortağına bir şey gönderilmedi.`,
      };
  }
}

export function entryStateFromOutcome(outcome: SubmitOutcome, locale: Locale = 'tr'): EntryState {
  const t = (tr: string, en: string) => tx(locale, tr, en);
  switch (outcome.kind) {
    case 'busy':
      return {
        status: 'warning',
        message: t('Bu dönem için bir gönderim zaten sürüyor. Tamamlanınca sayfa yenilenecek; tekrar göndermenize gerek yok.', 'A submission for this period is already in progress. The page will refresh when it completes; there is no need to send again.'),
      };
    case 'error':
      return { status: 'error', message: outcome.message };
    case 'invalid':
      return {
        status: 'error',
        message: t('Bazı değerler gönderilemedi. İşaretli alanları düzeltin; hiçbir kayıt gönderilmedi.', 'Some values could not be sent. Correct the highlighted fields; no records were sent.'),
        issues: outcome.plan.errors,
      };
    case 'needs_confirmation':
      return {
        status: 'confirm',
        message: t(
          'Ölçüm ortağında onaylı değerleri değiştiriyorsunuz. Değişiklik aynı kaydı günceller (yeni kayıt açılmaz) ama kayıt yeniden onaya düşer: onaylanana kadar bu dönem hesaplanamaz. Misafir ekranındaki mevcut fiyat değişmez.',
          'You are changing values already approved by the measurement partner. The change updates the same record (no new record is created), but it goes back for approval: until it is approved, this period cannot be calculated. The current price on the guest screen does not change.',
        ),
        corrections: outcome.plan.lines
          .filter((l) => l.action === 'correction' && l.previous)
          .map((l) => ({
            item_id: l.item_id,
            item_name: l.item_name,
            from: amount(l.previous!.quantity, l.previous!.uom, locale),
            to: amount(l.quantity, l.uom, locale),
          })),
      };
    case 'occupancy_saved':
      return { status: 'success', message: t('Dolu oda-gece kaydedildi.', 'Occupied room-nights saved.'), skippedNote: skippedNote(outcome.plan, locale) };
    case 'nothing_to_send':
      return {
        status: 'info',
        message: outcome.plan.skipped.some((s) => s.reason !== 'empty')
          ? t('Gönderilecek yeni değer yok.', 'There are no new values to send.')
          : t('Gönderilecek değer girilmedi.', 'No values were entered to send.'),
        skippedNote: skippedNote(outcome.plan, locale),
      };
    case 'sent': {
      const r = outcome.result;
      const problem = r.rejected > 0 || r.outcome_unknown > 0 || r.period_closed;
      return {
        status: problem ? 'warning' : 'success',
        message: summarizeSent(r, locale),
        skippedNote: skippedNote(outcome.plan, locale),
      };
    }
  }
}

/** Gönderim sonucunun kullanıcı özeti (ekranda tek satır). */
export function summarizeSent(result: SubmitPeriodResult, locale: Locale = 'tr'): string {
  if (locale === 'en') {
    const en: string[] = [];
    if (result.accepted) en.push(`${result.accepted} record(s) received, awaiting approval`);
    if (result.rejected) en.push(`${result.rejected} record(s) not accepted`);
    if (result.outcome_unknown) en.push(`${result.outcome_unknown} record(s) with an unknown outcome (re-sending is safe)`);
    if (result.period_closed) en.push('the period is closed at the measurement partner');
    return en.length ? en.join(' · ') : 'There were no records to send.';
  }
  const parts: string[] = [];
  if (result.accepted) parts.push(`${result.accepted} kayıt alındı, onay bekliyor`);
  if (result.rejected) parts.push(`${result.rejected} kayıt kabul edilmedi`);
  if (result.outcome_unknown) {
    parts.push(`${result.outcome_unknown} kaydın sonucu belirsiz (yeniden göndermek güvenli)`);
  }
  if (result.period_closed) parts.push('dönem ölçüm ortağında kapatılmış');
  return parts.length ? parts.join(' · ') : 'Gönderilecek kayıt yoktu.';
}
