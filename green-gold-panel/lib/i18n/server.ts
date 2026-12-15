import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { DEFAULT_LOCALE, LOCALE_HEADER, isLocale, localizePath, type Locale } from './locale';

/** İsteğin dili (proxy'nin koyduğu başlıktan; yoksa Türkçe). */
export async function getLocale(): Promise<Locale> {
  try {
    const value = (await headers()).get(LOCALE_HEADER);
    return isLocale(value) ? value : DEFAULT_LOCALE;
  } catch {
    // İstek bağlamı dışı (ör. derleme sırasında statik üretim).
    return DEFAULT_LOCALE;
  }
}

/** Dili koruyarak yönlendirir. */
export async function localizedRedirect(href: string): Promise<never> {
  redirect(localizePath(href, await getLocale()));
}
