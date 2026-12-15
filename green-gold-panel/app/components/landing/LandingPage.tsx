import Image from 'next/image';
import Link from '@/lib/i18n/link';
import { BRAND_LOGO, FORUM_PHOTO, MARKETING_IMAGES, PUBLISHED_PARTNERS } from '@/lib/marketing-assets';
import { tx, type Locale } from '@/lib/i18n/locale';
import { LanguageSwitch } from '@/lib/i18n/LanguageSwitch';
import styles from './landing.module.css';

/**
 * ÜRÜN ANA SAYFASI (UX-1.x, KD-1) — herkese açık `/`.
 *
 * İçerik kuralları:
 *   - Yalnız GERÇEK özellikler: misafir ekranı (widget), otel paneli, 3P Metrics
 *     ConnectHub ile Kapsam 1 + 2 ölçümü, raporlar. Faz 2 (rezervasyon motoru
 *     tahsilatı) "yakında" diye anılır.
 *   - Örnek sayılar AÇIKÇA "örnek / temsili" etiketlidir (KD-6); panelde yalnız
 *     gerçek veri gösterilir.
 *   - "Karbon nötr", "dengeledik", doğrulanmış offset iddiası YOK.
 *   - Ortak/otel logosu YOK (KD-5); ölçüm ortağı yalnız adıyla anılır.
 */
export function LandingPage({ locale = 'tr' }: { locale?: Locale }) {
  const { hero, guest, forest, terrace, og } = MARKETING_IMAGES;
  const t = (tr: string, en: string) => tx(locale, tr, en);
  const en = locale === 'en';
  return (
    <div className={styles.page}>
      <a className={styles.skip} href="#icerik">{t('İçeriğe geç', 'Skip to content')}</a>
      <header className={styles.header}>
        <div className={styles.headerInner}>
          <Link href="/" className={styles.brand} aria-label={t('GreenGold Stay ana sayfa', 'GreenGold Stay home')}>
            <Image src={BRAND_LOGO.src} alt="" width={40} height={40} className={styles.brandLogo} priority />
            <span className={styles.brandName}>GreenGold<span> Stay</span></span>
          </Link>
          <nav aria-label={t('Ana sayfa bölümleri', 'Page sections')} className={styles.nav}>
            <a href="#misafir">{t('Misafir deneyimi', 'Guest experience')}</a>
            <a href="#panel">{t('Otel paneli', 'Hotel dashboard')}</a>
            <a href="#olcum">{t('Ölçüm', 'Measurement')}</a>
            <a href="#sss">{t('SSS', 'FAQ')}</a>
          </nav>
          <div className={styles.headerActions}>
            <LanguageSwitch tone="light" />
            <Link href="/login" className={styles.linkQuiet}>{t('Otel girişi', 'Hotel sign-in')}</Link>
            <Link href="/demo" className={styles.btnPrimary} aria-label={t('Demoyu incele', 'Explore the demo')}>
              <span className={styles.labelFull}>{t('Demoyu incele', 'Explore the demo')}</span>
              <span className={styles.labelShort} aria-hidden="true">Demo</span>
            </Link>
          </div>
        </div>
      </header>

      <main id="icerik">
        {/* ---- HERO ---- */}
        <section className={styles.hero} aria-labelledby="hero-title">
          <div className={styles.heroInner}>
            <div className={styles.heroCopy}>
              <p className={styles.eyebrowDark}>{t('Oteller için sürdürülebilir konaklama platformu', 'The sustainable stay platform for hotels')}</p>
              <h1 id="hero-title" className={styles.heroTitle}>
                {en ? <>A new approach to <em>sustainable hospitality.</em></> : <>Konaklamada sürdürülebilirliğe <em>yeni bir yaklaşım.</em></>}
              </h1>
              <p className={styles.heroLead}>
                {t('GreenGold Stay, otelinizin onaylı enerji verisinden hesaplanan karbon ayak izini rezervasyon adımında misafirinize sunar ve gönüllü katkı seçeneği tanır.', 'GreenGold Stay shows your guests the carbon footprint of their stay — calculated from your hotel’s approved energy data — at the booking step, and offers a voluntary contribution option.')}
              </p>
              <div className={styles.heroActions}>
                <Link href="/demo" className={styles.btnMint}>{t('Misafir ekranını inceleyin', 'Explore the guest experience')}</Link>
                <a href="#iletisim" className={styles.btnGhost}>{t('Bizimle iletişime geçin', 'Contact us')}</a>
              </div>
              <ul className={styles.heroPoints}>
                <li>{t('Gönüllü katılım', 'Voluntary participation')}</li>
                <li>{t('Kapsam 1 ve 2 ölçümüne dayalı hesaplama', 'Calculated from Scope 1 and 2 measurement')}</li>
                <li>{t('Hızlı entegrasyon', 'Fast integration')}</li>
              </ul>
            </div>

            <div className={styles.heroVisual}>
              <div className={styles.photo} aria-hidden={!hero.available}>
                {hero.available ? (
                  <Image src={hero.src} alt={en ? hero.altEn : hero.alt} fill sizes="(max-width: 1023px) 100vw, 620px" className={styles.photoImg} priority />
                ) : (
                  <RoomArt />
                )}
                <span className={styles.photoTag}>{t('Rezervasyon adımı · örnek görünüm', 'Booking step · sample view')}</span>
              </div>
              <GuestCardSample locale={locale} />
            </div>
          </div>

          <div className={styles.sampleStrip} aria-label={t('Örnek otel raporu (temsili veriler)', 'Sample hotel report (illustrative data)')}>
            <div className={styles.sampleInner}>
              <p className={styles.sampleLabel}>
                {t('Örnek otel raporu · ', 'Sample hotel report · ')}<strong>{t('temsili veriler', 'illustrative data')}</strong>
              </p>
              <dl className={styles.sampleStats}>
                <div><dt>{t('Misafir ekranını gören oturum', 'Sessions that saw the guest screen')}</dt><dd>{t('1.240', '1,240')}</dd></div>
                <div><dt>{t('Gönüllü katkı tercihi', 'Voluntary contribution choices')}</dt><dd>71<span>{t(' oturum', ' sessions')}</span></dd></div>
                <div><dt>{t('Seçilen konaklamaların emisyonu', 'Emissions of selected stays')}</dt><dd>{t('8.520', '8,520')}<span> kg CO₂e</span></dd></div>
              </dl>
            </div>
          </div>
        </section>

        {/* ---- EKOSİSTEM (KD-5: yalnız izni doğrulanmış logolar; yoksa bölüm yok) ---- */}
        {PUBLISHED_PARTNERS.length > 0 && (
        <section className={styles.partners} aria-labelledby="partners-title">
          <div className={styles.sectionInner}>
            <p className={styles.partnersBadge}>
              <Image src={BRAND_LOGO.src} alt="" width={22} height={22} className={styles.brandLogo} />
              {t('GreenGold Stay ekosistemi', 'The GreenGold Stay ecosystem')}
            </p>
            <h2 id="partners-title" className={styles.partnersTitle}>
              {en ? <>Our <strong>partners</strong></> : <>İş <strong>Ortaklarımız</strong></>}
            </h2>
            <ul className={styles.partnerGrid}>
              {PUBLISHED_PARTNERS.map((p) => (
                <li key={p.name}>
                  <Image
                    src={p.src}
                    alt={p.name}
                    width={p.width}
                    height={p.height}
                    unoptimized
                    className={styles.partnerLogo}
                    style={{ height: p.displayHeight, width: 'auto' }}
                  />
                  {(en ? p.roleEn : p.role) && <span>{en ? p.roleEn : p.role}</span>}
                </li>
              ))}
            </ul>
          </div>
        </section>
        )}

        {/* ---- 01 MİSAFİR ---- */}
        <section id="misafir" className={styles.section} aria-labelledby="guest-title">
          <div className={styles.sectionInner}>
            <div className={styles.split}>
              <div>
                <p className={styles.sectionNo}>{t('01 / Misafir deneyimi', '01 / Guest experience')}</p>
                <h2 id="guest-title" className={styles.h2}>
                  {en ? <>A natural part of <strong>the booking journey.</strong></> : <>Rezervasyon sürecinin <strong>doğal bir parçası.</strong></>}
                </h2>
                <p className={styles.lead}>
                  {t('Misafir, ödeme adımında konaklamasına ait karbon ayak izini görür ve katkı kararını kendisi verir. Katkı seçeneği varsayılan olarak seçili değildir; rezervasyon her iki durumda da aynı şekilde tamamlanır.', 'At checkout, guests see the carbon footprint of their stay and decide for themselves whether to contribute. The option is never pre-selected, and the booking completes the same way either way.')}
                </p>
                <ol className={styles.steps}>
                  <li>
                    <span className={styles.stepNo}>1</span>
                    <div>
                      <h3>{t('Karbon ayak izi', 'Carbon footprint')}</h3>
                      <p>{t('Gece ve oda sayısına göre, otelinizin onaylı ölçüm verisiyle hesaplanır.', 'Calculated from your hotel’s approved measurement data, by nights and rooms.')}</p>
                    </div>
                  </li>
                  <li>
                    <span className={styles.stepNo}>2</span>
                    <div>
                      <h3>{t('Gönüllü katkı', 'Voluntary contribution')}</h3>
                      <p>{t('Gecelik tutar ve toplam açıkça gösterilir; ekran Türkçe ve İngilizce sunulur.', 'The nightly amount and the total are shown clearly; the screen is available in Turkish and English.')}</p>
                    </div>
                  </li>
                  <li>
                    <span className={styles.stepNo}>3</span>
                    <div>
                      <h3>{t('Otelin kendi altyapısı', 'Your hotel’s own payment flow')}</h3>
                      <p>{t('Misafir ekranı ödeme almaz; katkı, otelin ödeme altyapısı ya da rezervasyon motoru üzerinden tahsil edilir.', 'The guest screen never takes payment; the contribution is collected through the hotel’s own payment system or booking engine.')}</p>
                    </div>
                  </li>
                </ol>
              </div>
              <div className={styles.guestStage}>
                {guest.available && (
                  <Image src={guest.src} alt={en ? guest.altEn : guest.alt} fill sizes="(max-width: 1023px) 100vw, 560px" className={styles.stageImg} />
                )}
                <GuestCardSample expanded locale={locale} />
              </div>
            </div>
          </div>
        </section>

        {/* ---- 02 PANEL ---- */}
        <section id="panel" className={`${styles.section} ${styles.sectionSoft}`} aria-labelledby="panel-title">
          <div className={styles.sectionInner}>
            <div className={styles.sectionHead}>
              <div>
                <p className={styles.sectionNo}>{t('02 / Otel paneli', '02 / Hotel dashboard')}</p>
                <h2 id="panel-title" className={styles.h2}>
                  {en ? <>Engagement and impact data <strong>in one dashboard.</strong></> : <>Etkileşim ve etki verileri <strong>tek panelde.</strong></>}
                </h2>
              </div>
              <p className={styles.lead}>
                {t('Görüntülenme, katkı tercihi ve emisyon günlük olarak raporlanır. Katkı tercihi, tahsilat ve emisyon ayrı metrikler olarak sunulur.', 'Views, contribution choices and emissions are reported daily. Contribution choices, payments and emissions are kept as separate metrics.')}
              </p>
            </div>
            <PanelSample locale={locale} />
          </div>
        </section>

        {/* ---- 03 ÖLÇÜM ---- */}
        <section id="olcum" className={`${styles.section} ${styles.sectionDark}`} aria-labelledby="measure-title">
          {forest.available && (
            <Image src={forest.src} alt="" fill sizes="100vw" className={styles.sectionBg} />
          )}
          <div className={`${styles.sectionInner} ${styles.onImage}`}>
            <div className={styles.split}>
              <div>
                <p className={styles.sectionNoDark}>{t('03 / Ölçüm', '03 / Measurement')}</p>
                <h2 id="measure-title" className={styles.h2Dark}>
                  {en ? <>A method built on <em>measured data.</em></> : <><em>Ölçülen veriye</em> dayalı yöntem.</>}
                </h2>
                <p className={styles.leadDark}>
                  {t('Aylık elektrik, doğalgaz ve yakıt tüketimi ölçüm ortağımız 3P Metrics’te onaylanır. Onaylı kayıtlar yayımlanmış emisyon faktörleriyle hesaplanır; sonuç konaklama alanına ve dolu oda-geceye dağıtılır.', 'Monthly electricity, natural gas and fuel use is approved by our measurement partner 3P Metrics. Approved records are calculated with published emission factors, and the result is allocated to guest areas and occupied room-nights.')}
                </p>
              </div>
              <ul className={styles.measureList}>
                <li>
                  <strong>{t('Kapsam 1 ve 2', 'Scope 1 and 2')}</strong>
                  <span>{t('Doğrudan yakıt ve gaz kullanımı ile satın alınan elektrik.', 'Direct fuel and gas use, plus purchased electricity.')}</span>
                </li>
                <li>
                  <strong>{t('Onaylı veri', 'Approved data')}</strong>
                  <span>{t('Yalnız ölçüm ortağında onaylanan kayıtlar hesaba katılır; her hesap sürümü kayıt altındadır.', 'Only records approved by the measurement partner are used, and every calculation version is kept on record.')}</span>
                </li>
                <li>
                  <strong>{t('Yayın kontrolü', 'Publishing checks')}</strong>
                  <span>{t('Emisyon faktörünün ülke uygunluğu doğrulanmadan sonuç misafir ekranına alınmaz.', 'A result reaches the guest screen only after the emission factor is confirmed for the hotel’s country.')}</span>
                </li>
                <li>
                  <strong>{t('Şeffaf raporlama', 'Transparent reporting')}</strong>
                  <span>{t('Her değerin yöntemi ve kaynağı otel panelinde açıklanır.', 'The method and source of every value are explained in the hotel dashboard.')}</span>
                </li>
              </ul>
            </div>
          </div>
        </section>

        {/* ---- İLKELER ---- */}
        <section className={styles.section} aria-labelledby="principles-title">
          <div className={styles.sectionInner}>
            <div className={styles.principlesWrap}>
            {FORUM_PHOTO.permission === 'confirmed' ? (
              // Yatay 4:3 fotoğraf: kutu aynı oranda → kırpma yok (kişiler tam görünür).
              <figure className={styles.principlesFigure}>
                <Image
                  src={FORUM_PHOTO.src}
                  alt={en ? FORUM_PHOTO.altEn : FORUM_PHOTO.alt}
                  width={FORUM_PHOTO.width}
                  height={FORUM_PHOTO.height}
                  sizes="(max-width: 1023px) 100vw, 520px"
                  className={styles.principlesFigureImg}
                />
                <figcaption>{en ? FORUM_PHOTO.captionEn : FORUM_PHOTO.caption}</figcaption>
              </figure>
            ) : (
              terrace.available && (
                <div className={styles.principlesPhoto}>
                  <Image src={terrace.src} alt={en ? terrace.altEn : terrace.alt} fill sizes="(max-width: 1023px) 100vw, 520px" className={styles.stageImg} />
                </div>
              )
            )}
            <div>
            <p className={styles.sectionNo}>{t('İlkelerimiz', 'Our principles')}</p>
            <h2 id="principles-title" className={styles.h2}>{t('Güvene dayalı bir çerçeve.', 'A framework built on trust.')}</h2>
            <div className={styles.principles}>
              <article>
                <h3>{t('Gönüllü katılım', 'Voluntary participation')}</h3>
                <p>{t('Katkı seçeneği misafirin tercihine bırakılır ve varsayılan olarak seçili gelmez.', 'Contributing is the guest’s choice and is never pre-selected.')}</p>
              </article>
              <article>
                <h3>{t('Bilimsel yaklaşım', 'Scientific approach')}</h3>
                <p>{t('Değerler, onaylı tüketim verisi ve yayımlanmış emisyon faktörleriyle GHG Protokolü esas alınarak hesaplanır.', 'Values are calculated from approved consumption data and published emission factors, following the GHG Protocol.')}</p>
              </article>
              <article>
                <h3>{t('Şeffaflık', 'Transparency')}</h3>
                <p>{t('Her değerin kaynağı misafir ekranında ve otel panelinde açıkça belirtilir.', 'The source of every value is shown clearly on the guest screen and in the hotel dashboard.')}</p>
              </article>
            </div>
            </div>
            </div>
          </div>
        </section>

        {/* ---- SSS ---- */}
        <section id="sss" className={`${styles.section} ${styles.sectionSoft}`} aria-labelledby="faq-title">
          <div className={`${styles.sectionInner} ${styles.faqWrap}`}>
            <div>
              <p className={styles.sectionNo}>{t('Sık sorulan sorular', 'Frequently asked questions')}</p>
              <h2 id="faq-title" className={styles.h2}>{t('Ayrıntılar', 'Details')}</h2>
            </div>
            <div className={styles.faq}>
              <details>
                <summary>{t('Katkı nasıl tahsil edilir?', 'How is the contribution collected?')}</summary>
                <p>{t('Misafir ekranı ödeme almaz. Katkı, otelin kendi ödeme sayfasında ya da rezervasyon motorunda (ör. HotelRunner’da ekstra ürün olarak) rezervasyonla birlikte tahsil edilir.', 'The guest screen never takes payment. The contribution is collected together with the booking, on the hotel’s own checkout page or in its booking engine (for example as an extra in HotelRunner).')}</p>
              </details>
              <details>
                <summary>{t('Emisyon nasıl hesaplanıyor?', 'How are emissions calculated?')}</summary>
                <p>{t('Otelin aylık tüketimi ölçüm ortağında onaylanır, emisyon faktörleriyle hesaplanır ve konaklama alanı payıyla dolu oda-geceye bölünür. Sonuç “oda-gece başına kg CO₂e” olarak misafir ekranına alınır.', 'The hotel’s monthly consumption is approved by the measurement partner, calculated with emission factors and divided across occupied room-nights by the guest-area share. The result appears on the guest screen as “kg CO₂e per room-night”.')}</p>
              </details>
              <details>
                <summary>{t('GreenGold Stay bir karbon dengeleme ürünü mü?', 'Is GreenGold Stay a carbon offsetting product?')}</summary>
                <p>{t('Hayır. GreenGold Stay karbon kredisi satmaz; misafire konaklamasının karbon etkisini gösterir ve gönüllü katkı imkânı sunar.', 'No. GreenGold Stay does not sell carbon credits; it shows guests the carbon impact of their stay and offers a voluntary contribution.')}</p>
              </details>
              <details>
                <summary>{t('Entegrasyon nasıl yapılır?', 'How does integration work?')}</summary>
                <p>{t('Web sitesi için tek bir betik ve etiket eklenir; misafir ekranı yalnız tanımlı alan adlarında çalışır. Rezervasyon motoru bağlantısı Green Gold ekibiyle birlikte kurulur.', 'Websites add a single script and tag; the guest screen only runs on approved domains. Booking-engine connections are set up together with the Green Gold team.')}</p>
              </details>
              <details>
                <summary>{t('Misafir verisi nasıl korunur?', 'How is guest data protected?')}</summary>
                <p>{t('Misafir ekranı kişisel veri istemez; yalnız anonim etkileşim sayıları tutulur. Her otel yalnız kendi verisine erişir.', 'The guest screen asks for no personal data; only anonymous interaction counts are stored. Each hotel can access only its own data.')}</p>
              </details>
            </div>
          </div>
        </section>

        {/* ---- CTA ---- */}
        <section id="iletisim" className={styles.cta} aria-labelledby="cta-title">
          {og.available && <Image src={og.src} alt="" fill sizes="100vw" className={styles.sectionBg} />}
          <div className={`${styles.ctaInner} ${styles.onImage}`}>
            <div>
              <h2 id="cta-title" className={styles.h2Dark}>{t('GreenGold Stay’i otelinizde değerlendirin.', 'Consider GreenGold Stay for your hotel.')}</h2>
              <p className={styles.leadDark}>{t('Misafir ekranını inceleyin; otel paneli erişimi Green Gold ekibi tarafından tanımlanır.', 'Explore the guest screen; hotel dashboard access is set up by the Green Gold team.')}</p>
            </div>
            <div className={styles.heroActions}>
              <Link href="/demo" className={styles.btnMint}>{t('Demoyu incele', 'Explore the demo')}</Link>
              <Link href="/login" className={styles.btnGhost}>{t('Otel girişi', 'Hotel sign-in')}</Link>
            </div>
          </div>
        </section>
      </main>

      <footer className={styles.footer}>
        <div className={styles.footerInner}>
          <div className={styles.footerBrand}>
            <span className={styles.brand}>
              <Image src={BRAND_LOGO.src} alt="" width={36} height={36} className={styles.brandLogo} />
              <span className={styles.brandNameDark}>GreenGold<span> Stay</span></span>
            </span>
            <p>{t('Oteller için karbon ayak izi ve gönüllü katkı platformu.', 'The carbon footprint and voluntary contribution platform for hotels.')}</p>
          </div>
          <nav aria-label={t('Ürün', 'Product')} className={styles.footerCol}>
            <p className={styles.footerHead}>{t('Ürün', 'Product')}</p>
            <a href="#misafir">{t('Misafir deneyimi', 'Guest experience')}</a>
            <a href="#panel">{t('Otel paneli', 'Hotel dashboard')}</a>
            <a href="#olcum">{t('Ölçüm yöntemi', 'Measurement method')}</a>
            <a href="#sss">{t('Sık sorulan sorular', 'Frequently asked questions')}</a>
          </nav>
          <nav aria-label={t('Erişim', 'Access')} className={styles.footerCol}>
            <p className={styles.footerHead}>{t('Erişim', 'Access')}</p>
            <Link href="/login">{t('Otel girişi', 'Hotel sign-in')}</Link>
            <Link href="/demo">Demo</Link>
            <a href="#iletisim">{t('İletişim', 'Contact')}</a>
          </nav>
        </div>
        <div className={styles.footerBottom}>
          <div className={styles.footerBottomInner}>
            <span>© {new Date().getFullYear()} GreenGold Stay</span>
            <span>{t('Ölçüm altyapısı: 3P Metrics ConnectHub', 'Measurement infrastructure: 3P Metrics ConnectHub')}</span>
            <span>{t('Sayfadaki otel ve rapor verileri örnektir.', 'Hotel and report data on this page are samples.')}</span>
          </div>
        </div>
      </footer>
    </div>
  );
}

/** Misafir ekranının statik örneği (gerçek widget'ın görünümüyle aynı dil; veri temsili). */
function GuestCardSample({ expanded = false, locale = 'tr' }: { expanded?: boolean; locale?: Locale }) {
  const t = (tr: string, en: string) => tx(locale, tr, en);
  return (
    <figure className={expanded ? `${styles.guestCard} ${styles.guestCardStatic}` : styles.guestCard} aria-label={t('Örnek misafir ekranı (temsili veriler)', 'Sample guest screen (illustrative data)')}>
      <div className={styles.gcHead}>
        <span className={styles.gcMark} aria-hidden="true">{t('Ö', 'S')}</span>
        <span>
          <strong>{t('Örnek Otel', 'Sample Hotel')}</strong>
          <small>{t('Sürdürülebilir konaklama', 'Sustainable stay')}</small>
        </span>
        <span className={styles.gcBadge}>{t('Örnek', 'Sample')}</span>
      </div>
      <div className={styles.gcBody}>
        <p className={styles.gcEyebrow}>{t('Gönüllü katkı', 'Voluntary contribution')}</p>
        <p className={styles.gcTitle}>{t('Daha sürdürülebilir bir konaklamayı destekle', 'Support a more sustainable stay')}</p>
        <div className={styles.gcSummary}>
          <div><span>{t('Konaklamanız', 'Your stay')}</span><b>{t('2 gece', '2 nights')}</b></div>
          <div><span>{t('Karbon ayak iziniz', 'Your carbon footprint')}</span><b className={styles.gcBig}>120 <small>kg CO₂e</small></b></div>
        </div>
        {expanded && (
          <>
            <div className={styles.gcOption}>
              <span className={styles.gcCheck} aria-hidden="true">✓</span>
              <span><b>{t('Bu seçeneği tercih ediyorum', 'I am interested in this option')}</b><small>{t('1,50 € × 2 gece', '€1.50 × 2 nights')}</small></span>
            </div>
            <div className={styles.gcTotal}><span>{t('Toplam katkı', 'Total contribution')}</span><b>{t('3,00 €', '€3.00')}</b></div>
          </>
        )}
        <div className={styles.gcBtn}>{t('Tercihimi kaydet', 'Save my preference')}</div>
      </div>
      <figcaption className={styles.gcSig}>
        <Image src={BRAND_LOGO.src} alt="" width={18} height={18} /> {t('Destekleyen:', 'Powered by')} <b>GreenGold Stay</b>
      </figcaption>
    </figure>
  );
}

/** Panel raporunun statik örneği — açıkça "örnek veri" etiketli (KD-6). */
function PanelSample({ locale = 'tr' }: { locale?: Locale }) {
  const t = (tr: string, en: string) => tx(locale, tr, en);
  const days = [32, 41, 38, 55, 47, 29, 22, 44, 51, 60, 58, 40, 35, 49];
  const max = Math.max(...days);
  return (
    <figure className={styles.panelCard} aria-label={t('Örnek otel paneli raporu (temsili veriler)', 'Sample hotel dashboard report (illustrative data)')}>
      <div className={styles.pcHead}>
        <span className={styles.brand}>
          <Image src={BRAND_LOGO.src} alt="" width={26} height={26} className={styles.brandLogo} />
          <b>{t('Örnek Otel · Raporlar', 'Sample Hotel · Reports')}</b>
        </span>
        <span className={styles.pcTag}>{t('Örnek veri', 'Sample data')}</span>
      </div>
      <div className={styles.pcStats}>
        <div><span>{t('Görüntülenme', 'Views')}</span><b>{t('1.240', '1,240')}</b><small>{t('+%12 önceki döneme göre', '+12% vs previous period')}</small></div>
        <div><span>{t('Katkı tercihi', 'Contribution choices')}</span><b>71</b><small>{t('%5,7 uçtan uca oran', '5.7% end-to-end rate')}</small></div>
        <div><span>{t('Emisyon', 'Emissions')}</span><b>{t('8.520', '8,520')} <small>kg CO₂e</small></b><small>{t('seçilen konaklamalar', 'selected stays')}</small></div>
      </div>
      <div className={styles.pcBody}>
        <div>
          <p className={styles.pcLabel}>{t('Günlük görüntülenme', 'Daily views')}</p>
          <div className={styles.pcBars} aria-hidden="true">
            {days.map((d, i) => (
              <span key={i} style={{ height: `${(d / max) * 100}%` }} className={i % 3 === 0 ? styles.pcBarOn : undefined} />
            ))}
          </div>
        </div>
        <div className={styles.pcSide}>
          <p className={styles.pcLabel}>{t('Misafir ekranındaki değer', 'Value on the guest screen')}</p>
          <b>60 <small>{t('kg CO₂e / oda-gece', 'kg CO₂e / room-night')}</small></b>
          <p>{t('Ölçüm ortağının onaylı verisi · Kapsam 1 + 2', 'Measurement partner’s approved data · Scope 1 + 2')}</p>
          <span className={styles.pcLive}>{t('Yayında · Ekim', 'Live · October')}</span>
        </div>
      </div>
    </figure>
  );
}

/** Fotoğraf gelene kadar hero görseli: sakin, doğa odaklı çizim (metin/logo yok). */
function RoomArt() {
  return (
    <svg className={styles.roomArt} viewBox="0 0 620 460" preserveAspectRatio="xMinYMid slice" aria-hidden="true">
      <defs>
        <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#f6efd9" />
          <stop offset="1" stopColor="#dfe9d7" />
        </linearGradient>
        <linearGradient id="wall" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#0f4a46" />
          <stop offset="1" stopColor="#0a393b" />
        </linearGradient>
      </defs>
      <rect width="620" height="460" fill="url(#wall)" />
      {/* Kart sağda durur: pencere ve bitki solda, yatak kartın altında. */}
      <g transform="translate(-140 0)">
      {/* kemerli pencere */}
      <path d="M210 420V180a100 100 0 0 1 200 0v240Z" fill="url(#sky)" />
      <path d="M210 420V180a100 100 0 0 1 200 0v240" fill="none" stroke="#d3a632" strokeWidth="3" />
      <path d="M310 82v338M210 270h200" stroke="#0a393b" strokeOpacity=".18" strokeWidth="3" />
      {/* tepeler ve zeytin */}
      <path d="M210 360c60-40 120-46 200-18v78H210Z" fill="#9fbf96" />
      <path d="M210 390c70-30 140-24 200 0v30H210Z" fill="#6f9a6c" />
      <path d="M352 380c0-50 6-92 2-130" stroke="#5b4a2a" strokeWidth="5" strokeLinecap="round" />
      {[[330, 250], [372, 236], [348, 222], [384, 262], [322, 278], [360, 270]].map(([x, y], i) => (
        <ellipse key={i} cx={x} cy={y} rx="24" ry="10" fill="#3b7256" transform={`rotate(${i % 2 ? -24 : 18} ${x} ${y})`} />
      ))}
      </g>
      <g transform="translate(270 0)">
      {/* yatak ve keten */}
      <rect x="40" y="350" width="250" height="70" rx="12" fill="#f3eee2" />
      <rect x="40" y="338" width="250" height="22" rx="10" fill="#e6dfcd" />
      <rect x="58" y="318" width="80" height="30" rx="10" fill="#ffffff" />
      <rect x="150" y="318" width="80" height="30" rx="10" fill="#ffffff" />
      <rect x="40" y="392" width="250" height="28" rx="6" fill="#3b7256" opacity=".85" />
      </g>
      <g transform="translate(-180 0)">
      {/* lamba ve saksı */}
      <path d="M520 300h40l-10 40h-20Z" fill="#c9a35a" />
      <path d="M540 340v80" stroke="#c9a35a" strokeWidth="3" />
      <rect x="470" y="380" width="44" height="40" rx="6" fill="#d9cdb3" />
      <path d="M492 380c-14-30-6-60 12-74M492 380c10-28 30-40 44-42M492 380c-4-24-26-36-40-36" stroke="#3b7256" strokeWidth="4" fill="none" strokeLinecap="round" />
      </g>
      <rect y="420" width="620" height="40" fill="#c8b48e" />
      <rect y="420" width="620" height="4" fill="#b29d74" />
    </svg>
  );
}
