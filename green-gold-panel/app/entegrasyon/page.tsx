import { requireAccessToken } from '@/lib/auth';
import {
  getHotel,
  getApiBaseUrl,
  getWidgetEmbedSrc,
  getWidgetEventsSummary,
  getIntegrationHealth,
  getHotelRunnerStore,
  type HotelInfo,
  type HotelRunnerStoreActivation,
  type IntegrationHealthItem,
} from '@/lib/api';
import { Card, CardHeader, Notice, PageHeader, StatusPill, Stepper } from '../components/ui';
import { isWidgetSrcValid, widgetSetupSteps } from '@/lib/panel/integration-setup';
import styles from '../components/panel/panel.module.css';
import { HotelPanelFrame } from '../components/panel/HotelPanelFrame';
import { IntegrationCard } from '../components/IntegrationCard';
import { StoreActivationCodes } from '../components/panel/StoreActivationCodes';
import { getLocale } from '@/lib/i18n/server';
import { intlLocale, tx, type Locale } from '@/lib/i18n/locale';

export async function generateMetadata() {
  return { title: tx(await getLocale(), 'Entegrasyon', 'Integration') };
}

export default async function IntegrationPage() {
  const token = await requireAccessToken();
  const locale = await getLocale();
  const t = (tr: string, en: string) => tx(locale, tr, en);

  // Son 30 gün etkileşim sinyali — API'de tüm-zamanlar endpoint'i yok, bu
  // yüzden "ilk etkileşim" değil yalnızca "son 30 günde etkileşim" iddia
  // ediyoruz. İstek başarısızsa durum "bilinmiyor" (etkileşim yok VARSAYILMAZ).
  const [hotelRes, summaryRes, integrationHealthRes, storeRes] = await Promise.all([
    getHotel(token),
    getWidgetEventsSummary(token, '30d'),
    getIntegrationHealth(token),
    getHotelRunnerStore(token),
  ]);
  // Store kodu okunamazsa (ör. eski API) kart kodsuz gösterilir; hata sayılmaz.
  const storeActivations = storeRes.data?.available ? storeRes.data.activations : [];
  const hotel = hotelRes.data;
  const recentViews = summaryRes.error || !summaryRes.data ? null : summaryRes.data.views > 0;

  const widgetSrc = getWidgetEmbedSrc();
  const widgetSrcValid = isWidgetSrcValid(widgetSrc);
  const apiBaseUrl = getApiBaseUrl();

  const embedCode = hotel
    ? `<script async src="${widgetSrc}"></script>
<green-gold-widget data-key="${hotel.public_widget_key}" data-rooms="1" data-nights="1" data-lang="${locale}"
    data-api="${apiBaseUrl}"></green-gold-widget>`
    : '';
  const steps = hotel ? widgetSetupSteps({ hotel, widgetSrcValid, recentViews, locale }) : [];

  return (
    <HotelPanelFrame
      hotelName={hotel?.hotel_name}
      city={hotel?.city}
      title={t('Entegrasyon', 'Integration')}
      isDemo={hotel?.role === 'demo_viewer'}
    >
      <div className={`gg-page gg-page--framed ${styles.stack}`}>
        <PageHeader
          size="compact"
          eyebrow={t('Kurulum ve bağlantı', 'Setup and connections')}
          title={t('Entegrasyon', 'Integration')}
          description={t('Misafir ekranını sitenize ekleyin ya da rezervasyon motorunuzla bağlayın. İki yol birbirinden bağımsızdır.', 'Add the guest screen to your website or connect it to your booking engine. The two options work independently.')}
          actions={
            hotel ? (
              <StatusPill tone={hotel.status === 'active' ? 'success' : hotel.status === 'suspended' ? 'danger' : 'warning'}>
                {t('Otel durumu:', 'Hotel status:')} {(locale === 'en' ? HOTEL_STATUS_EN : HOTEL_STATUS)[hotel.status] ?? hotel.status}
              </StatusPill>
            ) : undefined
          }
        />

        {hotelRes.error && (
          <Notice tone="warning" title={t('Otel bilgileri yüklenemedi', 'Hotel details could not be loaded')}>
            {hotelRes.error}. {t('API sunucusunun çalıştığından emin olun.', 'Make sure the API server is running.')}
          </Notice>
        )}

        {hotel && (
          <>
            <Card aria-labelledby="setup-title" as="section">
              <CardHeader id="setup-title" title={t('Widget kurulum durumu', 'Widget setup status')} headingLevel={2} description={t('Yalnız doğrulanabilen adımlar işaretlenir.', 'Only steps we can verify are marked as done.')} />
              <Stepper
                label={t('Widget kurulum adımları', 'Widget setup steps')}
                steps={steps.map((s, i) => ({
                  key: s.key,
                  label: s.label,
                  status: s.status,
                  state:
                    s.state === 'done'
                      ? 'done'
                      : s.state === 'unknown'
                        ? 'blocked'
                        : steps.slice(0, i).every((p) => p.state === 'done')
                          ? 'current'
                          : 'upcoming',
                }))}
              />
            </Card>

            <IntegrationCard
              embedCode={embedCode}
              allowedOrigins={hotel.allowed_origins}
              widgetSrc={widgetSrc}
              apiBaseUrl={apiBaseUrl}
              publicKey={hotel.public_widget_key}
              widgetSrcConfigured={widgetSrcValid}
            />

            <ReservationSystemConnection
              hotel={hotel}
              integrations={integrationHealthRes.data?.integrations ?? []}
              loadFailed={!!integrationHealthRes.error}
              storeActivations={storeActivations}
              locale={locale}
            />
          </>
        )}
      </div>
    </HotelPanelFrame>
  );
}

const HOTEL_STATUS: Record<string, string> = { active: 'Aktif', pending: 'Beklemede', suspended: 'Askıya alındı' };
const HOTEL_STATUS_EN: Record<string, string> = { active: 'Active', pending: 'Pending', suspended: 'Suspended' };

const PROVIDER_LABEL: Record<string, string> = {
  hotelrunner: 'HotelRunner',
  synxis: 'SynXis',
  generic_signed_webhook: 'İmzalı webhook',
};

const PROVIDER_LABEL_EN: Record<string, string> = {
  hotelrunner: 'HotelRunner',
  synxis: 'SynXis',
  generic_signed_webhook: 'Signed webhook',
};

const INTEGRATION_STATUS_EN: Record<string, string> = {
  active: 'Active',
  pending: 'Awaiting setup',
  suspended: 'Stopped',
};

const DELIVERY_STATUS_LABEL_EN: Record<string, string> = {
  received: 'Received, processing',
  processed: 'Processed',
  rejected_bad_signature: 'Rejected: the key could not be verified',
  rejected_invalid_payload: 'Rejected: the content could not be read',
  rejected_replay: 'Duplicate delivery, ignored',
  rejected_out_of_order: 'Outdated update, ignored',
  manual_review: 'Awaiting review',
  error: 'Error',
};

const INTEGRATION_STATUS: Record<string, string> = {
  active: 'Aktif',
  pending: 'Kurulum bekliyor',
  suspended: 'Durduruldu',
};

const DELIVERY_STATUS_LABEL: Record<string, string> = {
  received: 'Alındı, işleniyor',
  processed: 'İşlendi',
  rejected_bad_signature: 'Reddedildi: anahtar doğrulanamadı',
  rejected_invalid_payload: 'Reddedildi: içerik okunamadı',
  rejected_replay: 'Tekrar gönderim, yok sayıldı',
  rejected_out_of_order: 'Eski güncelleme, yok sayıldı',
  manual_review: 'İnceleme bekliyor',
  error: 'Hata',
};

// Rezervasyon sistemi (HotelRunner vb.) bağlantısı. Widget kurulumundan AYRI:
// katkı otelin rezervasyon motorunda bir ekstra olarak satılır, rezervasyon
// bize sunucudan sunucuya gelir. Bağlantı anahtarı / bildirim adresi ASLA
// gösterilmez (API zaten döndürmüyor).
function ReservationSystemConnection({
  hotel,
  integrations,
  loadFailed,
  storeActivations,
  locale,
}: {
  hotel: HotelInfo;
  integrations: IntegrationHealthItem[];
  loadFailed: boolean;
  storeActivations: HotelRunnerStoreActivation[];
  locale: Locale;
}) {
  const t = (tr: string, en: string) => tx(locale, tr, en);
  const en = locale === 'en';
  // HotelRunner'daki ekstra fiyatı misafir ekranıyla AYNI olmalı: kuruşlu, 2 hane.
  const price = new Intl.NumberFormat(intlLocale(locale), {
    style: 'currency',
    currency: hotel.currency || 'EUR',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(hotel.amount_per_night);
  const tz = hotel.timezone || 'Europe/Istanbul';
  const changed = hotel.carbon_pricing?.calculated_at
    ? new Intl.DateTimeFormat(intlLocale(locale), { day: 'numeric', month: 'long', year: 'numeric', timeZone: tz }).format(new Date(hotel.carbon_pricing.calculated_at))
    : null;

  return (
    <Card as="section" aria-labelledby="hr-title">
      <CardHeader
        id="hr-title"
        title={t('HotelRunner · rezervasyon motoru', 'HotelRunner · booking engine')}
        headingLevel={2}
        description={t('Rezervasyonu HotelRunner gibi bir motordan alıyorsanız katkı orada bir ekstra ürün olarak sunulur; rezervasyon bildirimleri Green Gold’a sunucudan sunucuya gelir.', 'If you take bookings through an engine such as HotelRunner, the contribution is offered there as an add-on, and booking notifications reach Green Gold server to server.')}
        actions={<StatusPill tone="neutral" dot={false}>{t('Kurulum Green Gold ekibiyle', 'Set up with the Green Gold team')}</StatusPill>}
      />

      <div className={styles.priceAlert} role="note">
        <div>
          {en ? (
            <>
              <strong>The price does not update automatically.</strong> The nightly price of the <code>GREENGOLD</code> add-on in
              HotelRunner must match the contribution on the guest screen. Update it manually in HotelRunner whenever a carbon
              measurement is published or the contribution changes.
              {changed && <> Last changed: {changed}.</>}
            </>
          ) : (
            <>
              <strong>Fiyat otomatik güncellenmez.</strong> HotelRunner’daki <code>GREENGOLD</code> ekstrasının gecelik fiyatı misafir
              ekranındaki katkıyla aynı olmalı. Karbon ölçümü yayına alındığında ya da katkı değiştiğinde HotelRunner’da elle güncelleyin.
              {changed && <> Son değişiklik: {changed}.</>}
            </>
          )}
        </div>
        <div>
          <span className={styles.small}>{t('Güncel gecelik katkı', 'Current nightly contribution')}</span>
          <br />
          <strong className={styles.priceBig}>{price}</strong>
        </div>
      </div>

      {storeActivations.length > 0 && (
        <StoreActivationCodes activations={storeActivations} tz={tz} locale={locale} />
      )}

      <div className={styles.gapTop}>
        {loadFailed ? (
          <Notice tone="warning">{t('Bağlantı durumu şu an alınamadı.', 'The connection status is unavailable right now.')}</Notice>
        ) : integrations.length === 0 ? (
          <p className={styles.small}>{t('Henüz bir rezervasyon motoru bağlantısı kurulmadı.', 'No booking engine is connected yet.')}</p>
        ) : (
          <dl className={styles.facts}>
            {integrations.map((integ) => (
              <div key={integ.id}>
                <dt>
                  {(en ? PROVIDER_LABEL_EN : PROVIDER_LABEL)[integ.provider] ?? integ.provider} · {integ.environment === 'production' ? t('Canlı', 'Live') : t('Test ortamı', 'Test environment')} · {t('tesis', 'property')}{' '}
                  {integ.external_property_id}
                  <span className={styles.recordNote}>
                    {t('Son bildirim:', 'Last notification:')}{' '}
                    {integ.last_delivery_status && integ.last_delivery_at
                      ? `${(en ? DELIVERY_STATUS_LABEL_EN : DELIVERY_STATUS_LABEL)[integ.last_delivery_status] ?? integ.last_delivery_status} — ${new Date(integ.last_delivery_at).toLocaleString(intlLocale(locale), { timeZone: tz })}`
                      : t('henüz bildirim gelmedi', 'none received yet')}
                  </span>
                </dt>
                <dd>
                  <StatusPill tone={integ.status === 'active' ? 'success' : integ.status === 'suspended' ? 'danger' : 'warning'}>
                    {(en ? INTEGRATION_STATUS_EN : INTEGRATION_STATUS)[integ.status] ?? integ.status}
                  </StatusPill>
                </dd>
              </div>
            ))}
          </dl>
        )}
      </div>

      <details className={`${styles.details} ${styles.gapTop}`}>
        <summary>{t('HotelRunner kurulum adımları', 'HotelRunner setup steps')}</summary>
        {en ? (
          <ol className={styles.numSteps}>
            {storeActivations.length > 0 ? (
              <li>Activate Green Gold in the HotelRunner Store and enter your activation code above. HotelRunner then shares the connection details with Green Gold automatically; no key needs to be sent by hand.</li>
            ) : (
              <li>Create an app for Green Gold in your HotelRunner dashboard, then send the hotel ID (HR_ID) and key (TOKEN) it gives you to the Green Gold team through a secure channel.</li>
            )}
            <li>Set up an add-on in your booking engine with the code <code>GREENGOLD</code> (or that name if there is no code field), repeated <strong>per night</strong>, with a nightly price of <strong>{price}</strong>. The total then grows with rooms and nights.</li>
            <li>Enter the notification URL provided by the Green Gold team as the booking notification URL in HotelRunner.</li>
            <li>Notifications start arriving once the connection is active. The Bookings and Payments screens open in <strong>Phase 2</strong>; until then they show as “Coming soon”.</li>
          </ol>
        ) : (
        <ol className={styles.numSteps}>
          {storeActivations.length > 0 ? (
            <li>HotelRunner Store’da Green Gold’u etkinleştirin ve yukarıdaki aktivasyon kodunu girin. HotelRunner bağlantı bilgilerini Green Gold’a otomatik iletir; elle anahtar göndermeniz gerekmez.</li>
          ) : (
            <li>HotelRunner panelinizde Green Gold için bir uygulama açın; verilen otel kimliğini (HR_ID) ve anahtarı (TOKEN) Green Gold ekibine güvenli bir kanaldan iletin.</li>
          )}
          <li>Rezervasyon motorunuzda bir ekstra ürün tanımlayın: kodu (kod alanı yoksa adı) <code>GREENGOLD</code>, <strong>her gece</strong> tekrarlanan, gecelik fiyatı <strong>{price}</strong>. Böylece tutar oda ve gece sayısıyla birlikte artar.</li>
          <li>Green Gold ekibinin ilettiği bildirim adresini HotelRunner’da rezervasyon bildirim adresi olarak girin.</li>
          <li>Bağlantı etkinleşince bildirimler alınmaya başlar. Rezervasyonlar ve Tahsilatlar ekranları <strong>Faz 2</strong>’de açılacak; şu an “Yakında” olarak görünür.</li>
        </ol>
        )}
      </details>
    </Card>
  );
}
