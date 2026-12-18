import { BadRequestException, Injectable } from '@nestjs/common';
import { SupabaseService } from '../supabase/supabase.service';
import {
  resolveRange,
  type RangeParams,
  type ResolvedRange,
} from '../dashboard/date-range.util';
import { fetchAllRows } from '../common/fetch-all-rows';

const MAX_RESERVATIONS = 200;
const UNDEFINED_COLUMN = '42703';

const RESERVATION_BASE_COLUMNS =
  'id, provider_reservation_id, booking_status, arrival_date, departure_date, nights, provider_updated_at, updated_at';
/** Migration 0022 sütunları; uygulanmamışsa sorgu bunlarsız tekrarlanır. */
const RESERVATION_STAY_COLUMNS = ', room_count, room_nights';

export interface ReservationContributionSummary {
  selected: boolean;
  amount_minor: number;
  currency: string;
  status: string;
  collected_at: string | null;
  refunded_at: string | null;
}

export interface ReservationSummary {
  id: string;
  // Panel'de göründüğü haliyle — istenirse UI tarafında maskelenebilir; API
  // hiçbir guest PII'ı döndürmez (tablo zaten tutmuyor).
  provider_reservation_id: string;
  booking_status: string;
  arrival_date: string | null;
  departure_date: string | null;
  nights: number | null;
  room_count: number | null;
  room_nights: number | null;
  /**
   * Konaklamanın karbon ayak izi: room_nights × otelin GÜNCEL oda-gece
   * katsayısı (hotels.estimated_co2_per_night_kg). Oda-gece ya da katsayı
   * yoksa null. Geçmiş rezervasyonlar da güncel katsayıyla hesaplanır.
   */
  co2e_kg: number | null;
  provider_updated_at: string | null;
  updated_at: string;
  contribution: ReservationContributionSummary | null;
}

export interface HotelRunnerStoreActivationItem {
  code: string;
  environment: string;
  status: 'issued' | 'activated';
  expires_at: string | null;
  hr_id: string | null;
  activated_at: string | null;
  last_checked_at: string | null;
}

export interface HotelRunnerStoreStatus {
  /** Migration 0022 uygulanmadıysa false (panel kartı göstermez). */
  available: boolean;
  activations: HotelRunnerStoreActivationItem[];
}

export interface ReservationsPage {
  period: { from: string; to: string };
  items: ReservationSummary[];
  truncated: boolean;
}

export interface CurrencyContributionTotals {
  currency: string;
  /** status='collected' satırlarının toplamı (şu an aktif tahsilat). */
  collected_total_minor: number;
  /** status IN ('refunded','partially_refunded') satırlarının toplamı. */
  refunded_total_minor: number;
  /**
   * Net katkı = collected_total_minor - refunded_total_minor. KONSERVATİF
   * formül: 'partially_refunded' satırının TAMAMI refunded_total'a sayılır
   * (normalized kontrat kısmi iade tutarını AYRI taşımıyor — bkz. yorum
   * altında). Bu, gerçek net katkıyı OLDUĞUNDAN DÜŞÜK gösterebilir ama asla
   * OLDUĞUNDAN YÜKSEK göstermez (dürüstlük ilkesi: abartmaktansa eksik göster).
   */
  net_contribution_minor: number;
  /**
   * Misafirin SEÇTİĞİ ama tahsilatı doğrulanmamış katkılar (status='pending').
   * HotelRunner ekstranın tahsil edildiğini bildirmediği için oradan gelen
   * katkılar bu durumda kalır. Tahsilat DEĞİLDİR; net katkıya eklenmez.
   */
  pending_total_minor: number;
}

export interface ContributionsSummary {
  period: { from: string; to: string };
  /**
   * Para birimi bazında ayrıştırılmış — hotel farklı rezervasyonlarda farklı
   * currency alabilir (guest booking currency'sine göre), TEK bir toplamda
   * BİRLEŞTİRİLMEZ (yanlış toplama karşı).
   */
  totals: CurrencyContributionTotals[];
  /** Tahsil edilmiş veya iade edilmiş katkı satırı sayısı. */
  contributions_count: number;
  /** Seçilmiş, tahsilatı doğrulanmamış (pending) katkı satırı sayısı. */
  pending_count: number;
}

export interface IntegrationHealthItem {
  id: string;
  provider: string;
  environment: string;
  status: string;
  external_property_id: string;
  last_delivery_at: string | null;
  last_delivery_status: string | null;
  last_delivery_signature_verified: boolean | null;
}

export interface IntegrationHealthSummary {
  integrations: IntegrationHealthItem[];
}

function co2eFor(
  roomNights: unknown,
  perRoomNight: number | null,
): number | null {
  const n = Number(roomNights);
  if (perRoomNight === null || !Number.isInteger(n) || n < 1) return null;
  // Gösterim hassasiyeti: 0,01 kg.
  return Math.round(n * perRoomNight * 100) / 100;
}

@Injectable()
export class IntegrationsReadService {
  constructor(private readonly supabase: SupabaseService) {}

  private async getHotelTz(hotelId: string): Promise<string> {
    const { data, error } = await this.supabase.db
      .from('hotels')
      .select('timezone')
      .eq('id', hotelId)
      .single();
    if (error || !data) throw new BadRequestException('Otel bulunamadı.');
    return (data.timezone as string) || 'Europe/Istanbul';
  }

  /**
   * Tenant-scoped rezervasyon listesi. hotelId auth guard'dan gelir — bu,
   * tenant izolasyonunun ASIL yeridir (service_role RLS'i bypass eder).
   * updated_at aralığına göre filtrelenir (panelde "son değişenler" mantığı).
   */
  async getReservations(
    hotelId: string,
    params: RangeParams = {},
  ): Promise<ReservationsPage> {
    const tz = await this.getHotelTz(hotelId);
    let range: ResolvedRange;
    try {
      range = resolveRange(params, tz);
    } catch (e) {
      throw new BadRequestException((e as Error).message);
    }

    const query = (columns: string) =>
      this.supabase.db
        .from('reservations')
        .select(columns)
        .eq('hotel_id', hotelId)
        .gte('updated_at', range.startUtc)
        .lt('updated_at', range.endUtcExclusive)
        .order('updated_at', { ascending: false })
        .limit(MAX_RESERVATIONS + 1);

    let result = await query(
      RESERVATION_BASE_COLUMNS + RESERVATION_STAY_COLUMNS,
    );
    if (result.error?.code === UNDEFINED_COLUMN) {
      result = await query(RESERVATION_BASE_COLUMNS);
    }
    const { error } = result;
    const reservations = (result.data ?? []) as unknown as Record<
      string,
      unknown
    >[];

    if (error) throw new BadRequestException(error.message);

    const co2PerRoomNight = await this.getCo2PerRoomNight(hotelId);

    const rows = reservations ?? [];
    const truncated = rows.length > MAX_RESERVATIONS;
    const page = truncated ? rows.slice(0, MAX_RESERVATIONS) : rows;

    const contributionByReservation = await this.loadContributionsFor(
      page.map((r) => r.id as string),
    );

    return {
      period: { from: range.fromLabel, to: range.toLabel },
      truncated,
      items: page.map((r) => ({
        id: r.id as string,
        provider_reservation_id: r.provider_reservation_id as string,
        booking_status: r.booking_status as string,
        arrival_date: (r.arrival_date as string | null) ?? null,
        departure_date: (r.departure_date as string | null) ?? null,
        nights: (r.nights as number | null) ?? null,
        room_count: (r.room_count as number | null) ?? null,
        room_nights: (r.room_nights as number | null) ?? null,
        co2e_kg: co2eFor(r.room_nights, co2PerRoomNight),
        provider_updated_at: (r.provider_updated_at as string | null) ?? null,
        updated_at: r.updated_at as string,
        contribution: contributionByReservation.get(r.id as string) ?? null,
      })),
    };
  }

  /** Otelin güncel oda-gece katsayısı (kg CO₂e); yoksa null. */
  private async getCo2PerRoomNight(hotelId: string): Promise<number | null> {
    const { data, error } = await this.supabase.db
      .from('hotels')
      .select('estimated_co2_per_night_kg')
      .eq('id', hotelId)
      .maybeSingle();
    if (error || !data) return null;
    const v = Number(
      (data as { estimated_co2_per_night_kg?: unknown })
        .estimated_co2_per_night_kg,
    );
    return Number.isFinite(v) && v > 0 ? v : null;
  }

  /**
   * Otelin HotelRunner Store aktivasyon kodları (iptal edilenler hariç).
   * Kod otelin kendisine aittir — HotelRunner Store'da girmesi için gösterilir.
   * Token/secret bu tabloda yoktur.
   */
  async getHotelRunnerStoreStatus(
    hotelId: string,
  ): Promise<HotelRunnerStoreStatus> {
    const { data, error } = await this.supabase.db
      .from('hotelrunner_store_activations')
      .select(
        'code, environment, status, expires_at, hr_id, activated_at, last_checked_at',
      )
      .eq('hotel_id', hotelId)
      .neq('status', 'revoked')
      .order('created_at', { ascending: false });
    if (error) {
      // Tablo yok (0022 uygulanmadı) ya da okunamadı -> kart gösterilmez.
      return { available: false, activations: [] };
    }
    return {
      available: true,
      activations: data ?? [],
    };
  }

  private async loadContributionsFor(
    reservationIds: string[],
  ): Promise<Map<string, ReservationContributionSummary>> {
    const map = new Map<string, ReservationContributionSummary>();
    if (reservationIds.length === 0) return map;

    const { data, error } = await this.supabase.db
      .from('contributions')
      .select(
        'reservation_id, selected, amount_minor, currency, status, collected_at, refunded_at',
      )
      .in('reservation_id', reservationIds)
      .neq('status', 'voided');

    if (error) throw new BadRequestException(error.message);

    for (const row of data ?? []) {
      map.set(row.reservation_id as string, {
        selected: row.selected as boolean,
        amount_minor: row.amount_minor as number,
        currency: row.currency as string,
        status: row.status as string,
        collected_at: (row.collected_at as string | null) ?? null,
        refunded_at: (row.refunded_at as string | null) ?? null,
      });
    }
    return map;
  }

  /**
   * Tenant-scoped katkı/tahsilat özeti — yalnızca 'collected' ve
   * 'refunded'/'partially_refunded' durumundaki satırlardan hesaplanır
   * (bkz. CurrencyContributionTotals yorumları — net formülü konservatiftir).
   */
  async getContributionsSummary(
    hotelId: string,
    params: RangeParams = {},
  ): Promise<ContributionsSummary> {
    const tz = await this.getHotelTz(hotelId);
    let range: ResolvedRange;
    try {
      range = resolveRange(params, tz);
    } catch (e) {
      throw new BadRequestException((e as Error).message);
    }

    const { data, error } = await fetchAllRows((from, to) =>
      this.supabase.db
        .from('contributions')
        .select('id, selected, currency, amount_minor, status, updated_at')
        .eq('hotel_id', hotelId)
        .gte('updated_at', range.startUtc)
        .lt('updated_at', range.endUtcExclusive)
        .order('updated_at', { ascending: true })
        .order('id', { ascending: true })
        .range(from, to),
    );

    if (error) throw new BadRequestException(error.message);

    const byCurrency = new Map<
      string,
      {
        collected: number;
        refunded: number;
        pending: number;
        count: number;
        pendingCount: number;
      }
    >();
    for (const row of data) {
      const currency = row.currency as string;
      const status = row.status as string;
      const amount = row.amount_minor as number;
      const bucket = byCurrency.get(currency) ?? {
        collected: 0,
        refunded: 0,
        pending: 0,
        count: 0,
        pendingCount: 0,
      };
      if (status === 'collected') {
        bucket.collected += amount;
        bucket.count += 1;
      } else if (status === 'refunded' || status === 'partially_refunded') {
        bucket.refunded += amount;
        bucket.count += 1;
      } else if (status === 'pending' && row.selected === true) {
        bucket.pending += amount;
        bucket.pendingCount += 1;
      }
      byCurrency.set(currency, bucket);
    }

    const buckets = [...byCurrency.entries()].filter(
      ([, b]) => b.count > 0 || b.pendingCount > 0,
    );
    const totals: CurrencyContributionTotals[] = buckets.map(
      ([currency, b]) => ({
        currency,
        collected_total_minor: b.collected,
        refunded_total_minor: b.refunded,
        net_contribution_minor: Math.max(0, b.collected - b.refunded),
        pending_total_minor: b.pending,
      }),
    );

    return {
      period: { from: range.fromLabel, to: range.toLabel },
      totals,
      contributions_count: buckets.reduce((sum, [, b]) => sum + b.count, 0),
      pending_count: buckets.reduce((sum, [, b]) => sum + b.pendingCount, 0),
    };
  }

  /**
   * Entegrasyon sağlığı: secret_ref/webhook_routing_id ASLA döndürülmez
   * (allowlist select) — panel yalnızca durum + son delivery bilgisini görür.
   */
  async getIntegrationHealth(
    hotelId: string,
  ): Promise<IntegrationHealthSummary> {
    const { data: integrations, error } = await this.supabase.db
      .from('hotel_integrations')
      .select('id, provider, environment, status, external_property_id')
      .eq('hotel_id', hotelId)
      .order('created_at', { ascending: true });

    if (error) throw new BadRequestException(error.message);

    const items: IntegrationHealthItem[] = [];
    for (const integ of integrations ?? []) {
      const { data: lastDelivery } = await this.supabase.db
        .from('integration_deliveries')
        .select('received_at, processing_status, signature_verified')
        .eq('integration_id', integ.id as string)
        .order('received_at', { ascending: false })
        .limit(1)
        .single();

      items.push({
        id: integ.id as string,
        provider: integ.provider as string,
        environment: integ.environment as string,
        status: integ.status as string,
        external_property_id: integ.external_property_id as string,
        last_delivery_at: (lastDelivery?.received_at as string | null) ?? null,
        last_delivery_status:
          (lastDelivery?.processing_status as string | null) ?? null,
        last_delivery_signature_verified:
          (lastDelivery?.signature_verified as boolean | null) ?? null,
      });
    }

    return { integrations: items };
  }
}
