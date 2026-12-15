/**
 * API'nin (Türkçe) ürettiği bilinen açıklama metinlerinin İngilizce karşılığı.
 * İngilizce panelde gösterilir; tanınmayan metin olduğu gibi döner.
 */
import type { Locale } from '../i18n/locale';

const RULES: [RegExp, (m: RegExpMatchArray) => string][] = [
  [/^Faktör ülkesi \((\w+)\) tesis ülkesiyle eşleşiyor; 3pmetrics birim ülkesi eksik olduğu için sağlayıcı geri düşme uyarısı verdi\.$/,
    (m) => `The factor country (${m[1]}) matches the property’s country; the partner issued a fallback warning because the 3pmetrics unit country is missing.`],
  [/^Faktör ülkesi \((\w+)\) tesis ülkesiyle eşleşiyor\.$/, (m) => `The factor country (${m[1]}) matches the property’s country.`],
  [/^Faktör (\w+) ülkesine ait, tesis ülkesi (\w+)\. Sonuç yalnız önizleme; 3pmetrics'te birimin ülkesi düzeltilmeli\.$/,
    (m) => `The factor belongs to ${m[1]}, but the property is in ${m[2]}. Preview only; the unit’s country must be corrected in 3pmetrics.`],
  [/^Faktör ülkeye bağlı değil\.$/, () => 'The factor does not depend on a country.'],
  [/^Tesis profilinde ülke kodu yok; 3pmetrics faktörü birimin ülkesine \((\w+)\) göre geri düşmeden eşledi\.$/,
    (m) => `The property profile has no country code; 3pmetrics matched the factor to the unit’s country (${m[1]}) without a fallback.`],
  [/^Tesis profilindeki ülke kodu geçersiz; faktörün ülkeye uygunluğu doğrulanamıyor\. Sonuç yalnız önizleme\.$/,
    () => 'The country code in the property profile is invalid; the factor cannot be confirmed for the country. Preview only.'],
  [/^3pmetrics birimin ülkesi için faktör bulamadı ve (.+) faktörüne geri düştü; tesis ülkesi profilde (yok|farklı)\. Sonuç yalnız önizleme\.$/,
    (m) => `3pmetrics found no factor for the unit’s country and fell back to the ${m[1] === 'ülkesi belirtilmemiş' ? 'unspecified-country' : m[1]} factor; the property country is ${m[2] === 'yok' ? 'missing from' : 'different in'} the profile. Preview only.`],
  [/^Faktörün ülkeye uygunluğu doğrulanamıyor\. Sonuç yalnız önizleme\.$/, () => 'The factor cannot be confirmed for the country. Preview only.'],
  [/^Tesis profilindeki ülke kodu geçersiz \(ISO 3166-1 alpha-2 olmalı, ör\. TR\)\.$/, () => 'The country code in the property profile is invalid (it must be ISO 3166-1 alpha-2, e.g. TR).'],
  [/^(\d+) kalemde faktör ülkesi doğrulanamadı; hesap önizleme olarak gösterilir, widget'a yayınlanmaz\.$/,
    (m) => `The factor country could not be confirmed for ${m[1]} item(s); the calculation is shown as a preview and is not published to the widget.`],
  [/^Doluluk %10’un altında; oda-gece sonucu çok yüksek görünebilir\.$/, () => 'Occupancy is below 10%; the per-room-night result may look very high.'],
  [/^Oda-gece emisyonu geniş kontrol aralığının dışında; kaynak verileri yeniden kontrol edin\.$/, () => 'Emissions per room-night are outside the wide check range; please re-check the source data.'],
  [/^Yıllıklandırılmış alan emisyon yoğunluğu çok yüksek; tüketim birimlerini kontrol edin\.$/, () => 'The annualised emissions intensity per area is very high; check the consumption units.'],
  [/^Yıllık kayıt aylık hesaba dahil edilmedi\.$/, () => 'Yearly record not included in the monthly calculation.'],
  [/^Gönderim sonucu belli değil; kaydı tekrar gönderin\.$/, () => 'The submission outcome is unknown; send the record again.'],
  [/^3pmetrics'te onay bekliyor\.$/, () => 'Awaiting approval at 3pmetrics.'],
  [/^Düzeltme 3pmetrics'te henüz onaylanmadı \(onaylı değer farklı\)\.$/, () => 'The correction has not been approved at 3pmetrics yet (the approved value differs).'],
  [/^Bazı kalemler için 3pmetrics faktörü uygulanamadı; varsayılan değerle fiyat üretilmez\.$/, () => 'The 3pmetrics factor could not be applied to some items; no price is produced from default values.'],
  [/^Dönemin hesaplanan emisyonu sıfır; fiyat üretilmez\.$/, () => 'The period’s calculated emissions are zero; no price is produced.'],
  [/^(\d{4}) için faktör paketi verilebilecek bir envanter yok .*$/, (m) => `There is no inventory for ${m[1]} that can provide a factor package (an inventory must be opened in 3pmetrics with “Include factors” enabled on the read key).`],
  [/^(\d{4}) için birden fazla envanter var \((.+)\); bağlantıda envanter seçilmeli\.$/, (m) => `There are several inventories for ${m[1]} (${m[2]}); an inventory must be selected on the connection.`],
  [/^Kapsam 1 \+ Kapsam 2 · WTT \(Kapsam 3 kat\. 3\) ve biyojenik CO₂ dahil değil$/, () => 'Scope 1 + Scope 2 · WTT (Scope 3 cat. 3) and biogenic CO₂ not included'],
];

export function serverText(text: string, locale: Locale): string {
  if (locale !== 'en') return text;
  for (const [re, fn] of RULES) {
    const m = text.match(re);
    if (m) return fn(m);
  }
  return text;
}

/** Hesap kapsamı etiketi (API: `coverage.label`). İngilizcede kapsamlardan yeniden kurulur. */
export function coverageLabel(
  coverage: { label: string; scopes_calculated?: number[]; wtt_scope3_cat3?: string } | null | undefined,
  locale: Locale,
): string {
  if (!coverage) return '';
  if (locale !== 'en') return coverage.label;
  const scopes = coverage.scopes_calculated ?? [];
  const scopeText = scopes.length ? scopes.map((s) => `Scope ${s}`).join(' + ') : 'No scope calculated';
  return coverage.wtt_scope3_cat3 === 'not_in_package'
    ? `${scopeText} · WTT (Scope 3 cat. 3) and biogenic CO₂ not included`
    : `${scopeText} · biogenic CO₂ not included`;
}
