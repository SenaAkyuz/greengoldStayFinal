/**
 * Rezervasyonlar tablosu için konaklama ve karbon ayak izi metinleri (saf).
 * Sağlayıcı bilgiyi göndermediyse ya da eski API alanları döndürmüyorsa "—".
 */
import type { ReservationSummary } from '@/lib/api';
import { intlLocale, tx, type Locale } from '@/lib/i18n/locale';

// Konaklama özeti: "23–25 Şub · 2 gece · 3 oda". Sağlayıcı vermediyse "—".
export function stayText(r: ReservationSummary, locale: Locale): string {
  const t = (tr: string, en: string) => tx(locale, tr, en);
  const parts: string[] = [];
  if (r.arrival_date) {
    const fmt = new Intl.DateTimeFormat(intlLocale(locale), { day: 'numeric', month: 'short', timeZone: 'UTC' });
    const from = fmt.format(new Date(`${r.arrival_date}T00:00:00Z`));
    parts.push(r.departure_date ? `${from} – ${fmt.format(new Date(`${r.departure_date}T00:00:00Z`))}` : from);
  }
  if (r.nights) parts.push(`${r.nights} ${t('gece', r.nights === 1 ? 'night' : 'nights')}`);
  if (r.room_count) parts.push(`${r.room_count} ${t('oda', r.room_count === 1 ? 'room' : 'rooms')}`);
  return parts.length > 0 ? parts.join(' · ') : '—';
}

export function co2Text(r: ReservationSummary, locale: Locale): string {
  if (r.co2e_kg === null || r.co2e_kg === undefined) return '—';
  return `${new Intl.NumberFormat(intlLocale(locale), { maximumFractionDigits: 2 }).format(r.co2e_kg)} kg CO₂e`;
}
