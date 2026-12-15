import { type NextRequest } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { getApiBaseUrl } from '@/lib/api';
import { normalizeRange } from '@/lib/range';
import { getLocale } from '@/lib/i18n/server';
import { tx } from '@/lib/i18n/locale';

/** API'nin Türkçe CSV etiketlerinin İngilizce karşılıkları (yalnız /en). */
const CSV_EN: [string, string][] = [
  ['Dönüşüm % (seçim yapan oturum / görüntüleyen oturum)', 'Conversion % (sessions with a choice / sessions with a view)'],
  ['Katkı niyeti (katkı butonuna basan tekil oturum; ödeme değil)', 'Contribution intent (unique sessions that pressed the contribution button; not a payment)'],
  ['Seçilen konaklamaların emisyonu (kg CO₂e)', 'Emissions of selected stays (kg CO₂e)'],
  ['Katkı butonu tıklaması', 'Contribution button clicks'],
  ['Günlük etkileşim', 'Daily engagement'],
  ['Katkı butonu', 'Contribution button'],
  ['Tekil oturum', 'Unique sessions'],
  ['Görüntülenme', 'Views'],
  ['Dönem', 'Period'],
  ['Tarih', 'Date'],
  ['Seçim', 'Choices'],
  ['Özet', 'Summary'],
];

function translateCsv(csv: string): string {
  return csv
    .split(/\r?\n/)
    .map((line) => {
      // Günlük tablo başlığı: her hücre ayrı çevrilir.
      if (line.startsWith('Tarih;')) {
        return line
          .split(';')
          .map((cell) => CSV_EN.find(([tr]) => tr === cell)?.[1] ?? cell)
          .join(';');
      }
      for (const [tr, en] of CSV_EN) {
        if (line.startsWith(tr) || line.startsWith(`"${tr}`)) return line.replace(tr, en);
      }
      return line;
    })
    .join('\r\n');
}

/**
 * CSV indirmeyi server üzerinden proxy'ler: token yalnızca sunucuda kullanılır,
 * tarayıcı URL'sinde key/token sızmaz. Tarayıcı sadece /raporlar/export?range=..
 * adresini çağırır.
 */
export async function GET(request: NextRequest) {
  const supabase = await createClient();
  const {
    data: { session },
  } = await supabase.auth.getSession();
  const token = session?.access_token;
  const locale = await getLocale();
  if (!token) {
    return new Response(tx(locale, 'Oturum bulunamadı.', 'Session not found.'), { status: 401 });
  }

  const range = normalizeRange(
    request.nextUrl.searchParams.get('range') ?? undefined,
  );

  const apiRes = await fetch(
    `${getApiBaseUrl()}/dashboard/export.csv?range=${encodeURIComponent(range)}`,
    {
      headers: { Authorization: `Bearer ${token}` },
      cache: 'no-store',
    },
  );

  if (!apiRes.ok) {
    return new Response(tx(locale, 'Rapor indirilemedi. API çalışıyor mu?', 'The report could not be downloaded. Is the API running?'), {
      status: 502,
    });
  }

  const raw = await apiRes.arrayBuffer();
  const body =
    locale === 'en'
      ? '\uFEFF' + translateCsv(new TextDecoder('utf-8').decode(raw))
      : raw;
  return new Response(body, {
    headers: {
      'Content-Type':
        apiRes.headers.get('content-type') ?? 'text/csv; charset=utf-8',
      'Content-Disposition':
        apiRes.headers.get('content-disposition') ??
        'attachment; filename="green-gold.csv"',
      'Cache-Control': 'no-store',
    },
  });
}
