'use client';
import type { ReactNode } from 'react';
import { AppFrame, StatusPill, type NavGroup } from '../ui';
import { IconBuilding, IconGrid } from './icons';
import { SignOutControl } from './SignOutControl';
import styles from './panel.module.css';
import { useLocale } from '@/lib/i18n/client';
import { tx, type Locale } from '@/lib/i18n/locale';
import { LanguageSwitch } from '@/lib/i18n/LanguageSwitch';

/**
 * Platform yöneticisi (Green Gold ekibi) çerçevesi. Otel paneli menüsünden
 * AYRIDIR: platform yöneticisi bir otele bağlı değildir. "Otel paneli"
 * bağlantısı yalnız hesabın ayrıca bir otel profili varsa işe yarar.
 */
export function platformNav(locale: Locale): NavGroup[] {
  const t = (tr: string, en: string) => tx(locale, tr, en);
  return [
    {
      title: t('Green Gold yönetimi', 'Green Gold admin'),
      items: [
        { key: 'admin-hotels', label: t('Oteller', 'Hotels'), href: '/yonetim/oteller', icon: <IconBuilding /> },
      ],
    },
    {
      items: [{ key: 'overview', label: t('Otel paneli', 'Hotel dashboard'), href: '/', icon: <IconGrid /> }],
    },
  ];
}

export function PlatformAdminFrame({ title, children }: { title?: ReactNode; children: ReactNode }) {
  const locale = useLocale();
  const t = (tr: string, en: string) => tx(locale, tr, en);
  return (
    <AppFrame
      groups={platformNav(locale)}
      activeKey="admin-hotels"
      homeHref="/yonetim/oteller"
      hotelName="Green Gold"
      hotelMeta={t('Platform yönetimi', 'Platform admin')}
      title={title}
      topbar={
        <>
          <span className={styles.hideXs}>
            <StatusPill tone="info">{t('Platform yöneticisi', 'Platform administrator')}</StatusPill>
          </span>
          <LanguageSwitch />
          <SignOutControl variant="top" />
        </>
      }
      footer={<SignOutControl variant="side" />}
    >
      {children}
    </AppFrame>
  );
}
