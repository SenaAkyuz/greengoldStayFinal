/**
 * HotelRunner Store aktivasyon kodu yardımcıları (saf; Nest bağımlılığı yok —
 * operatör script'i de kullanır).
 */
import { randomInt } from 'crypto';

export const STORE_CODE_RE = /^GG-[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}$/;
/** Karışan karakterler (0/O, 1/I) yok — telefonda/elle okunabilir. */
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
/** HOTELRUNNER_STORE_KEY en az bu uzunlukta olmalı; kısa anahtarla uçlar kapalı. */
export const MIN_STORE_KEY_LEN = 32;

/** Kriptografik rastgele, okunur aktivasyon kodu: GG-XXXX-XXXX. */
export function generateStoreCode(
  pick: (max: number) => number = (max) => randomInt(max),
): string {
  const part = () =>
    Array.from(
      { length: 4 },
      () => CODE_ALPHABET[pick(CODE_ALPHABET.length)],
    ).join('');
  return `GG-${part()}-${part()}`;
}

/** Elle girilen kodu normalleştirir (boşluk, küçük harf, tiresiz yazım). */
export function normalizeStoreCode(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const compact = raw.toUpperCase().replace(/[\s-]/g, '');
  if (!/^GG[A-Z0-9]{8}$/.test(compact)) return null;
  const code = `GG-${compact.slice(2, 6)}-${compact.slice(6, 10)}`;
  return STORE_CODE_RE.test(code) ? code : null;
}

/** Aktivasyon başına sabit Vault referansı (yeniden gönderim aynı kaydı günceller). */
export function storeSecretRefFor(activationId: string): string {
  const hex = activationId.replace(/-/g, '').toUpperCase().slice(0, 20);
  return `HR_STORE_${hex}`;
}
