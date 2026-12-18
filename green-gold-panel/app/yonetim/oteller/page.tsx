import { notFound } from 'next/navigation';
import { requireAccessToken } from '@/lib/auth';
import { getPlatformAdminStatus, listPlatformHotels } from '@/lib/admin-api';
import { getLocale } from '@/lib/i18n/server';
import { tx } from '@/lib/i18n/locale';
import { Notice, PageHeader } from '../../components/ui';
import styles from '../../components/panel/panel.module.css';
import { PlatformAdminFrame } from '../../components/panel/PlatformAdminFrame';
import { PlatformHotelsView } from '../../components/panel/PlatformHotelsView';

export async function generateMetadata() {
  return { title: tx(await getLocale(), 'Oteller · Green Gold yönetimi', 'Hotels · Green Gold admin') };
}

/**
 * /yonetim/oteller — yalnız platform yöneticileri (Green Gold ekibi).
 *
 * Erişim kararı SUNUCUDA, API'den: GET /admin/me (platform_admins tablosu).
 * Yetkisiz kullanıcı için sayfa yokmuş gibi 404 (bölümün varlığı da
 * gösterilmez). API'ye ulaşılamazsa yetki VARSAYILMAZ: uyarı gösterilir,
 * veri ve formlar çizilmez. Formların Server Action'ları da aynı kontrolü
 * API üzerinden tekrar eder (bkz. ./actions.ts).
 */
export default async function PlatformHotelsPage() {
  const token = await requireAccessToken();
  const locale = await getLocale();
  const t = (tr: string, en: string) => tx(locale, tr, en);

  const isAdmin = await getPlatformAdminStatus(token, locale);
  if (isAdmin === false) notFound();

  const header = (
    <PageHeader
      size="compact"
      eyebrow={t('Green Gold yönetimi', 'Green Gold admin')}
      title={t('Oteller', 'Hotels')}
      description={t(
        'Otel ekleyin, aktive edin ya da askıya alın; HotelRunner Store kodu verin. Her işlem kimin yaptığıyla birlikte denetim kaydına yazılır.',
        'Add, activate or suspend hotels and issue HotelRunner Store codes. Every action is written to the audit log together with who did it.',
      )}
    />
  );

  if (isAdmin === null) {
    return (
      <PlatformAdminFrame title={t('Oteller', 'Hotels')}>
        <div className={`gg-page gg-page--framed ${styles.stack}`}>
          {header}
          <Notice tone="warning" title={t('Yetki doğrulanamadı', 'Permissions could not be verified')}>
            {t('API sunucusuna ulaşılamadı. Biraz sonra sayfayı yenileyin.', 'Could not reach the API server. Refresh the page shortly.')}
          </Notice>
        </div>
      </PlatformAdminFrame>
    );
  }

  const res = await listPlatformHotels(token, locale);

  return (
    <PlatformAdminFrame title={t('Oteller', 'Hotels')}>
      <div className={`gg-page gg-page--framed ${styles.stack}`}>
        {header}
        <PlatformHotelsView hotels={res.data ?? []} loadError={res.error} locale={locale} />
      </div>
    </PlatformAdminFrame>
  );
}
