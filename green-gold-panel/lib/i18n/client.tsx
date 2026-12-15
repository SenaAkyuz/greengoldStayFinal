'use client';

import { createContext, useContext } from 'react';
import { usePathname } from 'next/navigation';
import { DEFAULT_LOCALE, localizePath, splitLocale, type Locale } from './locale';

const LocaleContext = createContext<Locale>(DEFAULT_LOCALE);

export function LocaleProvider({ locale, children }: { locale: Locale; children: React.ReactNode }) {
  return <LocaleContext.Provider value={locale}>{children}</LocaleContext.Provider>;
}

/**
 * Geçerli dil. Adresten okunur: kök yerleşim istemci içi gezinmede yeniden
 * çizilmediği için sağlayıcıdaki değer eski dilde kalabilir.
 */
export function useLocale(): Locale {
  const fromServer = useContext(LocaleContext);
  const pathname = usePathname();
  return pathname ? splitLocale(pathname).locale : fromServer;
}

/** Dil öneki olmadan geçerli yol (menüde etkin bağlantı için). */
export function useRoutePathname(): string {
  return splitLocale(usePathname() ?? '/').path;
}

/** Uygulama içi adresi geçerli dile göre öneklendirir. */
export function useLocalizedHref() {
  const locale = useLocale();
  return (href: string) => localizePath(href, locale);
}
