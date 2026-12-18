/**
 * Operatör script'i — bir otele HotelRunner Store aktivasyon kodu verir.
 *
 *   npm run create-hotelrunner-code -- \
 *     --hotel-key <public_widget_key veya hotel_code> \
 *     [--environment sandbox|production]      (varsayılan sandbox)
 *     [--contact-email <otel yetkilisi>]       (HotelRunner'a uygunluk yanıtında döner)
 *     [--product-code GREENGOLD]               (otelin HotelRunner ekstrasının kodu/adı)
 *     [--expires-days <1-365>]
 *     [--revoke] [--dry-run]
 *
 * Kod panelde Entegrasyon sayfasında da görünür. Kod bir sır değildir, ama
 * yalnız ilgili otelle paylaşılmalıdır (HotelRunner'da başka bir tesise
 * bağlanmasın diye ilk aktivasyondan sonra başka hr_id kabul edilmez).
 *
 * ⚠️ YALNIZCA LOKAL/OPERATÖR. service_role ile çalışır. Migration 0022 gerekir.
 */
import { readFileSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import {
  runCreateHotelRunnerCode,
  validateCodeInput,
  type CodeDeps,
  type RawCodeInput,
} from './create-hotelrunner-code.core';

function loadEnv(): void {
  const p = resolve(__dirname, '..', '.env');
  if (!existsSync(p)) return;
  for (const line of readFileSync(p, 'utf8').split(/\r?\n/)) {
    const m = /^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/.exec(line);
    if (!m || m[1] in process.env) continue;
    let v = m[2].trim();
    if (
      (v.startsWith('"') && v.endsWith('"')) ||
      (v.startsWith("'") && v.endsWith("'"))
    ) {
      v = v.slice(1, -1);
    }
    process.env[m[1]] = v;
  }
}

function parseArgs(argv: string[]): { raw: RawCodeInput; dryRun: boolean } {
  const out: Record<string, string> = {};
  let dryRun = false;
  let revoke = false;
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (!a.startsWith('--')) continue;
    const key = a.slice(2);
    if (key === 'dry-run') {
      dryRun = true;
      continue;
    }
    if (key === 'revoke') {
      revoke = true;
      continue;
    }
    out[key] = argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[++i] : '';
  }
  return {
    dryRun,
    raw: {
      hotelKey: out['hotel-key'],
      environment: out.environment,
      contactEmail: out['contact-email'],
      productCode: out['product-code'],
      expiresDays: out['expires-days'],
      revoke,
    },
  };
}

function makeDeps(db: SupabaseClient): CodeDeps {
  return {
    findHotelByExactKey: async (key) => {
      const byWidgetKey = await db
        .from('hotels')
        .select('id, name')
        .eq('public_widget_key', key)
        .maybeSingle();
      const row =
        byWidgetKey.data ??
        (
          await db
            .from('hotels')
            .select('id, name')
            .eq('hotel_code', key)
            .maybeSingle()
        ).data;
      return row ? { id: row.id as string, name: row.name as string } : null;
    },
    findLiveCode: async (hotelId, environment) => {
      const { data, error } = await db
        .from('hotelrunner_store_activations')
        .select('id, code, status, hr_id')
        .eq('hotel_id', hotelId)
        .eq('environment', environment)
        .neq('status', 'revoked')
        .maybeSingle();
      if (error) {
        throw new Error(
          `Aktivasyon kodları okunamadı (migration 0022 uygulandı mı?): ${error.message}`,
        );
      }
      return data
        ? {
            id: data.id as string,
            code: data.code as string,
            status: data.status as string,
            hrId: (data.hr_id as string | null) ?? null,
          }
        : null;
    },
    insertCode: async (row) => {
      const { error } = await db
        .from('hotelrunner_store_activations')
        .insert(row);
      if (!error) return { inserted: true };
      // 23505: kod çakışması -> çekirdek yeni kodla tekrar dener.
      if (error.code === '23505' && error.message.includes('code')) {
        return { inserted: false };
      }
      throw new Error(`Kod kaydedilemedi: ${error.message}`);
    },
    revokeCode: async (id) => {
      const { error } = await db
        .from('hotelrunner_store_activations')
        .update({ status: 'revoked', updated_at: new Date().toISOString() })
        .eq('id', id);
      if (error) throw new Error(`Kod iptal edilemedi: ${error.message}`);
    },
  };
}

async function main(): Promise<void> {
  loadEnv();
  const { raw, dryRun } = parseArgs(process.argv.slice(2));
  const input = validateCodeInput(raw);

  const url = process.env.SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceKey) {
    throw new Error('SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY gerekli.');
  }
  console.log(`Supabase: ${new URL(url).host} · ortam: ${input.environment}`);
  const db = createClient(url, serviceKey, { auth: { persistSession: false } });

  const result = await runCreateHotelRunnerCode(input, makeDeps(db), {
    dryRun,
  });
  const prefix = dryRun ? '--dry-run: ' : '';
  switch (result.kind) {
    case 'existing':
      console.log(
        `ℹ️  ${result.hotel.name} için geçerli kod zaten var: ${result.code.code} ` +
          `(durum: ${result.code.status}${result.code.hrId ? `, HR_ID ${result.code.hrId}` : ''}). ` +
          'Yenisi için önce --revoke.',
      );
      break;
    case 'created':
      console.log(
        `✅ ${prefix}${result.hotel.name} için HotelRunner Store kodu: ${result.code}` +
          (result.expiresAt ? ` (son geçerlilik ${result.expiresAt})` : '') +
          (dryRun ? ' — kaydedilmedi.' : ''),
      );
      break;
    case 'revoked':
      console.log(
        `✅ ${prefix}${result.hotel.name} kodu iptal edildi: ${result.code.code}. ` +
          'Bağlı entegrasyon (varsa) olduğu gibi kalır; gerekirse ayrıca askıya alın.',
      );
      break;
    case 'nothing_to_revoke':
      console.log(`ℹ️  ${result.hotel.name} için iptal edilecek kod yok.`);
      break;
  }
}

main().catch((e: unknown) => {
  console.error(`❌ ${e instanceof Error ? e.message : String(e)}`);
  process.exit(1);
});
