'use client';
import type { ReactNode } from 'react';
import { AppFrame, StatusPill, type NavGroup } from '../ui';
import {
  IconAward, IconBuilding, IconCalendar, IconCard, IconCode, IconDoc,
  IconEye, IconFunnel, IconGauge, IconGear, IconGrid, IconLeaf,
} from './icons';
import { SignOutControl } from './SignOutControl';
import styles from './panel.module.css';
import { useLocale } from '@/lib/i18n/client';
import { tx, type Locale } from '@/lib/i18n/locale';
import { LanguageSwitch } from '@/lib/i18n/LanguageSwitch';

/**
 * Gerçek otel paneli çerçevesi (yeni tasarım). Menü öğeleri ve davranışlar
 * eski AppShell ile aynıydı (G2 sonrası AppShell kaldırıldı): aynı adresler, Faz 2 alanları "Yakında", demo
 * kullanıcıya "salt okunur" göstergesi + temsili veri şeridi, "Hesap
 * değiştir" ve "Güvenli çıkış" (signOut). Yeni öğe: Tesis profili.
 *
 * Geçiş: D aşamasında yalnız Genel bakış ve Tesis profili bu çerçevede;
 * G aşamasında tüm sayfalar bu çerçeveye geçti.
 * E aşamasında "Karbon ölçümü" (/karbon-olcumu) eklendi.
 */
export function liveNav(locale: Locale): NavGroup[] {
  const t = (tr: string, en: string) => tx(locale, tr, en);
  return [
  { items: [{ key: 'overview', label: t('Genel bakış', 'Overview'), href: '/', icon: <IconGrid /> }] },
  {
    title: t('Karbon', 'Carbon'),
    items: [
      { key: 'measurement', label: t('Karbon ölçümü', 'Carbon measurement'), href: '/karbon-olcumu', icon: <IconGauge /> },
      { key: 'carbon', label: t('Karbon etkisi', 'Carbon impact'), href: '/karbon', icon: <IconLeaf /> },
    ],
  },
  {
    title: t('Misafir ve raporlar', 'Guests and reports'),
    items: [
      { key: 'guest-preview', label: t('Misafir önizleme', 'Guest preview'), href: '/misafir-onizleme', icon: <IconEye /> },
      { key: 'funnel', label: t('Dönüşüm', 'Conversion'), href: '/funnel', icon: <IconFunnel /> },
      { key: 'reports', label: t('Raporlar', 'Reports'), href: '/raporlar', icon: <IconDoc /> },
    ],
  },
  {
    title: t('Rezervasyon (Faz 2)', 'Bookings (Phase 2)'),
    items: [
      { key: 'reservations', label: t('Rezervasyonlar', 'Bookings'), href: '/rezervasyonlar', icon: <IconCalendar />, soon: true },
      { key: 'payments', label: t('Tahsilatlar', 'Payments'), href: '/tahsilatlar', icon: <IconCard />, soon: true },
      { key: 'certificates', label: t('Sertifikalar', 'Certificates'), href: '/sertifikalar', icon: <IconAward />, soon: true },
    ],
  },
  {
    title: t('Yönetim', 'Management'),
    items: [
      { key: 'profile', label: t('Tesis profili', 'Property profile'), href: '/tesis-profili', icon: <IconBuilding /> },
      { key: 'integration', label: t('Entegrasyon', 'Integration'), href: '/entegrasyon', icon: <IconCode /> },
      { key: 'settings', label: t('Ayarlar', 'Settings'), href: '/ayarlar', icon: <IconGear /> },
    ],
  },
  ];
}

/** Türkçe menü (geriye uyumluluk ve testler için). */
export const LIVE_NAV: NavGroup[] = liveNav('tr');

function initials(name?: string | null) {
  return (name ?? 'GG')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toLocaleUpperCase('tr-TR') ?? '')
    .join('') || 'GG';
}

export function HotelPanelFrame({
  hotelName,
  city,
  isDemo = false,
  title,
  children,
}: {
  hotelName?: string | null;
  city?: string | null;
  isDemo?: boolean;
  title?: ReactNode;
  children: ReactNode;
}) {
  const locale = useLocale();
  const t = (tr: string, en: string) => tx(locale, tr, en);
  return (
    <AppFrame
      groups={liveNav(locale)}
      homeHref="/"
      hotelName={hotelName ?? t('Otel paneli', 'Hotel dashboard')}
      hotelMeta={city ?? t('Otel hesabı', 'Hotel account')}
      title={title}
      topbar={
        <>
          {isDemo && (
            <>
              <span className={styles.hideXs}>
                <StatusPill tone="warning">{t('Demo hesabı · veriler temsilidir', 'Demo account · illustrative data')}</StatusPill>
              </span>
              <span className={styles.showXs}>
                <span className={styles.demoTag}>Demo</span>
              </span>
            </>
          )}
          <LanguageSwitch />
          {/* Dar ekranda menüdeki "Güvenli çıkış" kullanılır (aynı eylem). */}
          <SignOutControl variant="top" />
          <span className={styles.avatar} aria-hidden="true">
            {initials(hotelName)}
          </span>
        </>
      }
      footer={
        <>
          <SignOutControl variant="side" />
          <p className={styles.sideNote}>
            {t('Ölçüm altyapısı: 3P Metrics', 'Measurement infrastructure: 3P Metrics')}
          </p>
        </>
      }
    >
      {children}
    </AppFrame>
  );
}
