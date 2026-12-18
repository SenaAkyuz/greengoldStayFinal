/**
 * Çekirdeklerin (otel oluşturma/aktivasyon, HotelRunner kodu) beklenen hata
 * türleri. CLI script'leri yalnız `message`'ı basar; API bunları HTTP durum
 * koduna ve panelin çevirebileceği sabit bir `code`'a çevirir.
 *
 * `message` kişisel veri içerebilir (ör. çakışan e-postanın bağlı olduğu otel
 * adı) — yalnız yetkili operatöre döner, denetim kaydına/loga YAZILMAZ.
 */
export type CoreErrorKind =
  'invalid_input' | 'conflict' | 'not_found' | 'rejected';

export class CoreError extends Error {
  constructor(
    readonly kind: CoreErrorKind,
    readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = 'CoreError';
  }
}

export const invalidInput = (message: string) =>
  new CoreError('invalid_input', 'invalid_input', message);
