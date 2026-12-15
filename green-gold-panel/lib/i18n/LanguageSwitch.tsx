'use client';

import { Suspense } from 'react';
import { usePathname, useSearchParams } from 'next/navigation';
import { switchLocalePath, type Locale } from './locale';
import { useLocale } from './client';

/**
 * TR / EN seçici. Aynı sayfanın diğer dildeki adresine gider (sorgu korunur).
 * `tone="dark"` koyu zeminler (ana sayfa üst şeridi) için.
 */
type SwitchProps = { tone?: 'light' | 'dark'; className?: string };

export function LanguageSwitch(props: SwitchProps) {
  // useSearchParams statik sayfalarda Suspense ister; yedek görünüm sorgusuz.
  return (
    <Suspense fallback={<Switch {...props} search="" />}>
      <WithSearch {...props} />
    </Suspense>
  );
}

function WithSearch(props: SwitchProps) {
  const search = useSearchParams()?.toString() ?? '';
  return <Switch {...props} search={search} />;
}

function Switch({ tone = 'light', className = '', search }: SwitchProps & { search: string }) {
  const locale = useLocale();
  const pathname = usePathname() ?? '/';
  const current = pathname + (search ? `?${search}` : '');
  const item = (target: Locale, label: string, full: string) => {
    const active = target === locale;
    const base = 'inline-flex min-w-[2.25rem] max-[479px]:min-w-[1.9rem] items-center justify-center rounded-full px-2.5 max-[479px]:px-2 py-1 text-xs font-semibold tracking-[0.06em] no-underline transition-colors';
    const on = tone === 'dark' ? 'bg-white text-[var(--ds-palette-pine-900,#0b393a)]' : 'bg-[var(--ds-palette-pine-700,#0f5b52)] text-white';
    const off = tone === 'dark' ? 'text-white/80 hover:text-white' : 'text-[var(--ds-color-text-muted,#5b6b66)] hover:text-[var(--ds-color-heading,#0b393a)]';
    return (
      // Tam sayfa yüklemesi: <html lang>, başlıklar ve sunucu bileşenleri yeni dilde yeniden çizilir.
      <a
        key={target}
        href={switchLocalePath(current, target)}
        hrefLang={target}
        lang={target}
        aria-current={active ? 'true' : undefined}
        aria-label={full}
        className={`${base} ${active ? on : off}`}
      >
        {label}
      </a>
    );
  };
  const border = tone === 'dark' ? 'border-white/25' : 'border-[var(--ds-color-border,#dfe6e2)]';
  return (
    <nav aria-label={locale === 'en' ? 'Language' : 'Dil'} className={`inline-flex items-center gap-0.5 rounded-full border ${border} p-0.5 ${className}`}>
      {item('tr', 'TR', 'Türkçe')}
      {item('en', 'EN', 'English')}
    </nav>
  );
}
