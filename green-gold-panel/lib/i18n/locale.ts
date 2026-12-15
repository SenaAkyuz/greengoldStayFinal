/**
 * Dil (TR/EN) — ortak, sunucu/istemci bağımsız yardımcılar.
 *
 * Adres düzeni: Türkçe varsayılan ve öneksiz (`/raporlar`), İngilizce `/en`
 * önekli (`/en/raporlar`). Proxy `/en/...` isteğini öneksiz rotaya içeriden
 * yeniden yazar ve dili `x-gg-locale` başlığıyla taşır; rota klasörleri
 * tek kopyadır.
 */
export type Locale = 'tr' | 'en';

export const DEFAULT_LOCALE: Locale = 'tr';
export const LOCALE_HEADER = 'x-gg-locale';
const EN_PREFIX = '/en';

export function isLocale(value: unknown): value is Locale {
  return value === 'tr' || value === 'en';
}

/** `/en/raporlar` → { locale: 'en', path: '/raporlar' }; `/raporlar` → tr. */
export function splitLocale(pathname: string): { locale: Locale; path: string } {
  if (pathname === EN_PREFIX) return { locale: 'en', path: '/' };
  if (pathname.startsWith(EN_PREFIX + '/')) {
    return { locale: 'en', path: pathname.slice(EN_PREFIX.length) || '/' };
  }
  return { locale: 'tr', path: pathname || '/' };
}

/**
 * Uygulama içi adresi dile göre öneklendirir. Dış adresler (http:, mailto:),
 * yalnız çapa (#…) ve zaten öneki olan adresler olduğu gibi döner.
 */
export function localizePath(href: string, locale: Locale): string {
  if (locale !== 'en' || !href.startsWith('/') || href.startsWith('//')) return href;
  const { locale: already } = splitLocale(href.split(/[?#]/)[0]);
  if (already === 'en') return href;
  if (href === '/') return EN_PREFIX;
  if (href.startsWith('/?') || href.startsWith('/#')) return EN_PREFIX + href.slice(1);
  return EN_PREFIX + href;
}

/** Aynı sayfanın diğer dildeki adresi (sorgu ve çapa korunur). */
export function switchLocalePath(currentHref: string, target: Locale): string {
  const [pathAndQuery, hash = ''] = currentHref.split('#');
  const [pathname, query = ''] = pathAndQuery.split('?');
  const { path } = splitLocale(pathname);
  const base = target === 'en' ? localizePath(path, 'en') : path;
  return base + (query ? `?${query}` : '') + (hash ? `#${hash}` : '');
}

/** İki dilli metin: `tx(loc, 'Genel bakış', 'Overview')`. */
export function tx<T>(locale: Locale, tr: T, en: T): T {
  return locale === 'en' ? en : tr;
}

/** Intl biçimlendirme yerel ayarı. */
export function intlLocale(locale: Locale): string {
  return locale === 'en' ? 'en-GB' : 'tr-TR';
}
