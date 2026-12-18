/**
 * `create-hotelrunner-code` operatör script'inin SAF çekirdeği — birim test edilir.
 *
 * Bir otele HotelRunner Store aktivasyon kodu (GG-XXXX-XXXX) verir. Otel kodu
 * HotelRunner Store'da Green Gold'u etkinleştirirken girer; HotelRunner kodu
 * bize sorar ve tesisin kimlik bilgilerini gönderir (bkz.
 * src/integrations/hotelrunner/hotelrunner-store.service.ts).
 *
 * Kural: otel + ortam başına tek geçerli kod (migration 0022'deki kısmi
 * benzersiz indeksle aynı). Geçerli kod varsa YENİSİ ÜRETİLMEZ, mevcut kod
 * gösterilir; değiştirmek için önce `--revoke`.
 */
import { generateStoreCode } from '../../integrations/hotelrunner/store-code';
import { CoreError, invalidInput } from './errors';

export const CODE_ENVIRONMENTS = ['sandbox', 'production'] as const;
export type CodeEnvironment = (typeof CODE_ENVIRONMENTS)[number];

export interface RawCodeInput {
  hotelKey?: string;
  environment?: string;
  contactEmail?: string;
  productCode?: string;
  expiresDays?: string;
  revoke?: boolean;
}

export interface CodeInput {
  hotelKey: string;
  environment: CodeEnvironment;
  contactEmail: string | null;
  productCode: string;
  expiresDays: number | null;
  revoke: boolean;
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function validateCodeInput(raw: RawCodeInput): CodeInput {
  const hotelKey = (raw.hotelKey ?? '').trim();
  if (!hotelKey) throw invalidInput('--hotel-key zorunludur.');

  const environment = (raw.environment ?? 'sandbox').trim();
  if (!CODE_ENVIRONMENTS.includes(environment as CodeEnvironment)) {
    throw invalidInput(
      `--environment şunlardan biri olmalı: ${CODE_ENVIRONMENTS.join(', ')}`,
    );
  }

  const email = (raw.contactEmail ?? '').trim();
  if (email && (!EMAIL_RE.test(email) || email.length > 320)) {
    throw invalidInput('--contact-email geçerli bir e-posta adresi olmalı.');
  }

  const productCode = (raw.productCode ?? 'GREENGOLD').trim();
  if (!productCode || productCode.length > 200) {
    throw invalidInput('--product-code 1-200 karakter olmalı.');
  }

  let expiresDays: number | null = null;
  if (raw.expiresDays !== undefined && raw.expiresDays !== '') {
    const n = Number(raw.expiresDays);
    if (!Number.isInteger(n) || n < 1 || n > 365) {
      throw invalidInput('--expires-days 1-365 arası tam sayı olmalı.');
    }
    expiresDays = n;
  }

  return {
    hotelKey,
    environment: environment as CodeEnvironment,
    contactEmail: email || null,
    productCode,
    expiresDays,
    revoke: raw.revoke === true,
  };
}

export interface HotelRef {
  id: string;
  name: string;
}

export interface LiveCode {
  id: string;
  code: string;
  status: string;
  hrId: string | null;
}

export interface CodeDeps {
  findHotelByExactKey(key: string): Promise<HotelRef | null>;
  findLiveCode(hotelId: string, environment: string): Promise<LiveCode | null>;
  insertCode(row: {
    hotel_id: string;
    code: string;
    environment: string;
    product_code: string;
    contact_email: string | null;
    expires_at: string | null;
  }): Promise<{ inserted: boolean }>;
  revokeCode(id: string): Promise<void>;
}

export type CodeResult =
  | { kind: 'existing'; hotel: HotelRef; code: LiveCode }
  | { kind: 'created'; hotel: HotelRef; code: string; expiresAt: string | null }
  | { kind: 'revoked'; hotel: HotelRef; code: LiveCode }
  | { kind: 'nothing_to_revoke'; hotel: HotelRef };

export async function runCreateHotelRunnerCode(
  input: CodeInput,
  deps: CodeDeps,
  opts: { dryRun: boolean; now?: Date; generate?: () => string } = {
    dryRun: false,
  },
): Promise<CodeResult> {
  const hotel = await deps.findHotelByExactKey(input.hotelKey);
  if (!hotel) {
    throw new CoreError(
      'not_found',
      'hotel_not_found',
      `Otel bulunamadı (EXACT eşleşme, public_widget_key veya hotel_code): ${input.hotelKey}`,
    );
  }
  const live = await deps.findLiveCode(hotel.id, input.environment);

  if (input.revoke) {
    if (!live) return { kind: 'nothing_to_revoke', hotel };
    if (!opts.dryRun) await deps.revokeCode(live.id);
    return { kind: 'revoked', hotel, code: live };
  }

  if (live) return { kind: 'existing', hotel, code: live };

  const now = opts.now ?? new Date();
  const expiresAt =
    input.expiresDays === null
      ? null
      : new Date(now.getTime() + input.expiresDays * 86_400_000).toISOString();
  const generate = opts.generate ?? (() => generateStoreCode());

  // Kod çakışması (çok düşük olasılık) -> yeni kodla birkaç kez dene.
  for (let attempt = 0; attempt < 5; attempt++) {
    const code = generate();
    if (opts.dryRun) return { kind: 'created', hotel, code, expiresAt };
    const { inserted } = await deps.insertCode({
      hotel_id: hotel.id,
      code,
      environment: input.environment,
      product_code: input.productCode,
      contact_email: input.contactEmail,
      expires_at: expiresAt,
    });
    if (inserted) return { kind: 'created', hotel, code, expiresAt };
  }
  throw new Error('Benzersiz kod üretilemedi; tekrar deneyin.');
}
