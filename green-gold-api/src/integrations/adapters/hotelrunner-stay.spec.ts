import {
  hotelRunnerStay,
  mapHotelRunnerReservation,
} from './hotelrunner.adapter';
import {
  NormalizedEventValidationError,
  validateNormalizedReservationEvent,
  validateStay,
} from '../normalized-event';
import { decideStateTransition } from '../state-machine';
import { hrReservation } from '../../../test/hotelrunner-fixtures';

const ctx = { hrId: '12345', productCode: 'GREENGOLD' };

/** HotelRunner dokümanındaki örnek: 1 oda, 2 gece, 23–25 Şubat. */
function docStay(over: Record<string, unknown> = {}) {
  return hrReservation({
    checkin_date: '2026-02-23',
    checkout_date: '2026-02-25',
    total_rooms: 1,
    rooms: [
      {
        state: 'reserved',
        nights: 2,
        extras: [{ name: 'GREENGOLD', code: '', is_extra: true, total: 3.0 }],
      },
    ],
    ...over,
  });
}

describe('hotelRunnerStay — rezervasyonun konaklama bilgisi', () => {
  it('doküman örneği: giriş/çıkış, 2 gece, 1 oda, 2 oda-gece', () => {
    expect(hotelRunnerStay(docStay())).toEqual({
      arrival_date: '2026-02-23',
      departure_date: '2026-02-25',
      nights: 2,
      room_count: 1,
      room_nights: 2,
    });
  });

  it('farklı gece sayılı odalar toplanır; iptal edilen oda sayılmaz', () => {
    const stay = hotelRunnerStay(
      hrReservation({
        checkin_date: '2026-03-01',
        checkout_date: '2026-03-04',
        total_rooms: 3,
        rooms: [
          { state: 'reserved', nights: 3 },
          { state: 'confirmed', nights: 2 },
          { state: 'canceled', nights: 3 },
        ],
      }),
    );
    expect(stay).toEqual({
      arrival_date: '2026-03-01',
      departure_date: '2026-03-04',
      nights: 3,
      room_count: 3,
      room_nights: 5,
    });
  });

  it('rezervasyon tümüyle iptalse oda-gece yine korunur (bağlam kalsın)', () => {
    const stay = hotelRunnerStay(
      hrReservation({
        state: 'canceled',
        checkin_date: '2026-03-01',
        checkout_date: '2026-03-03',
        total_rooms: 2,
        rooms: [
          { state: 'canceled', nights: 2 },
          { state: 'canceled', nights: 2 },
        ],
      }),
    );
    expect(stay?.room_nights).toBe(4);
  });

  it('odada gece sayısı yoksa rezervasyonun gece sayısı kullanılır', () => {
    const stay = hotelRunnerStay(
      hrReservation({
        checkin_date: '2026-03-01',
        checkout_date: '2026-03-03',
        total_rooms: 2,
        rooms: [{ state: 'reserved' }, { state: 'reserved', nights: '2' }],
      }),
    );
    expect(stay).toEqual(
      expect.objectContaining({ nights: 2, room_count: 2, room_nights: 4 }),
    );
  });

  it('geçersiz tarih/değerler atlanır, rezervasyon reddedilmez', () => {
    const raw = hrReservation({
      checkin_date: '2026-02-30',
      checkout_date: 'yarın',
      total_rooms: -1,
      rooms: [{ nights: 0 }],
    });
    // Geçerli tek bilgi: bir oda satırı var.
    expect(hotelRunnerStay(raw)).toEqual({ room_count: 1 });
    const event = mapHotelRunnerReservation(raw, ctx);
    expect(event.stay).toEqual({ room_count: 1 });
    expect(event.reservation_status).toBe('confirmed');
  });

  it('hiç konaklama bilgisi yoksa stay gönderilmez', () => {
    const raw = hrReservation({ rooms: [] });
    expect(hotelRunnerStay(raw)).toBeUndefined();
    expect(mapHotelRunnerReservation(raw, ctx).stay).toBeUndefined();
  });

  it('çıkış girişten önceyse tarihler alınmaz; gece sayısı odadan gelir', () => {
    const stay = hotelRunnerStay(
      hrReservation({
        checkin_date: '2026-03-05',
        checkout_date: '2026-03-01',
        rooms: [{ nights: 2 }],
      }),
    );
    expect(stay).toEqual({ nights: 2, room_count: 1, room_nights: 2 });
  });

  it('eşlenen olay konaklama bilgisini taşır ve doğrulayıcıdan geçer', () => {
    const event = mapHotelRunnerReservation(docStay(), ctx);
    expect(event.stay).toEqual(
      expect.objectContaining({ nights: 2, room_nights: 2 }),
    );
    expect(event.greengold).toEqual(
      expect.objectContaining({ selected: true, amount_minor: 300 }),
    );
  });

  it('kişisel veri (ad, e-posta, telefon) olaya girmez', () => {
    const event = mapHotelRunnerReservation(
      docStay({
        guest: 'John Doe',
        firstname: 'John',
        address: { email: 'john@example.com', phone: '5555555555' },
      }),
      ctx,
    );
    const json = JSON.stringify(event);
    expect(json).not.toContain('John');
    expect(json).not.toContain('example.com');
    expect(json).not.toContain('5555555555');
  });
});

describe('validateStay — normalize olay sözleşmesi', () => {
  const base = {
    schema_version: 1,
    provider: 'generic_signed_webhook',
    provider_event_id: 'e1',
    provider_reservation_id: 'r1',
    property_id: 'p1',
    reservation_status: 'confirmed',
    greengold: {
      selected: false,
      amount_minor: 0,
      currency: 'EUR',
      payment_status: 'voided',
    },
    occurred_at: '2026-03-01T10:00:00Z',
  };

  it('stay olmadan eski olaylar aynen geçerli', () => {
    expect(validateNormalizedReservationEvent(base).stay).toBeUndefined();
  });

  it('geçerli stay korunur', () => {
    const e = validateNormalizedReservationEvent({
      ...base,
      stay: { arrival_date: '2026-03-01', nights: 2, room_nights: 4 },
    });
    expect(e.stay).toEqual({
      arrival_date: '2026-03-01',
      nights: 2,
      room_nights: 4,
    });
  });

  it.each([
    [{ arrival_date: '2026-13-01' }],
    [{ arrival_date: '2026-03-02', departure_date: '2026-03-01' }],
    [{ nights: 0 }],
    [{ nights: 1.5 }],
    [{ room_count: 501 }],
    [{ room_nights: '4' }],
    [{ guest_email: 'x@y.z' }],
    ['metin'],
  ])('geçersiz stay reddedilir: %j', (stay) => {
    expect(() => validateStay(stay)).toThrow(NormalizedEventValidationError);
  });

  it('boş stay nesnesi undefined olur', () => {
    expect(validateStay({})).toBeUndefined();
  });
});

describe('state machine — rezervasyon yaması konaklama bilgisini taşır', () => {
  it('yeni rezervasyonda stay alanları yamaya girer', () => {
    const event = mapHotelRunnerReservation(docStay(), ctx);
    const decision = decideStateTransition(event, null, null);
    expect(decision.kind).toBe('apply');
    if (decision.kind !== 'apply') return;
    expect(decision.reservationPatch).toEqual(
      expect.objectContaining({
        booking_status: 'confirmed',
        arrival_date: '2026-02-23',
        departure_date: '2026-02-25',
        nights: 2,
        room_count: 1,
        room_nights: 2,
      }),
    );
  });

  it('stay yoksa yama eskisi gibi yalnız durum + zaman', () => {
    const event = mapHotelRunnerReservation(hrReservation({ rooms: [] }), ctx);
    const decision = decideStateTransition(event, null, null);
    if (decision.kind !== 'apply') throw new Error('apply bekleniyordu');
    expect(Object.keys(decision.reservationPatch).sort()).toEqual([
      'booking_status',
      'provider_updated_at',
    ]);
  });
});
