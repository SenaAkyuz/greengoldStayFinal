import { createServerClient } from '@supabase/ssr';
import { NextResponse, type NextRequest } from 'next/server';
import { isAuthCookie, sessionCookieOptions } from './cookie-policy';
import { devOnlyPublicPrefixes } from '../dev-only';
import { LOCALE_HEADER, localizePath, splitLocale } from '../i18n/locale';

// Public: oturum gerekmez (giriş, şifre kurtarma, recovery callback, public demo).
const PUBLIC_PREFIXES = [
  '/login',
  '/forgot-password',
  '/reset-password',
  '/set-password',
  '/auth/callback',
  // Public widget önizlemesi — oturumsuz açılır. GUEST-ONLY DEĞİL: girişli
  // kullanıcı da görebilmeli. Yalnızca public GET /widget/config kullanır.
  '/demo',
];

// Yalnız TAM eşleşen herkese açık yollar. `/` = ürün ana sayfası (KD-1):
// girişsiz ziyaretçi ana sayfayı, girişli kullanıcı aynı adreste genel bakışı
// görür (karar sayfada, sunucuda doğrulanmış oturumla verilir).
const PUBLIC_EXACT = ['/'];

// Guest-only: girişliyken panele geri at. Kurtarma sayfaları BURADA OLMAMALI —
// recovery oturumu da "girişli" sayılır; /reset-password'ı guest-only yapmak
// kullanıcıyı yanlışlıkla `/`ye atardı.
const GUEST_ONLY_PREFIXES = ['/login'];

function matchesPrefix(path: string, prefixes: string[]) {
  return prefixes.some((p) => path === p || path.startsWith(p + '/'));
}

/**
 * Güncel @supabase/ssr middleware deseni: oturumu tazeler (cookie senkronu),
 * girişsiz kullanıcıyı /login'e yönlendirir. Cookie akışını BOZMA.
 */
export async function updateSession(request: NextRequest) {
  // Dil: `/en/...` öneki içeriden öneksiz rotaya yeniden yazılır; dil
  // `x-gg-locale` başlığıyla taşınır (istemcinin gönderdiği değer ezilir).
  const { locale, path } = splitLocale(request.nextUrl.pathname);
  const pass = () => {
    const headers = new Headers(request.headers);
    headers.set(LOCALE_HEADER, locale);
    if (locale === 'en') {
      const url = request.nextUrl.clone();
      url.pathname = path;
      return NextResponse.rewrite(url, { request: { headers } });
    }
    return NextResponse.next({ request: { headers } });
  };
  let supabaseResponse = pass();

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) =>
            request.cookies.set(name, value),
          );
          supabaseResponse = pass();
          cookiesToSet.forEach(({ name, value, options }) =>
            supabaseResponse.cookies.set(name, value, sessionCookieOptions(options)),
          );
        },
      },
    },
  );

  // getUser() token'ı sunucuda doğrular — getSession'a göre güvenli.
  const {
    data: { user },
  } = await supabase.auth.getUser();

  // Geliştirme araçları (ör. /tasarim) yalnızca NODE_ENV=development iken
  // oturumsuz açılır; production'da liste boştur.
  const isPublic =
    PUBLIC_EXACT.includes(path) ||
    matchesPrefix(path, [...PUBLIC_PREFIXES, ...devOnlyPublicPrefixes()]);
  const isGuestOnly = matchesPrefix(path, GUEST_ONLY_PREFIXES);

  const finish = (response: NextResponse) => {
    // Migrate existing persistent sessions as soon as they visit the panel.
    if (user) {
      for (const { name, value } of request.cookies.getAll()) {
        if (isAuthCookie(name) && !supabaseResponse.cookies.has(name)) {
          supabaseResponse.cookies.set(name, value, sessionCookieOptions({ path: '/' }));
        }
      }
    }
    if (response !== supabaseResponse) {
      for (const cookie of supabaseResponse.cookies.getAll()) response.cookies.set(cookie);
    }
    if (user || !isPublic || isGuestOnly) response.headers.set('Cache-Control', 'private, no-store');
    return response;
  };

  // Girişsiz kullanıcı korumalı bir sayfaya giderse /login'e at.
  if (!user && !isPublic) {
    const url = request.nextUrl.clone();
    url.pathname = localizePath('/login', locale);
    url.search = '';
    return finish(NextResponse.redirect(url));
  }

  // Girişliyken yalnızca guest-only sayfada (/login) panele geri al.
  // /reset-password guest-only DEĞİL — recovery oturumu burada kalmalı.
  if (user && isGuestOnly) {
    const url = request.nextUrl.clone();
    url.pathname = localizePath('/', locale);
    url.search = '';
    return finish(NextResponse.redirect(url));
  }

  return finish(supabaseResponse);
}
