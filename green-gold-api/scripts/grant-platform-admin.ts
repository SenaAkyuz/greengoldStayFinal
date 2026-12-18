/**
 * Operatör script'i — Supabase Auth kullanıcısını platform yöneticisi yapar
 * (panelde /yonetim/oteller bölümünü görür) ya da yetkisini kaldırır.
 *
 *   npm run grant-platform-admin -- --email ad@greengold.com [--note "operasyon"] [--dry-run]
 *   npm run grant-platform-admin -- --email ad@greengold.com --revoke
 *
 * ⚠️ YALNIZCA LOKAL/OPERATÖR. service_role ile çalışır. Migration 0024 gerekir.
 * Kullanıcı Supabase Auth'ta önceden VAR olmalı; script kullanıcı/şifre oluşturmaz.
 */
import { readFileSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { randomUUID } from 'node:crypto';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import {
  runGrantPlatformAdmin,
  validateGrantInput,
  type GrantDeps,
  type RawGrantInput,
} from './grant-platform-admin.core';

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

function parseArgs(argv: string[]): { raw: RawGrantInput; dryRun: boolean } {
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
  return { dryRun, raw: { email: out.email, note: out.note, revoke } };
}

function makeDeps(db: SupabaseClient): GrantDeps {
  const requestId = randomUUID();
  return {
    findAuthUserIdByEmail: async (email) => {
      for (let page = 1; page <= 50; page++) {
        const { data, error } = await db.auth.admin.listUsers({
          page,
          perPage: 200,
        });
        if (error) throw new Error(`Auth kontrolü başarısız: ${error.message}`);
        const hit = data.users.find(
          (u) => (u.email ?? '').toLowerCase() === email,
        );
        if (hit) return hit.id;
        if (data.users.length < 200) return null;
      }
      return null;
    },
    isPlatformAdmin: async (id) => {
      const { data, error } = await db
        .from('platform_admins')
        .select('auth_user_id')
        .eq('auth_user_id', id)
        .maybeSingle();
      if (error) {
        throw new Error(
          `platform_admins okunamadı (migration 0024 uygulandı mı?): ${error.message}`,
        );
      }
      return !!data;
    },
    insertPlatformAdmin: async (id, note) => {
      const { error } = await db
        .from('platform_admins')
        .insert({ auth_user_id: id, note });
      if (error) throw new Error(`Yetki verilemedi: ${error.message}`);
    },
    deletePlatformAdmin: async (id) => {
      const { error } = await db
        .from('platform_admins')
        .delete()
        .eq('auth_user_id', id);
      if (error) throw new Error(`Yetki kaldırılamadı: ${error.message}`);
    },
    writeAudit: async (row) => {
      const { error } = await db.from('platform_audit_log').insert({
        request_id: requestId,
        actor_kind: 'operator_cli',
        actor_auth_user_id: null,
        action: row.action,
        outcome: row.outcome,
        details: { target_auth_user_id: row.targetAuthUserId },
      });
      if (error) throw new Error(`Denetim kaydı yazılamadı: ${error.message}`);
    },
  };
}

async function main(): Promise<void> {
  loadEnv();
  const { raw, dryRun } = parseArgs(process.argv.slice(2));
  const input = validateGrantInput(raw);

  const url = process.env.SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceKey) {
    throw new Error(
      'SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY gerekli (.env veya ortam).',
    );
  }
  console.log(`Supabase: ${new URL(url).host}`);
  const db = createClient(url, serviceKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  const r = await runGrantPlatformAdmin(input, makeDeps(db), { dryRun });
  const prefix = dryRun ? '🧪 DRY-RUN (yazılmadı): ' : '';
  switch (r.kind) {
    case 'granted':
      console.log(
        `✅ ${prefix}platform yöneticisi yapıldı (auth id ${r.authUserId}).`,
      );
      console.log(
        '   Panelde /yonetim/oteller açılır. Oturum açıksa yeniden yüklemesi yeterli.',
      );
      break;
    case 'already_admin':
      console.log(
        `ℹ️  Zaten platform yöneticisi (auth id ${r.authUserId}). Değişiklik yok.`,
      );
      break;
    case 'revoked':
      console.log(
        `✅ ${prefix}platform yöneticisi yetkisi kaldırıldı (auth id ${r.authUserId}).`,
      );
      break;
    case 'not_admin':
      console.log(
        `ℹ️  Bu kullanıcı platform yöneticisi değil (auth id ${r.authUserId}). Değişiklik yok.`,
      );
      break;
  }
}

main().catch((e: unknown) => {
  console.error(`\n❌ ${e instanceof Error ? e.message : String(e)}\n`);
  process.exit(1);
});
