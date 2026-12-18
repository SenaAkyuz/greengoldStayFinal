import {
  BadGatewayException,
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { timingSafeEqual } from 'crypto';
import { SupabaseService } from '../../supabase/supabase.service';
import { HotelRunnerApiError, HotelRunnerClient } from './hotelrunner.client';
import {
  MIN_STORE_KEY_LEN,
  normalizeStoreCode,
  storeSecretRefFor,
} from './store-code';

export {
  generateStoreCode,
  normalizeStoreCode,
  storeSecretRefFor,
  STORE_CODE_RE,
} from './store-code';

/**
 * HotelRunner Store aktivasyonu — "3rd Party Account Verification" akışı.
 * https://developers.hotelrunner.com/3rd-party-account-verification
 *
 *  1. Green Gold otele okunur bir kod verir (GG-XXXX-XXXX; CLI:
 *     `npm run create-hotelrunner-code`). Otel kodu panelde, Entegrasyon
 *     sayfasında görür.
 *  2. Otel HotelRunner Store'da Green Gold'u etkinleştirirken kodu girer.
 *  3. HotelRunner `GET …/eligibility?uid=<kod>&campaign_code=<plan>` ile
 *     kodu bize sorar → `{ property_name, campaign_code, uid, eligible, contact_email }`.
 *  4. Uygunsa HotelRunner `POST …/credentials` ile tesisin `hr_id` + `token`'ını
 *     gönderir. Token HotelRunner API'sinde doğrulanır (1 istek), Vault'a
 *     yazılır, `hotelrunner_store_activate()` entegrasyonu tek transaction'da
 *     açar → `{ status: 'ok' }`.
 *  5. Yenilemede HotelRunner aynı kodu yine sorar (adım 3); kod etkin kaldıkça
 *     uygun döner.
 *
 * GÜVENLİK
 *  - Dokümanda HotelRunner'ın bu çağrılarda kimlik doğrulaması yok. Bu yüzden
 *    uçlar paylaşılan bir anahtarla korunur: `HOTELRUNNER_STORE_KEY` (en az 32
 *    karakter). Tanımlı değilse uçlar KAPALIDIR (404). Anahtar başlıkta
 *    (`Authorization: Bearer`, `x-greengold-store-key`) ya da HotelRunner
 *    başlık ekleyemiyorsa adres yolunda (`/store/<anahtar>/…`) gelir.
 *  - Token yanıtlara, loglara ve veritabanı tablolarına YAZILMAZ; yalnız Vault.
 *  - `HOTELRUNNER_STORE_CAMPAIGN_CODES` (virgüllü liste) tanımlıysa yalnız
 *    bu plan kodları kabul edilir.
 */

function constantTimeEqual(a: string, b: string): boolean {
  const ab = Buffer.from(a, 'utf8');
  const bb = Buffer.from(b, 'utf8');
  return ab.length === bb.length && timingSafeEqual(ab, bb);
}

/** Başlıktaki ya da yoldaki anahtarı alır. */
export function presentedStoreKey(
  headers: Record<string, string | string[] | undefined>,
  pathKey?: string,
): string | null {
  if (pathKey) return pathKey;
  const custom = headers['x-greengold-store-key'];
  if (typeof custom === 'string' && custom) return custom;
  const auth = headers['authorization'];
  if (typeof auth === 'string' && auth.startsWith('Bearer ')) {
    return auth.slice('Bearer '.length).trim() || null;
  }
  return null;
}

const MAX_FIELD_LEN = 200;

function text(value: unknown, max = MAX_FIELD_LEN): string | null {
  if (typeof value === 'number' && Number.isFinite(value))
    value = String(value);
  if (typeof value !== 'string') return null;
  const s = value.trim();
  return s && s.length <= max ? s : null;
}

export interface EligibilityResponse {
  property_name: string | null;
  campaign_code: string | null;
  uid: string | null;
  eligible: 0 | 1;
  contact_email: string | null;
}

interface ActivationRow {
  id: string;
  hotel_id: string;
  code: string;
  status: 'issued' | 'activated' | 'revoked';
  expires_at: string | null;
  contact_email: string | null;
  hr_id: string | null;
  integration_id: string | null;
}

const ACTIVATION_COLUMNS =
  'id, hotel_id, code, status, expires_at, contact_email, hr_id, integration_id';

export type HotelRunnerClientFactory = (creds: {
  token: string;
  hrId: string;
}) => Pick<HotelRunnerClient, 'listRooms'>;

@Injectable()
export class HotelRunnerStoreService {
  private readonly logger = new Logger(HotelRunnerStoreService.name);
  private clientFactory: HotelRunnerClientFactory = (creds) =>
    new HotelRunnerClient(creds);

  constructor(private readonly supabase: SupabaseService) {}

  /** Testler için: HotelRunner API çağrısını taklit et. */
  useClientFactory(factory: HotelRunnerClientFactory): void {
    this.clientFactory = factory;
  }

  /**
   * Anahtar yoksa ya da tutmuyorsa 404 — uçların varlığını sızdırmaz.
   */
  authorize(presented: string | null): void {
    const expected = process.env.HOTELRUNNER_STORE_KEY?.trim();
    if (
      !expected ||
      expected.length < MIN_STORE_KEY_LEN ||
      !presented ||
      !constantTimeEqual(presented, expected)
    ) {
      throw new NotFoundException();
    }
  }

  private campaignAllowed(campaignCode: string | null): boolean {
    const list = (process.env.HOTELRUNNER_STORE_CAMPAIGN_CODES ?? '')
      .split(',')
      .map((c) => c.trim())
      .filter(Boolean);
    if (list.length === 0) return true;
    return campaignCode !== null && list.includes(campaignCode);
  }

  private async findActivation(code: string): Promise<ActivationRow | null> {
    const { data, error } = await this.supabase.db
      .from('hotelrunner_store_activations')
      .select(ACTIVATION_COLUMNS)
      .eq('code', code)
      .maybeSingle();
    if (error) {
      throw new ServiceUnavailableException({
        code: 'activation_lookup_failed',
        message: 'Aktivasyon kodu okunamadı.',
      });
    }
    const row: ActivationRow | null = data ?? null;
    return row;
  }

  private async integrationSuspended(id: string | null): Promise<boolean> {
    if (!id) return false;
    const { data } = await this.supabase.db
      .from('hotel_integrations')
      .select('status')
      .eq('id', id)
      .maybeSingle();
    return (data as { status?: string } | null)?.status === 'suspended';
  }

  private static usable(row: ActivationRow, now: Date): boolean {
    if (row.status === 'revoked') return false;
    if (row.expires_at && Date.parse(row.expires_at) <= now.getTime()) {
      return false;
    }
    return true;
  }

  async eligibility(
    query: Record<string, unknown>,
    now = new Date(),
  ): Promise<EligibilityResponse> {
    const uidRaw = text(query.uid);
    const campaignCode = text(query.campaign_code);
    const code = normalizeStoreCode(uidRaw);
    const notEligible: EligibilityResponse = {
      property_name: null,
      campaign_code: campaignCode,
      uid: uidRaw,
      eligible: 0,
      contact_email: null,
    };
    if (!code || !this.campaignAllowed(campaignCode)) return notEligible;

    const row = await this.findActivation(code);
    if (!row) return notEligible;

    const { data: hotel } = await this.supabase.db
      .from('hotels')
      .select('name')
      .eq('id', row.hotel_id)
      .maybeSingle();

    const eligible =
      HotelRunnerStoreService.usable(row, now) &&
      !(await this.integrationSuspended(row.integration_id));

    // Operasyon için: HotelRunner'ın kodu en son ne zaman sorduğu.
    await this.supabase.db
      .from('hotelrunner_store_activations')
      .update({ last_checked_at: now.toISOString() })
      .eq('id', row.id);

    return {
      property_name: (hotel as { name?: string } | null)?.name ?? null,
      campaign_code: campaignCode,
      uid: row.code,
      eligible: eligible ? 1 : 0,
      contact_email: row.contact_email,
    };
  }

  async receiveCredentials(
    input: Record<string, unknown>,
    now = new Date(),
  ): Promise<{ status: 'ok' }> {
    const code = normalizeStoreCode(text(input.uid));
    const hrId = text(input.hr_id);
    const token = text(input.token, 512);
    const campaignCode = text(input.campaign_code);
    if (!code || !hrId || !token || token.length < 8) {
      throw new BadRequestException({
        status: 'invalid_request',
        message: 'uid, hr_id ve token zorunlu.',
      });
    }
    if (!this.campaignAllowed(campaignCode)) {
      throw new ForbiddenException({ status: 'campaign_not_allowed' });
    }
    let permissions: unknown = input.permissions ?? null;
    if (typeof permissions === 'string') {
      const raw = permissions;
      try {
        permissions = JSON.parse(raw);
      } catch {
        permissions = { raw: raw.slice(0, 500) };
      }
    }

    // Ön kontrol (kilitsiz): geçersiz kod için token'ı hiç doğrulamayız/saklamayız.
    const row = await this.findActivation(code);
    if (!row) throw new NotFoundException({ status: 'not_found' });
    if (!HotelRunnerStoreService.usable(row, now)) {
      throw new ForbiddenException({ status: 'not_eligible' });
    }
    if (row.hr_id && row.hr_id !== hrId) {
      throw new ConflictException({ status: 'hr_id_mismatch' });
    }

    // Çalışmayan anahtar saklanmaz (otelin günlük kotasından 1 istek).
    try {
      await this.clientFactory({ token, hrId }).listRooms();
    } catch (e) {
      if (
        e instanceof HotelRunnerApiError &&
        (e.status === 401 || e.status === 403 || e.status === 404)
      ) {
        throw new BadRequestException({ status: 'invalid_token' });
      }
      this.logger.warn(
        `HotelRunner token doğrulaması yapılamadı (aktivasyon ${row.id}).`,
      );
      throw new BadGatewayException({ status: 'hotelrunner_unreachable' });
    }

    const secretRef = storeSecretRefFor(row.id);
    const { error: vaultError } = await this.supabase.db.rpc(
      'integration_secret_set',
      { p_ref: secretRef, p_secret: token },
    );
    if (vaultError) {
      this.logger.error(
        `Store token'ı Vault'a yazılamadı (aktivasyon ${row.id}).`,
      );
      throw new ServiceUnavailableException({ status: 'secret_store_failed' });
    }

    const { data, error } = (await this.supabase.db.rpc(
      'hotelrunner_store_activate',
      {
        p_code: code,
        p_hr_id: hrId,
        p_campaign_code: campaignCode,
        p_permissions: permissions,
        p_secret_ref: secretRef,
      },
    )) as { data: unknown; error: { message: string } | null };
    if (error) {
      this.logger.error(
        `Store aktivasyonu yazılamadı (aktivasyon ${row.id}): ${error.message}`,
      );
      throw new ServiceUnavailableException({ status: 'activation_failed' });
    }
    const status = (data as { status?: string } | null)?.status;
    switch (status) {
      case 'activated':
        this.logger.log(
          `HotelRunner Store aktivasyonu tamam (aktivasyon ${row.id}).`,
        );
        return { status: 'ok' };
      case 'not_found':
        throw new NotFoundException({ status: 'not_found' });
      case 'not_eligible':
        throw new ForbiddenException({ status: 'not_eligible' });
      case 'hr_id_mismatch':
      case 'hr_id_in_use':
        throw new ConflictException({ status });
      default:
        throw new ServiceUnavailableException({ status: 'activation_failed' });
    }
  }
}
