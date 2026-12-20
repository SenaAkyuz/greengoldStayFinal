import { createHash } from 'crypto';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  PayloadTooLargeException,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { SupabaseService } from '../supabase/supabase.service';
import { PlainResponse } from '../common/response.interceptor';
import { ProviderRegistryService } from './provider-registry';
import {
  resolverForEnvironment,
  type ResolvedSecrets,
} from './secret-resolver';
import type {
  ParsedEvent,
  ProviderAdapter,
  WebhookQuery,
} from './adapters/provider-adapter.interface';
import { HOTELRUNNER_PROVIDER } from './adapters/hotelrunner.adapter';
import {
  NormalizedEventValidationError,
  type NormalizedReservationEvent,
} from './normalized-event';
import {
  decideStateTransition,
  type ContributionSnapshot,
  type ReservationSnapshot,
} from './state-machine';

// Gerçekçi bir rezervasyon/katkı payload'ının fersah fersah üzerinde ama
// bellek/DoS'a karşı sağlam bir tavan.
const MAX_BODY_BYTES = 256 * 1024;

/** Postgres serialization_failure — RPC'nin "kararın bayatladı, retry et" sinyali. */
const PG_SERIALIZATION_FAILURE = '40001';

export interface IngestResult {
  status: string;
  /** Çok event'li partilerde her event'in sonucu (sırayla). */
  events?: string[];
}

export interface HotelIntegrationRow {
  id: string;
  hotel_id: string;
  provider: string;
  environment: string;
  status: string;
  external_property_id: string;
  product_code: string;
  secret_ref: string;
  previous_secret_ref: string | null;
  previous_secret_expires_at: string | null;
}

interface ReservationRow {
  id: string;
  booking_status: ReservationSnapshot['booking_status'];
  provider_updated_at: string | null;
}

interface ContributionRow {
  id: string;
  status: ContributionSnapshot['status'];
  currency: string;
  amount_minor: number;
}

export const HOTEL_INTEGRATION_COLUMNS =
  'id, hotel_id, provider, environment, status, external_property_id, product_code, secret_ref, previous_secret_ref, previous_secret_expires_at';

export function sha256Hex(buf: Buffer): string {
  return createHash('sha256').update(buf).digest('hex');
}

/**
 * Güvenli, PII'sız delivery audit alanları — normalized event ZATEN guest
 * bilgisi taşımadığı için ham haliyle saklanabilir (bkz. migration 0012 notu).
 */
function safeSnapshot(
  event: NormalizedReservationEvent,
): Record<string, unknown> {
  return {
    provider_reservation_id: event.provider_reservation_id,
    property_id: event.property_id,
    reservation_status: event.reservation_status,
    greengold: event.greengold,
    occurred_at: event.occurred_at,
    ...(event.stay ? { stay: event.stay } : {}),
  };
}

@Injectable()
export class WebhookIngestionService {
  private readonly logger = new Logger(WebhookIngestionService.name);

  constructor(
    private readonly supabase: SupabaseService,
    private readonly registry: ProviderRegistryService,
  ) {}

  async ingest(
    providerParam: string,
    routingId: string,
    rawBody: Buffer | undefined,
    headers: Record<string, string | string[] | undefined>,
    query: WebhookQuery = {},
  ): Promise<IngestResult> {
    if (!rawBody || rawBody.length === 0) {
      throw new BadRequestException('Boş webhook body.');
    }

    const adapter = this.registry.resolve(providerParam);
    this.assertBodySize(rawBody, adapter);
    if (!adapter) {
      // Bilinmeyen provider -> enumeration'a karşı generic 404 (hangi
      // provider'ların var olduğunu sızdırma).
      throw new NotFoundException('Entegrasyon bulunamadı.');
    }
    if (!adapter.configured) {
      throw new ServiceUnavailableException({
        code: 'provider_not_configured',
        message: `${providerParam} adapter'ı henüz yapılandırılmadı.`,
      });
    }

    const integration = await this.findIntegration(providerParam, routingId);
    if (!integration) {
      throw new NotFoundException('Entegrasyon bulunamadı.');
    }
    if (integration.status !== 'active') {
      throw new ForbiddenException('Entegrasyon aktif değil.');
    }

    return this.ingestForIntegration(
      adapter,
      integration,
      providerParam,
      rawBody,
      headers,
      query,
    );
  }

  /**
   * HotelRunner Store/uygulama push'u için TEK adres:
   * `POST /integrations/hotelrunner/push?token=…&hr_id=…`.
   *
   * HotelRunner callback adresini uygulama düzeyinde tek bir URL olarak
   * isteyebilir (otel başına routing id'li adres veremeyebiliriz). Bu yol
   * entegrasyonu `hr_id` ile bulur ve token'ı her adayın secret'ıyla sabit
   * zamanda karşılaştırır. Yalnız TEK entegrasyon doğrularsa işlenir; birden
   * fazlası aynı token'la doğrularsa (olmaması gerekir) belirsizlik -> 409.
   * Routing id'li eski adres aynen çalışmaya devam eder.
   */
  async ingestHotelRunnerPush(
    rawBody: Buffer | undefined,
    headers: Record<string, string | string[] | undefined>,
    query: WebhookQuery = {},
  ): Promise<IngestResult> {
    if (!rawBody || rawBody.length === 0) {
      throw new BadRequestException('Boş webhook body.');
    }
    const adapter = this.registry.resolve(HOTELRUNNER_PROVIDER);
    this.assertBodySize(rawBody, adapter);
    const hrId = (query.hr_id ?? '').trim();
    if (!adapter || !hrId || hrId.length > 200 || !query.token) {
      throw new NotFoundException('Entegrasyon bulunamadı.');
    }

    const { data, error } = await this.supabase.db
      .from('hotel_integrations')
      .select(HOTEL_INTEGRATION_COLUMNS)
      .eq('provider', HOTELRUNNER_PROVIDER)
      .eq('external_property_id', hrId)
      .eq('status', 'active')
      .limit(10);
    if (error) {
      throw new ServiceUnavailableException({
        code: 'integration_lookup_failed',
        message: 'Entegrasyon okunamadı — lütfen tekrar deneyin.',
      });
    }
    const candidates = (data ?? []) as HotelIntegrationRow[];
    if (candidates.length === 0) {
      throw new NotFoundException('Entegrasyon bulunamadı.');
    }

    const matches: HotelIntegrationRow[] = [];
    for (const integration of candidates) {
      const { candidates: secrets } = await this.resolveSecrets(integration);
      if (
        secrets.some((secret) =>
          adapter.verifySignature({ rawBody, headers, query, secret }),
        )
      ) {
        matches.push(integration);
      }
    }

    if (matches.length === 0) {
      if (candidates.length === 1) {
        await this.logRejectedDelivery(
          candidates[0],
          HOTELRUNNER_PROVIDER,
          sha256Hex(rawBody),
          {
            signatureVerified: false,
            processingStatus: 'rejected_bad_signature',
            errorCode: 'signature_mismatch',
            providerEventId: null,
            normalizedSnapshot: null,
          },
        );
      }
      throw new UnauthorizedException('Geçersiz imza.');
    }
    if (matches.length > 1) {
      throw new ConflictException({
        code: 'ambiguous_integration',
        message: 'Bu tesis birden fazla entegrasyonla eşleşiyor.',
      });
    }

    return this.ingestForIntegration(
      adapter,
      matches[0],
      HOTELRUNNER_PROVIDER,
      rawBody,
      headers,
      query,
    );
  }

  private assertBodySize(
    rawBody: Buffer,
    adapter: ProviderAdapter | null | undefined,
  ): void {
    if (rawBody.length > (adapter?.maxBodyBytes ?? MAX_BODY_BYTES)) {
      throw new PayloadTooLargeException('Webhook body çok büyük.');
    }
  }

  /**
   * Başarılı teslimin HTTP cevabı: sağlayıcının beklediği sabit gövde varsa o
   * (zarfsız), yoksa işleme sonucu (ortak zarfla).
   */
  acknowledge(
    providerParam: string,
    result: IngestResult,
  ): PlainResponse | IngestResult {
    const ack = this.registry.resolve(providerParam)?.acknowledgement;
    return ack ? new PlainResponse(ack) : result;
  }

  /** Entegrasyonu bulunmuş (ve aktif) bir bildirimin doğrulanıp uygulanması. */
  private async ingestForIntegration(
    adapter: ProviderAdapter,
    integration: HotelIntegrationRow,
    providerParam: string,
    rawBody: Buffer,
    headers: Record<string, string | string[] | undefined>,
    query: WebhookQuery,
  ): Promise<IngestResult> {
    const payloadHash = sha256Hex(rawBody);

    // Secret çözümü environment'a göre: sandbox env'den, production Supabase
    // Vault'tan (migration 0017). Çözülemezse aday yok -> doğrulanamaz.
    const { candidates } = await this.resolveSecrets(integration);

    // Rotasyon overlap'i: adaylar sırayla denenir (önce güncel, sonra süresi
    // dolmamış eski). Herhangi biri doğrularsa imza geçerlidir.
    const signatureOk = candidates.some((secret) =>
      adapter.verifySignature({ rawBody, headers, query, secret }),
    );

    if (!signatureOk) {
      await this.logRejectedDelivery(integration, providerParam, payloadHash, {
        signatureVerified: false,
        processingStatus: 'rejected_bad_signature',
        errorCode:
          candidates.length === 0
            ? 'secret_not_resolvable'
            : 'signature_mismatch',
        providerEventId: null,
        normalizedSnapshot: null,
      });
      // Loga secret/imza DEĞERİ asla yazılmaz — yalnızca bu genel mesaj.
      throw new UnauthorizedException('Geçersiz imza.');
    }

    let parsed: ParsedEvent[];
    try {
      parsed = await adapter.parseEvents({
        rawBody,
        headers,
        query,
        productCode: integration.product_code,
      });
    } catch (e) {
      const code =
        e instanceof NormalizedEventValidationError
          ? e.code
          : 'invalid_payload';
      await this.logRejectedDelivery(integration, providerParam, payloadHash, {
        signatureVerified: true,
        processingStatus: 'rejected_invalid_payload',
        errorCode: code,
        providerEventId: null,
        normalizedSnapshot: null,
      });
      throw new BadRequestException('Geçersiz payload.');
    }

    // Tek event'li kontrat (generic_signed_webhook): hatalar doğrudan HTTP
    // hatası olarak döner — mevcut davranış.
    if (parsed.length === 1) {
      return this.applyParsedEvent(integration, payloadHash, parsed[0]);
    }
    return this.applyTrustedEvents(integration, payloadHash, parsed);
  }

  /**
   * Doğrulaması YAPILMIŞ (push imzası veya kendi API çağrımız) çok event'li
   * bir partiyi uygular. Bir event'in hatası diğerlerini durdurmaz; her hata
   * delivery audit'ine yazılır. Eşzamanlılık çakışması olduysa parti işlendikten
   * sonra 503 döner — sağlayıcı tekrar gönderir, işlenmiş event'ler
   * provider_event_id idempotency'si sayesinde tekrar uygulanmaz.
   */
  async applyTrustedEvents(
    integration: HotelIntegrationRow,
    payloadHash: string,
    parsed: ParsedEvent[],
  ): Promise<IngestResult> {
    const statuses: string[] = [];
    let retryNeeded = false;
    for (const item of parsed) {
      try {
        statuses.push(
          (await this.applyParsedEvent(integration, payloadHash, item)).status,
        );
      } catch (e) {
        if (e instanceof ServiceUnavailableException) retryNeeded = true;
        statuses.push('rejected');
      }
    }
    if (retryNeeded) {
      throw new ServiceUnavailableException({
        code: 'concurrent_update_retry',
        message: 'Eşzamanlı güncelleme — lütfen tekrar deneyin.',
      });
    }
    return { status: 'batch_processed', events: statuses };
  }

  private async applyParsedEvent(
    integration: HotelIntegrationRow,
    payloadHash: string,
    item: ParsedEvent,
  ): Promise<IngestResult> {
    if (!item.ok) {
      await this.logRejectedDelivery(
        integration,
        integration.provider,
        payloadHash,
        {
          signatureVerified: true,
          processingStatus: 'rejected_invalid_payload',
          errorCode: item.error.code,
          providerEventId: item.providerEventId ?? null,
          normalizedSnapshot: null,
        },
      );
      throw new BadRequestException('Geçersiz payload.');
    }
    const event = item.event;

    // Senaryo #12 — tenant çapraz saldırı koruması: event başka bir property'e
    // aitse (routing id doğru olsa bile) reddedilir, hiçbir domain yazımı yok.
    if (event.property_id !== integration.external_property_id) {
      await this.logRejectedDelivery(
        integration,
        integration.provider,
        payloadHash,
        {
          signatureVerified: true,
          processingStatus: 'rejected_invalid_payload',
          errorCode: 'property_id_mismatch',
          providerEventId: event.provider_event_id,
          normalizedSnapshot: safeSnapshot(event),
        },
      );
      throw new ForbiddenException('property_id bu entegrasyonla eşleşmiyor.');
    }

    return this.applyVerifiedEvent(integration, payloadHash, event);
  }

  /** Entegrasyonun güncel (+ süresi dolmamış eski) secret'ları. Değer loglanmaz. */
  async resolveSecrets(
    integration: Pick<
      HotelIntegrationRow,
      | 'environment'
      | 'secret_ref'
      | 'previous_secret_ref'
      | 'previous_secret_expires_at'
    >,
  ): Promise<ResolvedSecrets> {
    return resolverForEnvironment(
      integration.environment,
      this.supabase.db,
    ).resolve({
      secretRef: integration.secret_ref,
      previousSecretRef: integration.previous_secret_ref,
      previousSecretExpiresAt: integration.previous_secret_expires_at,
    });
  }

  /**
   * Doğrulanmış event'in domain'e uygulanması.
   *
   * Karar (state machine) burada, UYGULAMA katmanında verilir; ama yazımın
   * TAMAMI (delivery idempotency + reservation + contribution + delivery final
   * status) tek bir Postgres transaction'ında, `ingest_reservation_event`
   * RPC'si içinde gerçekleşir (bkz. migration 0013). Kararın dayandığı ön
   * koşul (`provider_updated_at` / rezervasyonun var olup olmaması) transaction
   * İÇİNDE yeniden doğrulanır; bayatlamışsa RPC 40001 fırlatır ve HİÇBİR kısmi
   * değişiklik kalmaz — sağlayıcının retry'ında taze durumla yeniden karar
   * verilir.
   *
   * TENANT BAĞI: `hotel_id` ve `provider` RPC'ye GÖNDERİLMEZ. RPC bu değerleri
   * `p_integration_id` ile kilitlediği `hotel_integrations` satırından KENDİSİ
   * türetir ve entegrasyonun `active` olduğunu transaction içinde doğrular.
   * Böylece bu servisteki olası bir programlama hatası (yanlış hotel_id
   * geçirmek) çapraz tenant kayıt üretemez.
   */
  private async applyVerifiedEvent(
    integration: HotelIntegrationRow,
    payloadHash: string,
    event: NormalizedReservationEvent,
  ): Promise<{ status: string }> {
    const reservation = await this.findReservation(
      integration.id,
      event.provider_reservation_id,
    );
    const contribution = reservation
      ? await this.findActiveContribution(reservation.id)
      : null;

    const decision = decideStateTransition(
      event,
      reservation
        ? {
            booking_status: reservation.booking_status,
            provider_updated_at: reservation.provider_updated_at,
          }
        : null,
      contribution
        ? {
            status: contribution.status,
            currency: contribution.currency,
            amount_minor: contribution.amount_minor,
          }
        : null,
    );

    const reservationPatch =
      decision.kind === 'reject' ? null : decision.reservationPatch;
    const contributionPatch =
      decision.kind === 'apply' ? decision.contributionPatch : null;
    const errorCode = decision.kind === 'apply' ? null : decision.errorCode;

    const rpcResult = (await this.supabase.db.rpc('ingest_reservation_event', {
      // hotel_id ve provider BİLEREK gönderilmiyor — RPC bunları integration
      // satırından kendisi türetir (çapraz tenant savunması).
      p_integration_id: integration.id,
      p_provider_event_id: event.provider_event_id,
      p_provider_reservation_id: event.provider_reservation_id,
      p_payload_hash: payloadHash,
      p_normalized_snapshot: safeSnapshot(event),
      p_delivery_status: decision.deliveryStatus,
      p_error_code: errorCode,
      // Optimistic concurrency temeli: kararı HANGİ duruma bakarak verdik.
      p_expected_provider_updated_at: reservation?.provider_updated_at ?? null,
      p_expected_reservation_exists: reservation !== null,
      p_reservation_patch: reservationPatch,
      p_contribution_patch: contributionPatch,
    })) as {
      data: { status?: string } | null;
      error: { code?: string; message: string } | null;
    };
    const { data, error } = rpcResult;

    if (error) {
      const code = error.code;
      if (code === PG_SERIALIZATION_FAILURE) {
        // Eşzamanlı bir event bizden önce durumu değiştirdi. Hiçbir kısmi
        // değişiklik yok. Sağlayıcı retry ettiğinde taze durumla yeniden
        // karar verilecek -> 409 (retryable).
        this.logger.warn(
          `Eszamanli event catismasi (hotel=${integration.hotel_id}, integration=${integration.id}) — retry bekleniyor.`,
        );
        throw new ServiceUnavailableException({
          code: 'concurrent_update_retry',
          message: 'Eşzamanlı güncelleme — lütfen tekrar deneyin.',
        });
      }
      this.logger.error(
        `Ingestion RPC hatasi (hotel=${integration.hotel_id}): ${error.message}`,
      );
      throw new BadRequestException('Event işlenemedi.');
    }

    return { status: data?.status ?? 'processed' };
  }

  private async findIntegration(
    provider: string,
    routingId: string,
  ): Promise<HotelIntegrationRow | null> {
    const { data, error } = await this.supabase.db
      .from('hotel_integrations')
      .select(HOTEL_INTEGRATION_COLUMNS)
      .eq('webhook_routing_id', routingId)
      .eq('provider', provider)
      .single();
    if (error || !data) return null;
    return data;
  }

  private async findReservation(
    integrationId: string,
    providerReservationId: string,
  ): Promise<ReservationRow | null> {
    const { data, error } = await this.supabase.db
      .from('reservations')
      .select('id, booking_status, provider_updated_at')
      .eq('integration_id', integrationId)
      .eq('provider_reservation_id', providerReservationId)
      .single();
    if (error || !data) return null;
    return data;
  }

  private async findActiveContribution(
    reservationId: string,
  ): Promise<ContributionRow | null> {
    const { data, error } = await this.supabase.db
      .from('contributions')
      .select('id, status, currency, amount_minor')
      .eq('reservation_id', reservationId)
      .neq('status', 'voided')
      .single();
    if (error || !data) return null;
    return data;
  }

  /**
   * İmza/parse aşamasında reddedilen istekler için audit kaydı.
   *
   * Bu kayıt BİLEREK domain transaction'ının DIŞINDADIR: reddedilen bir event
   * hiçbir reservation/contribution yazımı yapmaz, dolayısıyla atomiklik
   * gereksinimi yoktur — burada tek bir insert vardır ve tek başına atomiktir.
   */
  private async logRejectedDelivery(
    integration: HotelIntegrationRow,
    provider: string,
    payloadHash: string,
    fields: {
      signatureVerified: boolean;
      processingStatus: string;
      errorCode: string;
      providerEventId: string | null;
      normalizedSnapshot: Record<string, unknown> | null;
    },
  ): Promise<void> {
    const { error } = await this.supabase.db
      .from('integration_deliveries')
      .insert({
        hotel_id: integration.hotel_id,
        integration_id: integration.id,
        provider,
        provider_event_id: fields.providerEventId,
        payload_hash: payloadHash,
        signature_verified: fields.signatureVerified,
        processing_status: fields.processingStatus,
        error_code: fields.errorCode,
        normalized_snapshot: fields.normalizedSnapshot,
        processed_at: new Date().toISOString(),
      });
    if (error) {
      // Audit yazımı başarısız olsa bile isteği 401/400 ile reddetmeye devam
      // ederiz — audit hatası asla domain güvenliğini gevşetmemeli.
      this.logger.error(`Reddedilen delivery kaydedilemedi: ${error.message}`);
    }
  }
}
