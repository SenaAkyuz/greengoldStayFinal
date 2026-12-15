'use client';

import Link from '@/lib/i18n/link';
import { useState } from 'react';
import { Button, Card, CardHeader, Notice, StatusPill } from './ui';
import styles from './panel/panel.module.css';
import { useLocale } from '@/lib/i18n/client';
import { tx } from '@/lib/i18n/locale';

/**
 * WEB SİTESİ WIDGET'I kartı (UX-6.1 / 6.2 / 6.4). Betik adresi geçersizse
 * (yer tutucu, https değil) gömme kodu KOPYALANAMAZ — yanlış adresli kodun
 * otel sitesine yapıştırılması engellenir. İzinli domain ayarına doğrudan
 * bağlantı verilir. Ortak anahtar maskelenmez (gömme kodunda zaten görünür);
 * servis anahtarı burada asla yer almaz.
 */
export function IntegrationCard({
  embedCode,
  allowedOrigins,
  widgetSrc,
  apiBaseUrl,
  publicKey,
  widgetSrcConfigured,
  settingsHref = '/ayarlar#izinli-domainler',
}: {
  embedCode: string;
  allowedOrigins?: string[];
  widgetSrc: string;
  apiBaseUrl: string;
  publicKey: string;
  /** Betik adresi geçerli mi (yer tutucu / https dışı değil). */
  widgetSrcConfigured: boolean;
  settingsHref?: string;
}) {
  const locale = useLocale();
  const t = (tr: string, en: string) => tx(locale, tr, en);
  const en = locale === 'en';
  const [copied, setCopied] = useState(false);
  const [copyFailed, setCopyFailed] = useState(false);

  async function copy() {
    if (!widgetSrcConfigured) return;
    try {
      await navigator.clipboard.writeText(embedCode);
      setCopied(true);
      setCopyFailed(false);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopyFailed(true);
    }
  }

  const origins = allowedOrigins ?? [];

  return (
    <Card as="section" aria-labelledby="widget-card-title">
      <CardHeader
        id="widget-card-title"
        title={t('Web sitesi widget’ı', 'Website widget')}
        headingLevel={2}
        description={t('Kendi ödeme (checkout) sayfası olan siteler için. Kodu misafirin oda/gece seçtiği adıma yapıştırın.', 'For websites with their own checkout page. Paste the code into the step where guests choose rooms and nights.')}
        actions={
          <Button
            variant="secondary"
            onClick={copy}
            disabled={!widgetSrcConfigured}
            aria-describedby={!widgetSrcConfigured ? 'embed-blocked' : undefined}
          >
            {copied ? t('Kopyalandı ✓', 'Copied ✓') : t('Kodu kopyala', 'Copy code')}
          </Button>
        }
      />

      {!widgetSrcConfigured && (
        <div id="embed-blocked" className={styles.gapBottom}>
          <Notice tone="warning" title={t('Kod henüz kullanılamaz', 'The code is not ready yet')}>
            {en ? (
              <>
                The widget script URL is not configured or is not https (<code>NEXT_PUBLIC_WIDGET_SRC</code> / <code>NEXT_PUBLIC_SITE_URL</code>).
                The code below contains a placeholder URL, so it cannot be copied; copying is enabled once the URL is set.
              </>
            ) : (
              <>
                Widget betik adresi yapılandırılmadı ya da https değil (<code>NEXT_PUBLIC_WIDGET_SRC</code> / <code>NEXT_PUBLIC_SITE_URL</code>).
                Aşağıdaki kod yer tutucu adres içerdiği için kopyalanamaz; adres ayarlanınca etkinleşir.
              </>
            )}
          </Notice>
        </div>
      )}
      {copyFailed && (
        <div className={styles.gapBottom}>
          <Notice tone="info">{t('Tarayıcı panoya erişime izin vermedi; kodu seçip elle kopyalayın.', 'Your browser blocked clipboard access. Select the code and copy it manually.')}</Notice>
        </div>
      )}

      <pre className={`${styles.code} ${!widgetSrcConfigured ? styles.codeBlocked : ''}`}>
        <code>{embedCode}</code>
      </pre>

      <dl className={`${styles.connGrid} ${styles.gapTop}`}>
        <div><dt>{t('Betik adresi', 'Script URL')}</dt><dd>{widgetSrc}</dd></div>
        <div><dt>{t('API adresi', 'API URL')}</dt><dd>{apiBaseUrl}</dd></div>
        <div><dt>{t('Ortak widget anahtarı', 'Public widget key')}</dt><dd>{publicKey}</dd></div>
      </dl>

      <div className={styles.originBox}>
        <div className={styles.inlineRow} style={{ justifyContent: 'space-between' }}>
          <p className={styles.itemName}>{t('İzinli domain’ler', 'Allowed domains')}</p>
          <Link className={styles.textLink} href={settingsHref}>{t('İzinli domainleri düzenle →', 'Edit allowed domains →')}</Link>
        </div>
        {origins.length > 0 ? (
          <ul className={styles.originList}>
            {origins.map((o) => (
              <li key={o}><StatusPill tone="success" dot={false}>{o}</StatusPill></li>
            ))}
          </ul>
        ) : (
          <Notice tone="warning">{t('Henüz izinli domain yok — widget hiçbir sitede görünmez. Otelinizin sitesini https adresiyle ekleyin.', 'No allowed domains yet, so the widget will not appear on any site. Add your hotel’s website with its https address.')}</Notice>
        )}
        <p className={styles.small}>{t('Widget yalnız bu adreslerde çalışır; diğer sitelerde gizlenir (403).', 'The widget only runs on these addresses and stays hidden on any other site (403).')}</p>
      </div>

      <details className={styles.details}>
        <summary>{t('Otel geliştiricisi için ayrıntılar', 'Details for the hotel’s developer')}</summary>
        {en ? (
          <p className={styles.small}>
            As guests change rooms and nights, update <code>data-rooms</code> and <code>data-nights</code> from your booking
            form (both default to 1). When a guest saves their choice, the widget fires the <code>greengold:contribution-selected</code>{' '}
            event (<code>detail.amount_total</code>); add this amount to your cart as an extra line. Payment is taken through your
            existing checkout; the widget never takes payments.
          </p>
        ) : (
        <p className={styles.small}>
          Misafir oda/gece seçtikçe <code>data-rooms</code> ve <code>data-nights</code> değerlerini rezervasyon formundan
          güncelleyin (varsayılan 1). Misafir tercihini kaydedince widget <code>greengold:contribution-selected</code>{' '}
          olayını yayınlar (<code>detail.amount_total</code>); bu tutarı kendi sepetinize ekstra satır olarak ekleyin. Ödeme sizin
          mevcut altyapınızdan alınır; widget ödeme almaz.
        </p>
        )}
      </details>
    </Card>
  );
}
