/**
 * API'nin (Türkçe) döndürdüğü hata ve açıklama metinlerinin İngilizce
 * karşılıkları. Yalnız /en panelinde kullanılır; Türkçe panelde metin aynen
 * döner. Tanınmayan bir hata İngilizce panelde genel bir iletiye çevrilir,
 * böylece İngilizce ekranda Türkçe hata görünmez.
 */
import type { Locale } from './locale';
import { serverText } from '../connecthub/server-text';

const EXACT: Record<string, string> = {
  // Bağlantı / oturum
  'API sunucusuna ulaşılamadı.': 'Could not reach the API server.',
  'Geçersiz veya süresi dolmuş token.': 'Your session is invalid or has expired. Please sign in again.',
  'Kullanıcı profili bulunamadı.': 'Your user profile could not be found.',
  'Beklenmeyen bir hata oluştu.': 'An unexpected error occurred.',
  'Demo hesabı salt okunurdur.': 'The demo account is read-only.',
  'Otel bulunamadı.': 'Hotel not found.',
  // Ayarlar
  'Otel adı boş olamaz.': 'The hotel name cannot be empty.',
  'logo_url yalnızca geçerli bir https URL olabilir.': 'The logo URL must be a valid https address.',
  'brand_color #RRGGBB biçiminde 6 haneli hex olmalı.': 'The brand colour must be a 6-digit hex value in #RRGGBB format.',
  'timezone geçerli bir IANA zaman dilimi olmalı (ör. Europe/Istanbul).': 'The time zone must be a valid IANA time zone (e.g. Europe/Istanbul).',
  'Tek hesap yöntemi seçin.': 'Choose a single calculation method.',
  'Hesaplanan fiyat elle değiştirilemez.': 'The calculated price cannot be changed manually.',
  'Belge arşivi dolu. Yeni kayıt için destek ekibiyle iletişime geçin.': 'The document archive is full. Contact support to add a new record.',
  'Katkı tutarını değiştirmek için karbon hesabını güncelleyin.': 'To change the contribution amount, update the carbon calculation.',
  'Ayarlar başka bir işlemde değişti. Sayfayı yenileyip tekrar deneyin.': 'The settings were changed elsewhere. Refresh the page and try again.',
  'Hesap bilgileri geçersiz.': 'The calculation details are invalid.',
  'Hesap bilgileri okunamadı.': 'The calculation details could not be read.',
  // Bölgesel hesap
  'Bu para birimi hesaplayıcıda desteklenmiyor.': 'This currency is not supported by the calculator.',
  'Bu konum ve otel sınıfı için katsayı bulunamadı.': 'No coefficient was found for this location and hotel class.',
  'Hesaplanan tutar desteklenen aralıkta değil.': 'The calculated amount is outside the supported range.',
  // Otele özgü hesap
  'Hesapta tanımsız alan var.': 'The calculation contains an unknown field.',
  'Metin alanları geçersiz.': 'Some text fields are invalid.',
  'Tüketim ve alanlar negatif olmayan sayılar olmalı.': 'Consumption and area values must be zero or greater.',
  'Hesap yöntemi ve ülke gerekli.': 'A calculation method and a country are required.',
  'Geçerli bir hesap dönemi girin.': 'Enter a valid calculation period.',
  'Dönem en fazla 366 gün olmalı ve gelecek tarih içermemeli.': 'The period can be at most 366 days long and cannot include future dates.',
  'Oda sayısı pozitif bir tam sayı olmalı.': 'The number of rooms must be a positive whole number.',
  'Dolu oda-gece pozitif bir tam sayı olmalı.': 'Occupied room-nights must be a positive whole number.',
  'Oda ve toplantı alanlarını toplam kapalı alana uygun girin.': 'Guest room and meeting areas must fit within the total indoor area.',
  'Tüketim hesabı şu an Türkiye için kullanılabilir.': 'Consumption-based calculation is currently available for Türkiye only.',
  'Elektrik bağlantı türünü seçin.': 'Select the grid connection type.',
  'Kullanılmayan tüketimlere 0 girin.': 'Enter 0 for any consumption you do not use.',
  'Diğer emisyonlar için kaynak belirtin.': 'Enter a source for the other emissions.',
  'Rapor miktarı, kapsamı, kurum ve referans gerekli.': 'The reported amount, scope, assessing organisation and reference are required.',
  'Hesaplanan emisyon olağan dışı. Dönem, tüketim ve dolu oda-gece verilerini kontrol edin.': 'The calculated emissions look unusual. Check the period, consumption and occupied room-night figures.',
  // 3pmetrics ölçümü
  'Bu dönem için 3pmetrics hesabınızda emisyon verisi bulunamadı. Verilerinizi 3pmetrics üzerinde girdikten sonra tekrar deneyin.': 'No emissions data was found in your 3pmetrics account for this period. Enter your data in 3pmetrics and try again.',
  'Bu dönem için 3pmetrics hesabınızda emisyon verisi bulunamadı.': 'No emissions data was found in your 3pmetrics account for this period.',
  '3pmetrics ölçümü kaydedilemedi.': 'The 3pmetrics measurement could not be saved.',
  'Ölçüm kimliği geçersiz.': 'The measurement ID is invalid.',
  'Ölçüm okunamadı.': 'The measurement could not be read.',
  'Ölçüm bulunamadı.': 'Measurement not found.',
  'Bu ölçümden oda-gece katsayısı türetilemedi; fiyata uygulanamaz.': 'No room-night coefficient could be derived from this measurement, so it cannot be applied to the price.',
  'Widget fiyatı güncellenemedi.': 'The widget price could not be updated.',
  'Dönem okunamadı.': 'The period could not be read.',
  'Bu ölçüm dönemin güncel hesabı değil (önceki sürüm); yayına alınamaz. Dönemi yeniden hesaplayıp güncel sonucu yayınlayın.': 'This measurement is not the current calculation for the period (it is an earlier version), so it cannot be published. Recalculate the period and publish the latest result.',
  'Bağlantı kimliği geçersiz.': 'The connection ID is invalid.',
  'Bağlantı kaldırılamadı.': 'The connection could not be removed.',
  'Aktif bağlantı bulunamadı.': 'No active connection was found.',
  'Bilinmeyen karbon sağlayıcısı.': 'Unknown carbon provider.',
  '3pmetrics hesabınız henüz GreenGold Stay paneline bağlanmadı. Bağlantı için destek ekibiyle iletişime geçin.': 'Your 3pmetrics account is not connected to the GreenGold Stay dashboard yet. Contact support to connect it.',
  '3pmetrics bağlantınız bu ortam için tanımlı değil. Destek ekibiyle iletişime geçin.': 'Your 3pmetrics connection is not set up for this environment. Contact support.',
  '3pmetrics bağlantınızın erişim anahtarı henüz tanımlanmadı. Destek ekibiyle iletişime geçin.': 'The access key for your 3pmetrics connection has not been set up yet. Contact support.',
  '3pmetrics erişim anahtarı reddedildi (geçersiz, iptal edilmiş veya bu ortam için değil). Destek ekibiyle iletişime geçin.': 'The 3pmetrics access key was rejected (it is invalid, revoked or not for this environment). Contact support.',
  '3pmetrics seçilen dönemi kabul etmedi. Tarihleri kontrol edin.': '3pmetrics did not accept the selected period. Check the dates.',
  '3pmetrics yanıtı beklenen biçimde değil; sonuç fiyata dönüştürülmedi.': 'The 3pmetrics response was not in the expected format, so the result was not converted into a price.',
  'Karbon ölçüm sağlayıcısına ulaşılamadı. Daha sonra tekrar deneyin.': 'Could not reach the carbon measurement provider. Please try again later.',
  'Karbon ölçüm kayıtları okunamadı.': 'The carbon measurement records could not be read.',
  'Sağlayıcı bağlantısı okunamadı.': 'The provider connection could not be read.',
  'Belge çok büyük.': 'The document is too large.',
  'Belge biçimi desteklenmiyor.': 'This document format is not supported.',
  'Belge 10 MB sınırını aşıyor.': 'The document exceeds the 10 MB limit.',
  // 3pmetrics veri girişi
  'Arama en az 2 karakter olmalı.': 'Searches need at least 2 characters.',
  'Gönderilen kayıtlar okunamadı.': 'The sent records could not be read.',
  'Seçilen birim 3pmetrics hesabınızda bulunamadı.': 'The selected unit was not found in your 3pmetrics account.',
  'Seçilen emisyon kaynağı bu birimde bulunamadı.': 'The selected emission source was not found for this unit.',
  'Kayıt hazırlanamadı.': 'The record could not be prepared.',
  'Yüklenecek dosya seçilmedi.': 'No file was selected for upload.',
  'Desteklenen biçimler: PDF, JPG, JPEG, PNG, DOC, DOCX, XLS, XLSX.': 'Supported formats: PDF, JPG, JPEG, PNG, DOC, DOCX, XLS, XLSX.',
  'Kayıt okunamadı.': 'The record could not be read.',
  'Kayıt kimliği geçersiz.': 'The record ID is invalid.',
  'Kayıt bulunamadı.': 'Record not found.',
  'Kayıt durumu güncellenemedi.': 'The record status could not be updated.',
  '3pmetrics kaydı kabul etmedi. Tarih, miktar ve seçenekleri kontrol edin.': '3pmetrics did not accept the record. Check the date, amount and options.',
  'Uçuş kaydında miktar gönderilmez.': 'Flight records do not include an amount.',
  'Uçuş kaydı için uçuş kodu/yolcu adı, kalkış ve varış havalimanı zorunlu.': 'Flight records need a flight number or passenger name plus departure and arrival airports.',
  'Kalkış ve varış havalimanı aynı olamaz.': 'The departure and arrival airports cannot be the same.',
  'Bu emisyon kaynağının veri biçimi panelde henüz desteklenmiyor; veriyi 3pmetrics üzerinden girin.': 'The dashboard does not support this emission source’s data format yet. Enter the data directly in 3pmetrics.',
  'Bu kaynak uçuş bilgisi almaz.': 'This source does not take flight details.',
  'Miktar sıfırdan büyük olmalı.': 'The amount must be greater than zero.',
  'Bu kaynak seçenek almaz.': 'This source does not take options.',
  'Seçilen seçenek bu kaynak için geçerli değil.': 'The selected option is not valid for this source.',
  'Tarih geçerli olmalı ve ileri bir tarih olamaz.': 'Enter a valid date that is not in the future.',
  'Gönderilen kayıt buradan silinemez; göndermeden önce onaylamalısınız.': 'Sent records cannot be deleted here, so you need to confirm before sending.',
  'date YYYY-MM-DD olmalı.': 'The date must be in YYYY-MM-DD format.',
  'value pozitif bir sayı olmalı (ör. 1250.50).': 'The value must be a positive number (e.g. 1250.50).',
  'Kalkış IATA kodu 3 harf olmalı.': 'The departure IATA code must be 3 letters.',
  'Varış IATA kodu 3 harf olmalı.': 'The arrival IATA code must be 3 letters.',
  'period_start YYYY-MM-DD biçiminde olmalı.': 'The period start must be in YYYY-MM-DD format.',
  'period_end YYYY-MM-DD biçiminde olmalı.': 'The period end must be in YYYY-MM-DD format.',
  'API anahtarı eksik veya geçersiz.': 'The API key is missing or invalid.',
  'Bu müşteri/birim için yetki yok.': 'There is no permission for this customer or unit.',
  'İlgili hesap için veri bulunamadı.': 'No data was found for this account.',
  'Sağlayıcı isteği doğrulamadı.': 'The provider could not validate the request.',
  // Fiyat politikası
  'Bu ölçüm ölçüm ortağının iç kullanım faktörleriyle hesaplandı; kullanım izni olmadan misafir fiyatına uygulanamaz.': 'This measurement was calculated with the measurement partner’s internal-use factors, so it cannot be applied to the guest price without permission.',
  'Bu ölçümde tesisin ülkesine uygunluğu doğrulanamayan faktör var; misafir fiyatına uygulanamaz.': 'This measurement includes a factor that could not be confirmed for the property’s country, so it cannot be applied to the guest price.',
  'Bu ölçüm Kapsam 1 ve 2 dışında (ya da kapsamı belirsiz) satır içeriyor; kullanım izni yalnız Kapsam 1 ve 2 için geçerli.': 'This measurement includes lines outside Scopes 1 and 2 (or with an unclear scope); the usage permission only covers Scopes 1 and 2.',
  // Oda-gece dağıtımı
  'Ölçümde toplam emisyon değeri yok.': 'The measurement has no total emissions value.',
  'Aynı döneme ait dolu oda-gece değeri yok; oda-gece katsayısı hesaplanamaz.': 'There is no occupied room-night figure for the same period, so the room-night coefficient cannot be calculated.',
  'Otel toplamı kapsamlı ölçüm için konaklama dağıtım oranı gerekli; dağıtım yöntemi netleşmeden bu sonuç fiyata dönüştürülmez.': 'A whole-hotel measurement needs an allocation ratio for stays; this result will not be converted into a price until the allocation method is settled.',
  'Hesaplanan oda-gece emisyonu desteklenen aralıkta değil. Dönem, kapsam ve dolu oda-gece verilerini kontrol edin.': 'The calculated emissions per room-night are outside the supported range. Check the period, scope and occupied room-night figures.',
  'Oda-gece emisyonu geniş kontrol aralığının dışında; ölçüm kapsamını ve dolu oda-gece verisini yeniden kontrol edin.': 'Emissions per room-night are outside the wide check range; re-check the measurement scope and occupied room-night figures.',
  // Widget
  'Widget anahtarı gerekli.': 'A widget key is required.',
  'Widget bulunamadı.': 'Widget not found.',
  'Widget aktif değil.': 'The widget is not active.',
  'Geçersiz widget anahtarı.': 'Invalid widget key.',
  // Hesap belgesi içerikleri (API'den gelen etiketler)
  'Elektrik': 'Electricity',
  'Doğalgaz': 'Natural gas',
  'Motorin': 'Diesel',
  'Diğer kaynaklar': 'Other sources',
  'Konaklama emisyonu (rapor)': 'Emissions allocated to stays (report)',
  'Otel emisyonu (rapor)': 'Hotel emissions (report)',
  'Beyan edilen rapor': 'Reported figure',
  'Girilen tüketimler': 'Entered consumption',
  'Kullanıcı tarafından beyan edilen rapor kapsamı': 'Report scope as declared by the user',
  'Girilen elektrik, doğalgaz, motorin ve ek emisyonlar; tam otel envanteri değildir.': 'Entered electricity, natural gas, diesel and additional emissions; this is not a full hotel inventory.',
  'ETKB 2023 — dağıtım bağlantısı': 'ETKB 2023 — distribution grid connection',
  'ETKB 2023 — iletim bağlantısı': 'ETKB 2023 — transmission grid connection',
  '3pmetrics GHG özeti (Kapsam 1-2-3) × konaklama alan payı ÷ dolu oda-gece': '3pmetrics GHG summary (Scopes 1-2-3) × share of area used for stays ÷ occupied room-nights',
  '3pmetrics hesabındaki tüm emisyon kaynakları (GHG Protokolü kapsamları). Konaklama payı alan oranıyla ayrılır.': 'All emission sources in the 3pmetrics account (GHG Protocol scopes). The share for stays is allocated by floor area.',
  'Konaklamaya ayrılmış emisyon / dolu oda-gece': 'Emissions allocated to stays ÷ occupied room-nights',
  'Otel toplamı x konaklama dağıtım oranı / dolu oda-gece': 'Hotel total × allocation ratio for stays ÷ occupied room-nights',
};

const RULES: [RegExp, (m: RegExpMatchArray) => string][] = [
  [/^Dolu oda-gece bu dönem için en fazla (\d+) olabilir\.$/, (m) => `Occupied room-nights for this period can be at most ${m[1]}.`],
  [/^(.+) boş olamaz\.$/, (m) => `${m[1]} cannot be empty.`],
  [/^(.+) HTML\/etiket içeremez .*$/, (m) => `${m[1]} cannot contain HTML or tags (“<” or “>”).`],
  [/^(.+) yalnızca geçerli origin'ler içerebilir .*$/, () => 'Allowed domains must be valid origins (https://host[:port], no wildcards).'],
  [/^Bu birim, kaynak ve tarih için (\S+) tarihinde zaten bir kayıt gönderilmiş\..*$/, (m) => `A record for this unit, source and date was already sent on ${m[1]}. Sent records cannot be deleted here; confirm if you still want to send it.`],
  [/^Kayıt 3pmetrics'e gönderildi \(no (\S+)\) ancak listenize işlenemedi\. Lütfen tekrar göndermeyin\.$/, (m) => `The record was sent to 3pmetrics (no. ${m[1]}) but could not be added to your list. Please do not send it again.`],
  [/^(.+) seçilmeli\.$/, (m) => `Select a value for ${m[1] === 'Seçenek' ? 'the option' : m[1]}.`],
  [/^3pmetrics yanıtı alınamadı \((.+)\); kayıt oluşmuş olabilir\.$/, () => 'No response was received from 3pmetrics; the record may already have been created.'],
  [/^3pmetrics'e ulaşılamadı: .*$/, () => 'Could not reach 3pmetrics.'],
  [/^Emisyon birimi tanınmadı .*$/, () => 'The emissions unit was not recognised; kgCO2e or tCO2e is expected.'],
  [/^Ölçüm kapsamı tanınmadı .*$/, () => 'The measurement scope was not recognised; it must state whether it covers the whole hotel or only stays.'],
  [/^(.+) karbon ölçüm sağlayıcısı bu ortam için yapılandırılmadı\.$/, (m) => `The ${m[1]} carbon measurement provider is not configured for this environment.`],
  [/^Geçersiz tarih formatı: .*$/, () => 'Invalid date format (YYYY-MM-DD expected).'],
  [/^Geçersiz aralık: .*$/, () => 'Invalid date range.'],
];

const TURKISH = /[çğıöşüÇĞİÖŞÜ]/;

/** API'den gelen bilinen metni çevirir; tanınmazsa olduğu gibi döner. */
export function apiText(text: string, locale: Locale): string {
  if (locale !== 'en' || !text) return text;
  const exact = EXACT[text.trim()];
  if (exact) return exact;
  const viaServer = serverText(text, locale);
  if (viaServer !== text) return viaServer;
  for (const [re, fn] of RULES) {
    const m = text.match(re);
    if (m) return fn(m);
  }
  return text;
}

/**
 * Kullanıcıya gösterilecek API hatası. İngilizce panelde tanınmayan Türkçe
 * hata genel bir İngilizce iletiye çevrilir.
 */
export function apiErrorText(text: string | null | undefined, locale: Locale): string {
  if (!text) return '';
  const out = apiText(text, locale);
  if (locale === 'en' && TURKISH.test(out)) {
    return 'The request could not be completed. Please check your entries and try again.';
  }
  return out;
}
