import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import type { HotelRunnerStoreActivation, ReservationSummary } from '../lib/api';
import { co2Text, stayText } from '../lib/panel/reservations';
import { StoreActivationCodes } from '../app/components/panel/StoreActivationCodes';

function reservation(over: Partial<ReservationSummary> = {}): ReservationSummary {
  return {
    id: 'r1',
    provider_reservation_id: 'R1',
    booking_status: 'confirmed',
    arrival_date: '2026-02-23',
    departure_date: '2026-02-25',
    nights: 2,
    room_count: 3,
    room_nights: 6,
    co2e_kg: 4.12,
    provider_updated_at: null,
    updated_at: '2026-02-23T10:00:00Z',
    contribution: null,
    ...over,
  };
}

describe('Rezervasyonlar · konaklama ve karbon ayak izi', () => {
  it('tarih aralığı, gece ve oda TR/EN', () => {
    expect(stayText(reservation(), 'tr')).toBe('23 Şub – 25 Şub · 2 gece · 3 oda');
    expect(stayText(reservation({ nights: 1, room_count: 1 }), 'en')).toBe('23 Feb – 25 Feb · 1 night · 1 room');
  });

  it('bilgi yoksa ya da eski API alanları döndürmüyorsa "—"', () => {
    const old = reservation({ arrival_date: null, departure_date: null });
    delete (old as Partial<ReservationSummary>).nights;
    delete (old as Partial<ReservationSummary>).room_count;
    delete (old as Partial<ReservationSummary>).co2e_kg;
    expect(stayText(old, 'tr')).toBe('—');
    expect(co2Text(old, 'tr')).toBe('—');
  });

  it('kg CO₂e yerel biçimde', () => {
    expect(co2Text(reservation({ co2e_kg: 1234.5 }), 'tr')).toBe('1.234,5 kg CO₂e');
    expect(co2Text(reservation({ co2e_kg: 4.12 }), 'en')).toBe('4.12 kg CO₂e');
    expect(co2Text(reservation({ co2e_kg: null }), 'en')).toBe('—');
  });
});

describe('Entegrasyon · HotelRunner Store aktivasyon kodu', () => {
  const issued: HotelRunnerStoreActivation = {
    code: 'GG-ABCD-EF23',
    environment: 'sandbox',
    status: 'issued',
    expires_at: '2027-01-17T00:00:00Z',
    hr_id: null,
    activated_at: null,
    last_checked_at: null,
  };

  it('bekleyen kod: kod, test ortamı, son geçerlilik', () => {
    const html = renderToStaticMarkup(
      <StoreActivationCodes activations={[issued]} tz="Europe/Istanbul" locale="tr" />,
    );
    expect(html).toContain('GG-ABCD-EF23');
    expect(html).toContain('Test ortamı');
    expect(html).toContain('HotelRunner Store’da girilmesi bekleniyor');
    expect(html).toContain('17 Ocak 2027');
    expect(html).toContain('Bekliyor');
  });

  it('etkin kod: tesis kimliği ve tarih; İngilizce', () => {
    const html = renderToStaticMarkup(
      <StoreActivationCodes
        activations={[{ ...issued, environment: 'production', status: 'activated', hr_id: '777', activated_at: '2026-12-20T09:00:00Z' }]}
        tz="Europe/Istanbul"
        locale="en"
      />,
    );
    expect(html).toContain('Live');
    expect(html).toContain('Activated · property 777 · 20 December 2026');
    expect(html).not.toMatch(/token/i);
  });
});
