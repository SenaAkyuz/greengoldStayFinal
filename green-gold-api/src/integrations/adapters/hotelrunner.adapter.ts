import { timingSafeEqual } from 'crypto';
import {
  MAX_STAY_NIGHTS,
  MAX_STAY_ROOMS,
  NormalizedEventValidationError,
  validateNormalizedReservationEvent,
  type NormalizedReservationEvent,
  type NormalizedStay,
  type ReservationStatus,
} from '../normalized-event';
import type {
  ParsedEvent,
  ProviderAdapter,
  WebhookParseInput,
  WebhookVerificationInput,
} from './provider-adapter.interface';
import { HOTELRUNNER_MAX_BODY_BYTES } from '../hotelrunner/push-request';

/**
 * HotelRunner App Manager REST API adapter'ı.
 *
 * Kaynak: https://developers.hotelrunner.com/ (Realtime Push, Retrieve
 * Reservations). Bu API bir PMS entegrasyonu içindir: "inventory in,
 * reservations out". Green Gold yalnızca rezervasyonları OKUR — teslim onayı
 * (confirm delivery) ve durum güncellemesi (reservation state update) ASLA
 * gönderilmez; bunlar otelin PMS'inin işidir.
 *
 * Green Gold katkısı, otelin HotelRunner booking engine'ine tanımladığı bir
 * EKSTRA'dır. Rezervasyonda `rooms[].extras[]` içinde, `code` veya `name`
 * alanı hotel_integrations.product_code ile eşleşen satır Green Gold satırıdır.
 *
 * Doğrulama: HotelRunner push'u HMAC imzası taşımaz. Callback URL'i
 * `?token={TOKEN}&hr_id={HR_ID}` ile çağrılır; TOKEN, otelin uygulamamız için
 * ürettiği anahtardır ve secret_ref üzerinden çözülen secret ile sabit zamanlı
 * karşılaştırılır. URL'deki webhook_routing_id ayrıca tahmin edilemez bir yol
 * parçasıdır.
 */
export const HOTELRUNNER_PROVIDER = 'hotelrunner';

/** Push/Retrieve yanıtındaki rezervasyonun bu adapter'ın kullandığı alt kümesi. */
export interface HotelRunnerExtra {
  name?: unknown;
  code?: unknown;
  is_extra?: unknown;
  total?: unknown;
}

export interface HotelRunnerRoom {
  extras?: unknown;
  state?: unknown;
  nights?: unknown;
}

export interface HotelRunnerReservation {
  hr_number?: unknown;
  state?: unknown;
  currency?: unknown;
  updated_at?: unknown;
  completed_at?: unknown;
  rooms?: unknown;
  checkin_date?: unknown;
  checkout_date?: unknown;
  total_rooms?: unknown;
}

const ACTIVE_STATES = new Set(['reserved', 'confirmed']);
const CANCELLED_STATES = new Set(['canceled', 'cancelled']);

function fail(code: string, message: string): never {
  throw new NormalizedEventValidationError(code, message);
}

function nonEmptyString(value: unknown): string | null {
  return typeof value === 'string' && value.trim() ? value.trim() : null;
}

function sameText(a: unknown, b: string): boolean {
  const s = nonEmptyString(a);
  return s !== null && s.toLocaleLowerCase('tr') === b.toLocaleLowerCase('tr');
}

function constantTimeEqual(a: string, b: string): boolean {
  const ab = Buffer.from(a, 'utf8');
  const bb = Buffer.from(b, 'utf8');
  if (ab.length !== bb.length) return false;
  return timingSafeEqual(ab, bb);
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const DAY_MS = 86_400_000;

function calendarDate(value: unknown): string | null {
  const s = nonEmptyString(value);
  if (!s || !DATE_RE.test(s)) return null;
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s
    ? s
    : null;
}

function intInRange(value: unknown, min: number, max: number): number | null {
  const n = typeof value === 'string' ? Number(value) : value;
  return typeof n === 'number' && Number.isInteger(n) && n >= min && n <= max
    ? n
    : null;
}

/**
 * Rezervasyonun konaklama bilgisi (giriş/çıkış, gece, oda, oda-gece).
 * Kişisel veri İÇERMEZ. Geçersiz ya da eksik alan atlanır: konaklama bilgisi
 * yüzünden rezervasyon/katkı kaydı REDDEDİLMEZ.
 *
 * - nights: giriş ve çıkış tarihi farkı; tarih yoksa odaların en uzun gecesi.
 * - room_count: `total_rooms`; yoksa oda satırı sayısı.
 * - room_nights: iptal edilmemiş oda satırlarının `nights` toplamı (rezervasyon
 *   tümüyle iptalse tüm satırlar — iptal kaydında da konaklama bağlamı kalsın).
 *   Bir satırın gece sayısı yoksa rezervasyonun gece sayısı kullanılır.
 */
export function hotelRunnerStay(
  raw: HotelRunnerReservation,
): NormalizedStay | undefined {
  const stay: NormalizedStay = {};
  const arrival = calendarDate(raw.checkin_date);
  const departure = calendarDate(raw.checkout_date);
  if (arrival && departure && departure > arrival) {
    stay.arrival_date = arrival;
    stay.departure_date = departure;
  } else if (arrival && !departure) {
    stay.arrival_date = arrival;
  }

  const rooms = Array.isArray(raw.rooms)
    ? (raw.rooms as HotelRunnerRoom[])
    : [];
  const roomNights = rooms.map((r) =>
    intInRange(r?.nights, 1, MAX_STAY_NIGHTS),
  );

  let nights: number | null = null;
  if (stay.arrival_date && stay.departure_date) {
    const diff =
      (Date.parse(stay.departure_date) - Date.parse(stay.arrival_date)) /
      DAY_MS;
    nights = intInRange(diff, 1, MAX_STAY_NIGHTS);
  }
  if (nights === null) {
    const known = roomNights.filter((n): n is number => n !== null);
    nights = known.length > 0 ? Math.max(...known) : null;
  }
  if (nights !== null) stay.nights = nights;

  const roomCount =
    intInRange(raw.total_rooms, 1, MAX_STAY_ROOMS) ??
    (rooms.length > 0 && rooms.length <= MAX_STAY_ROOMS ? rooms.length : null);
  if (roomCount !== null) stay.room_count = roomCount;

  const live = rooms
    .map((r, i) => ({ r, n: roomNights[i] }))
    .filter(({ r }) => !isCancelledState(r?.state));
  const counted =
    live.length > 0 ? live : rooms.map((r, i) => ({ r, n: roomNights[i] }));
  let total = 0;
  let complete = counted.length > 0;
  for (const { n } of counted) {
    const v = n ?? nights;
    if (v === null) {
      complete = false;
      break;
    }
    total += v;
  }
  if (complete && total >= 1) {
    stay.room_nights = total;
  } else if (rooms.length === 0 && roomCount !== null && nights !== null) {
    stay.room_nights = roomCount * nights;
  }

  return Object.keys(stay).length > 0 ? stay : undefined;
}

function isCancelledState(value: unknown): boolean {
  const s = nonEmptyString(value)?.toLowerCase();
  return s !== undefined && CANCELLED_STATES.has(s);
}

function mapStatus(state: string): ReservationStatus {
  if (ACTIVE_STATES.has(state)) return 'confirmed';
  if (CANCELLED_STATES.has(state)) return 'cancelled';
  fail('unsupported_reservation_state', `Desteklenmeyen durum: ${state}`);
}

/**
 * Bir HotelRunner rezervasyonunu normalized event'e çevirir. Push ve polling
 * aynı fonksiyonu kullanır.
 *
 * - `reserved`/`confirmed` -> 'confirmed'. HotelRunner her bildirimde
 *   rezervasyonun TAM halini gönderir; değişiklikler de 'confirmed' olarak
 *   yeniden uygulanır (aynı durum = idempotent, tutar güncellenir). 'modified'
 *   kullanılmaz çünkü baseline kaçırılmışsa çekirdek onu reddeder.
 * - `canceled` -> 'cancelled', katkı 'voided'.
 * - Kısmi iptal: rezervasyon sürerken iptal edilen odanın ekstrası toplama
 *   GİRMEZ (konaklama oda-gecesiyle aynı kural).
 * - Ödeme: HotelRunner ekstranın tahsil edildiğini satır bazında bildirmez.
 *   Bu yüzden katkı ASLA 'collected' sayılmaz; 'pending' kalır.
 */
export function mapHotelRunnerReservation(
  raw: HotelRunnerReservation,
  ctx: { hrId: string; productCode: string },
): NormalizedReservationEvent {
  const hrNumber = nonEmptyString(raw.hr_number);
  if (!hrNumber) fail('invalid_payload', 'hr_number eksik.');

  const state = nonEmptyString(raw.state);
  if (!state) fail('invalid_payload', 'state eksik.');
  const reservationStatus = mapStatus(state.toLowerCase());

  const occurredAt =
    nonEmptyString(raw.updated_at) ?? nonEmptyString(raw.completed_at);
  if (!occurredAt) fail('invalid_payload', 'updated_at eksik.');

  const currency = nonEmptyString(raw.currency)?.toUpperCase() ?? '';

  let found = false;
  let total = 0;
  const rooms = Array.isArray(raw.rooms)
    ? (raw.rooms as HotelRunnerRoom[])
    : [];
  for (const room of rooms) {
    if (reservationStatus !== 'cancelled' && isCancelledState(room?.state)) {
      continue;
    }
    const extras = Array.isArray(room?.extras)
      ? (room.extras as HotelRunnerExtra[])
      : [];
    for (const extra of extras) {
      if (extra?.is_extra !== true) continue;
      if (
        !sameText(extra.code, ctx.productCode) &&
        !sameText(extra.name, ctx.productCode)
      ) {
        continue;
      }
      const lineTotal = Number(extra.total);
      if (!Number.isFinite(lineTotal) || lineTotal < 0) {
        fail('invalid_payload', 'Green Gold ekstra tutarı geçersiz.');
      }
      found = true;
      total += lineTotal;
    }
  }

  // HotelRunner tutarları ondalıklı gönderir (ör. 20.0). Minor unit = 2 hane
  // varsayımı TRY/EUR/USD/GBP için doğrudur.
  const amountMinor = found ? Math.round(total * 100) : 0;
  const cancelled = reservationStatus === 'cancelled';
  const stay = hotelRunnerStay(raw);

  return validateNormalizedReservationEvent({
    schema_version: 1,
    provider: HOTELRUNNER_PROVIDER,
    // Her güncelleme yeni bir updated_at taşır -> event kimliği tekil kalır;
    // aynı bildirimin tekrarı (push + polling) aynı kimliği üretir.
    provider_event_id: `${hrNumber}:${occurredAt}:${state.toLowerCase()}`,
    provider_reservation_id: hrNumber,
    property_id: ctx.hrId,
    reservation_status: reservationStatus,
    greengold: {
      selected: found,
      amount_minor: amountMinor,
      currency,
      ...(found ? { line_item_reference: ctx.productCode } : {}),
      payment_status: cancelled ? 'voided' : 'pending',
    },
    occurred_at: occurredAt,
    ...(stay ? { stay } : {}),
  });
}

/**
 * Push formunun `data` alanı. Doküman metni `application/x-www-form-urlencoded`
 * der, aynı sayfadaki örnek kod ise `multipart/form-data` (FormData) gönderir;
 * ikisi de kabul edilir.
 */
async function readDataField(
  rawBody: Buffer,
  contentType: string,
): Promise<string | null> {
  if (!/^\s*multipart\/form-data/i.test(contentType)) {
    return new URLSearchParams(rawBody.toString('utf8')).get('data');
  }
  try {
    const form = await new Response(new Uint8Array(rawBody), {
      headers: { 'content-type': contentType },
    }).formData();
    const value = form.get('data');
    return value === null || typeof value === 'string'
      ? value
      : await value.text();
  } catch {
    fail('invalid_payload', 'multipart gövde okunamadı.');
  }
}

/** Push gövdesi: form alanı `data=<JSON>`. */
export async function readHotelRunnerPushBody(
  rawBody: Buffer,
  contentType = '',
): Promise<HotelRunnerReservation[]> {
  const data = await readDataField(rawBody, contentType);
  if (!data) fail('invalid_payload', "Form alanı 'data' eksik.");
  let parsed: unknown;
  try {
    parsed = JSON.parse(data);
  } catch {
    fail('invalid_payload', "'data' geçerli JSON değil.");
  }
  const reservations = (parsed as { reservations?: unknown } | null)
    ?.reservations;
  if (!Array.isArray(reservations)) {
    fail('invalid_payload', "'reservations' dizisi eksik.");
  }
  return reservations as HotelRunnerReservation[];
}

export function mapHotelRunnerReservations(
  reservations: HotelRunnerReservation[],
  ctx: { hrId: string; productCode: string },
): ParsedEvent[] {
  return reservations.map((reservation) => {
    try {
      return {
        ok: true,
        event: mapHotelRunnerReservation(reservation, ctx),
      } as const;
    } catch (e) {
      if (e instanceof NormalizedEventValidationError) {
        return { ok: false, error: e } as const;
      }
      throw e;
    }
  });
}

export class HotelRunnerAdapter implements ProviderAdapter {
  readonly provider = HOTELRUNNER_PROVIDER;
  readonly configured = true;
  readonly maxBodyBytes = HOTELRUNNER_MAX_BODY_BYTES;
  /** Doküman (Realtime Push): callback cevabı `{ "status": "ok" }` olmalı. */
  readonly acknowledgement = { status: 'ok' } as const;

  verifySignature(input: WebhookVerificationInput): boolean {
    const token = input.query.token;
    if (!token || !input.query.hr_id || !input.secret) return false;
    return constantTimeEqual(token, input.secret);
  }

  async parseEvents(input: WebhookParseInput): Promise<ParsedEvent[]> {
    const hrId = nonEmptyString(input.query.hr_id);
    if (!hrId) fail('invalid_payload', 'hr_id eksik.');
    const contentType = input.headers['content-type'];
    const reservations = await readHotelRunnerPushBody(
      input.rawBody,
      typeof contentType === 'string' ? contentType : '',
    );
    return mapHotelRunnerReservations(reservations, {
      hrId,
      productCode: input.productCode,
    });
  }
}
