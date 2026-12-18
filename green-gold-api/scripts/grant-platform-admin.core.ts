/**
 * `grant-platform-admin` operatör script'inin SAF çekirdeği — birim test edilir.
 *
 * Bir Supabase Auth kullanıcısını platform yöneticisi yapar (public.platform_admins,
 * migration 0024) ya da yetkisini kaldırır. Kullanıcı önce Supabase Auth'ta
 * VAR olmalı (Dashboard → Authentication → Add user / Invite) — script kullanıcı
 * oluşturmaz, şifre görmez.
 *
 * Denetim: her değişiklik platform_audit_log'a 'operator_cli' olarak yazılır
 * (yalnız hedef kullanıcının id'si; e-posta YAZILMAZ). Kayıt yazılamazsa
 * değişiklik YAPILMAZ.
 */

export interface RawGrantInput {
  email?: string;
  note?: string;
  revoke?: boolean;
}

export interface GrantInput {
  email: string;
  note: string | null;
  revoke: boolean;
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function validateGrantInput(raw: RawGrantInput): GrantInput {
  const email = (raw.email ?? '').trim().toLowerCase();
  if (!EMAIL_RE.test(email))
    throw new Error('Geçerli bir e-posta zorunlu (--email).');
  const note = (raw.note ?? '').trim();
  if (note.length > 200)
    throw new Error('--note en fazla 200 karakter olabilir.');
  return { email, note: note || null, revoke: raw.revoke === true };
}

export interface GrantDeps {
  findAuthUserIdByEmail(email: string): Promise<string | null>;
  isPlatformAdmin(authUserId: string): Promise<boolean>;
  insertPlatformAdmin(authUserId: string, note: string | null): Promise<void>;
  deletePlatformAdmin(authUserId: string): Promise<void>;
  /** platform_audit_log'a operator_cli satırı. Hata fırlatırsa değişiklik yapılmaz. */
  writeAudit(row: {
    action: 'platform_admin.grant' | 'platform_admin.revoke';
    outcome: 'attempt' | 'success';
    targetAuthUserId: string;
  }): Promise<void>;
}

export type GrantResult =
  | { kind: 'granted'; authUserId: string }
  | { kind: 'already_admin'; authUserId: string }
  | { kind: 'revoked'; authUserId: string }
  | { kind: 'not_admin'; authUserId: string };

export async function runGrantPlatformAdmin(
  input: GrantInput,
  deps: GrantDeps,
  opts: { dryRun: boolean } = { dryRun: false },
): Promise<GrantResult> {
  const id = await deps.findAuthUserIdByEmail(input.email);
  if (!id) {
    throw new Error(
      'Bu e-postayla Supabase Auth kullanıcısı yok. Önce Dashboard → Authentication ' +
        'üzerinden kullanıcıyı davet edin, şifresini kendisi belirlesin; sonra tekrar çalıştırın.',
    );
  }
  const already = await deps.isPlatformAdmin(id);

  if (input.revoke) {
    if (!already) return { kind: 'not_admin', authUserId: id };
    if (!opts.dryRun) {
      const action = 'platform_admin.revoke';
      await deps.writeAudit({
        action,
        outcome: 'attempt',
        targetAuthUserId: id,
      });
      await deps.deletePlatformAdmin(id);
      await deps.writeAudit({
        action,
        outcome: 'success',
        targetAuthUserId: id,
      });
    }
    return { kind: 'revoked', authUserId: id };
  }

  if (already) return { kind: 'already_admin', authUserId: id };
  if (!opts.dryRun) {
    const action = 'platform_admin.grant';
    await deps.writeAudit({ action, outcome: 'attempt', targetAuthUserId: id });
    await deps.insertPlatformAdmin(id, input.note);
    await deps.writeAudit({ action, outcome: 'success', targetAuthUserId: id });
  }
  return { kind: 'granted', authUserId: id };
}
