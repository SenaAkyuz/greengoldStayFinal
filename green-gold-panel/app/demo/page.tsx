import Image from 'next/image';
import Link from '@/lib/i18n/link';
import { BRAND_LOGO } from '@/lib/marketing-assets';
import { DEMO_WIDGET_PREVIEW } from '@/lib/demo/dataset';
import type { Metadata } from 'next';
import { getApiBaseUrl } from '@/lib/api';
import { GuestDemoWidget } from '../components/GuestDemoWidget';
import { getLocale } from '@/lib/i18n/server';
import { tx } from '@/lib/i18n/locale';
import { LanguageSwitch } from '@/lib/i18n/LanguageSwitch';

export async function generateMetadata(): Promise<Metadata> {
  const locale = await getLocale();
  return {
    title: tx(locale, 'Misafir ekranı demosu · GreenGold Stay', 'Guest screen demo · GreenGold Stay'),
    description: tx(locale, 'GreenGold Stay misafir ekranının canlı önizlemesi (temsili veriler).', 'Live preview of the GreenGold Stay guest screen (illustrative data).'),
    alternates: { languages: { tr: '/demo', en: '/en/demo' } },
  };
}

// PUBLIC sayfa: auth YOK, getUser() YOK, oturum token'ı KULLANILMAZ.
// Tek veri kaynağı, widget'ın kendi public GET /widget/config?key=... çağrısıdır.
// Demo key tasarımı gereği public (embed kodunda zaten görünür; hassas değil).
export default async function DemoPage() {
  const locale = await getLocale();
  const t = (tr: string, en: string) => tx(locale, tr, en);
  const demoKey = process.env.NEXT_PUBLIC_DEMO_WIDGET_KEY;
  const apiBase = getApiBaseUrl();

  return (
    <main className="flex-1 bg-[var(--ds-color-bg-soft)]">
      {/* Üst bar (public — panel shell'i değil) */}
      <header className="border-b border-[var(--ds-color-border)] bg-white/80 backdrop-blur">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-3 px-4 py-4 sm:px-8">
          <Link href="/" className="flex shrink-0 items-center gap-2 sm:gap-2.5 rounded-lg no-underline focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ds-color-data-1)]/40" aria-label={t('GreenGold Stay ana sayfa', 'GreenGold Stay home')}>
            <Image src={BRAND_LOGO.src} alt="" width={40} height={40} className="h-8 w-8 rounded-full sm:h-10 sm:w-10" priority />
            <div className="leading-tight">
              <div className="whitespace-nowrap text-base font-bold sm:text-lg tracking-[-0.055em] text-[var(--ds-color-heading)]">
                GreenGold<span className="font-normal"> Stay</span>
              </div>
              <div className="whitespace-nowrap text-xs text-neutral-500">{t('Misafir ekranı demosu', 'Guest screen demo')}</div>
            </div>
          </Link>
          <div className="flex items-center gap-2 sm:gap-3">
          <LanguageSwitch />
          <Link
            href="/login"
            className="inline-flex min-h-[40px] items-center whitespace-nowrap rounded-full bg-[var(--ds-palette-pine-700)] px-3 text-[13px] font-semibold sm:min-h-[44px] sm:px-4 sm:text-sm text-white transition hover:bg-[var(--ds-color-heading)] focus:outline-none focus:ring-2 focus:ring-[var(--ds-color-data-1)]/40"
          >
            <span className="hidden sm:inline">{t('Paneli görüntüle', 'View the dashboard')}</span>
            <span className="sm:hidden">{t('Giriş', 'Sign in')}</span>
          </Link>
          </div>
        </div>
      </header>

      <div className="mx-auto max-w-5xl px-5 py-10 sm:px-8 sm:py-14">
        {/* Hero / kısa anlatım */}
        <div className="max-w-2xl">
          <div className="text-[11px] font-bold uppercase tracking-[0.18em] text-[var(--ds-palette-pine-600)]">
{t('Misafir deneyimi önizlemesi', 'Guest experience preview')}
          </div>
          <h1 className="mt-3 font-sans tracking-tight text-4xl font-medium tracking-tight text-[var(--ds-color-heading)] sm:text-5xl">
{t('Misafirin gördüğü sürdürülebilirlik adımı', 'The sustainability step your guests see')}
          </h1>
          <p className="mt-4 text-sm leading-relaxed text-[var(--ds-color-text-muted)] sm:text-base">
{t('GreenGold Stay misafir ekranı, otelin rezervasyon adımına yerleşir: misafir konaklamasının karbon ayak izini görür ve dilerse gönüllü katkı seçeneğini tercih eder. Aşağıdaki önizleme canlıdır; değerler temsilidir.', 'The GreenGold Stay guest screen sits inside the hotel’s booking step: guests see the carbon footprint of their stay and can choose a voluntary contribution. The preview below is live; the values are illustrative.')}
          </p>
          <p className="mt-3 inline-flex items-center gap-2 rounded-full border border-[var(--ds-color-border)] bg-white px-3.5 py-1.5 text-xs font-medium text-[var(--ds-color-text-muted)]">
{t('Giriş yapmadan inceleyebilirsiniz — hesap gerekmez.', 'No sign-in needed — explore it without an account.')}
          </p>
        </div>

        {/* Zorunlu dürüstlük ibareleri — her madde ayrı ayrı görünür. */}
        <section
          aria-labelledby="durustluk-basligi"
          className="mt-7 rounded-2xl border border-[var(--ds-color-border)] bg-[var(--ds-palette-sage-50)] px-5 py-4"
        >
          <h2
            id="durustluk-basligi"
            className="text-[11px] font-bold uppercase tracking-[0.16em] text-[var(--ds-palette-pine-700)]"
          >
{t('Bu sayfa hakkında', 'About this page')}
          </h2>
          <ul className="mt-3 grid gap-2 text-xs leading-relaxed text-[var(--ds-palette-pine-700)] sm:grid-cols-2">
            {[
              t('Bu bir önizlemedir.', 'This is a preview.'),
              t('Etkileşimler raporlara yansımaz.', 'Interactions are not counted in reports.'),
              t('Ödeme alınmaz.', 'No payment is taken.'),
              t('Doğrulanmış karbon dengelemesi değildir.', 'This is not verified carbon offsetting.'),
            ].map((line) => (
              <li key={line} className="flex items-start gap-2">
                <span aria-hidden="true" className="mt-[3px] text-[var(--ds-palette-pine-600)]">
                  •
                </span>
                <span>{line}</span>
              </li>
            ))}
          </ul>
        </section>

        {/* Canlı önizleme veya nazik "kullanılamıyor" mesajı */}
        {demoKey ? (
          <div className="mt-8">
            <GuestDemoWidget
              publicKey={demoKey}
              apiBase={apiBase}
              allowStoredPreview={false}
              fixedPreview={DEMO_WIDGET_PREVIEW}
              initialNights={2}
              initialLang={locale}
            />
          </div>
        ) : (
          <div className="mt-8 rounded-2xl border border-[var(--ds-color-border)] bg-white p-8 text-center">
            <div className="font-sans tracking-tight text-xl text-[var(--ds-color-heading)]">
{t('Demo şu an kullanılamıyor', 'The demo is not available right now')}
            </div>
            <p className="mx-auto mt-2 max-w-md text-sm text-neutral-500">
{t('Widget önizlemesi geçici olarak devre dışı. Lütfen daha sonra tekrar deneyin ya da paneli görüntüleyin.', 'The widget preview is temporarily disabled. Please try again later or view the dashboard.')}
            </p>
            <Link
              href="/login"
              className="mt-5 inline-flex min-h-[44px] items-center rounded-full bg-[var(--ds-palette-pine-700)] px-5 text-sm font-semibold text-white transition hover:bg-[var(--ds-color-heading)] focus:outline-none focus:ring-2 focus:ring-[var(--ds-color-data-1)]/40"
            >
{t('Paneli görüntüle', 'View the dashboard')}
            </Link>
          </div>
        )}

        {/* Nasıl çalışır? */}
        <section aria-labelledby="nasil-calisir" className="mt-12">
          <div className="text-[11px] font-bold uppercase tracking-[0.18em] text-[var(--ds-palette-pine-600)]">
{t('Üç adım', 'Three steps')}
          </div>
          <h2
            id="nasil-calisir"
            className="mt-2 font-sans tracking-tight text-3xl font-medium tracking-tight text-[var(--ds-color-heading)]"
          >
{t('Nasıl çalışır?', 'How does it work?')}
          </h2>

          <ol className="mt-6 grid gap-4 sm:grid-cols-3">
            {[
              {
                t: t('Misafir karbon etkisini görür', 'Guests see the carbon impact'),
                d: t('Konaklamanın karbon etkisi, checkout akışının içinde gösterilir.', 'The carbon impact of the stay is shown inside the checkout flow.'),
              },
              {
                t: t('İsterse katkı adımını seçer', 'They can choose to contribute'),
                d: t('Katkı adımı tamamen isteğe bağlıdır; misafir seçmeden de devam edebilir.', 'Contributing is entirely optional; guests can continue without it.'),
              },
              {
                t: t('Otel eğilimi panelden izler', 'The hotel follows the trend'),
                d: t('Görüntülenme, seçim ve dönüşüm özeti otel panelinde toplanır.', 'Views, choices and conversion are summarised in the hotel dashboard.'),
              },
            ].map((s, i) => (
              <li key={s.t} className="gg-card p-5">
                <span className="grid h-9 w-9 place-items-center rounded-full bg-[var(--ds-palette-sage-50)] font-semibold text-[var(--ds-palette-pine-600)] tabular-nums">
                  {i + 1}
                </span>
                <div className="mt-3 text-sm font-semibold text-[var(--ds-color-heading)]">
                  {s.t}
                </div>
                <p className="mt-1.5 text-xs leading-relaxed text-[var(--ds-color-text-muted)]">
                  {s.d}
                </p>
              </li>
            ))}
          </ol>

          <p className="mt-4 rounded-xl border border-[var(--ds-palette-gold-100)] bg-[var(--ds-palette-gold-100)] px-4 py-3 text-xs leading-relaxed text-[var(--ds-palette-gold-700)]">
            <strong>{t('Katkı seçimi bir ödeme değildir.', 'Choosing to contribute is not a payment.')}</strong>{' '}
            {t('Misafir katkı adımını seçtiğinde herhangi bir tahsilat yapılmaz; bu yalnızca bir eğilim sinyalidir.', 'Nothing is charged when a guest chooses the contribution step; it is only a signal of intent.')}
          </p>
        </section>

        {/* CTA */}
        <div className="mt-10 rounded-2xl border border-[var(--ds-color-border)] bg-white px-6 py-6 sm:flex sm:items-center sm:justify-between">
          <div>
            <div className="font-sans tracking-tight text-lg text-[var(--ds-color-heading)]">
{t('Otel panelini görmek ister misiniz?', 'Would you like to see the hotel dashboard?')}
            </div>
            <p className="mt-1 text-sm text-neutral-500">
{t('Etkileşim, dönüşüm ve karbon özetini demo hesabıyla inceleyin.', 'Explore engagement, conversion and the carbon summary with the demo account.')}
            </p>
          </div>
          <Link
            href="/login"
            className="mt-4 inline-flex min-h-[44px] items-center rounded-full bg-[var(--ds-palette-pine-700)] px-5 text-sm font-semibold text-white transition hover:bg-[var(--ds-color-heading)] focus:outline-none focus:ring-2 focus:ring-[var(--ds-color-data-1)]/40 sm:mt-0"
          >
{t('Paneli görüntüle', 'View the dashboard')}
          </Link>
        </div>
      </div>
    </main>
  );
}
