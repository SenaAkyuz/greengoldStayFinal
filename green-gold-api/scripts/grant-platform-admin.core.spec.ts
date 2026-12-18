import {
  runGrantPlatformAdmin,
  validateGrantInput,
  type GrantDeps,
} from './grant-platform-admin.core';

function makeDeps(
  opts: { userId?: string | null; admin?: boolean; auditFails?: boolean } = {},
) {
  const calls: string[] = [];
  const audits: Array<{
    action: string;
    outcome: string;
    targetAuthUserId: string;
  }> = [];
  const deps: GrantDeps = {
    findAuthUserIdByEmail: () =>
      Promise.resolve(opts.userId === undefined ? 'u-1' : opts.userId),
    isPlatformAdmin: () => Promise.resolve(opts.admin ?? false),
    insertPlatformAdmin: (id, note) => {
      calls.push(`insert:${id}:${note}`);
      return Promise.resolve();
    },
    deletePlatformAdmin: (id) => {
      calls.push(`delete:${id}`);
      return Promise.resolve();
    },
    writeAudit: (row) => {
      if (opts.auditFails) return Promise.reject(new Error('audit down'));
      audits.push(row);
      return Promise.resolve();
    },
  };
  return { deps, calls, audits };
}

describe('grant-platform-admin çekirdeği', () => {
  it('e-postayı doğrular ve küçük harfe çevirir', () => {
    expect(validateGrantInput({ email: ' A@GreenGold.com ' }).email).toBe(
      'a@greengold.com',
    );
    expect(() => validateGrantInput({ email: 'yok' })).toThrow(/e-posta/);
    expect(() =>
      validateGrantInput({ email: 'a@b.co', note: 'x'.repeat(201) }),
    ).toThrow(/200/);
  });

  it('Auth kullanıcısı yoksa reddeder, hiçbir şey yazmaz', async () => {
    const { deps, calls, audits } = makeDeps({ userId: null });
    await expect(
      runGrantPlatformAdmin(validateGrantInput({ email: 'a@b.co' }), deps),
    ).rejects.toThrow(/Auth kullanıcısı yok/);
    expect(calls).toEqual([]);
    expect(audits).toEqual([]);
  });

  it('yetki verir; önce attempt sonra success denetim satırı (e-posta yok)', async () => {
    const { deps, calls, audits } = makeDeps();
    const r = await runGrantPlatformAdmin(
      validateGrantInput({ email: 'a@b.co', note: 'ilk yönetici' }),
      deps,
    );
    expect(r).toEqual({ kind: 'granted', authUserId: 'u-1' });
    expect(calls).toEqual(['insert:u-1:ilk yönetici']);
    expect(audits.map((a) => a.outcome)).toEqual(['attempt', 'success']);
    expect(JSON.stringify(audits)).not.toContain('a@b.co');
  });

  it('denetim kaydı yazılamazsa yetki VERİLMEZ', async () => {
    const { deps, calls } = makeDeps({ auditFails: true });
    await expect(
      runGrantPlatformAdmin(validateGrantInput({ email: 'a@b.co' }), deps),
    ).rejects.toThrow(/audit down/);
    expect(calls).toEqual([]);
  });

  it('zaten yöneticiyse değişiklik yok; dry-run yazmaz', async () => {
    const a = makeDeps({ admin: true });
    expect(
      await runGrantPlatformAdmin(
        validateGrantInput({ email: 'a@b.co' }),
        a.deps,
      ),
    ).toEqual({ kind: 'already_admin', authUserId: 'u-1' });
    expect(a.calls).toEqual([]);

    const b = makeDeps();
    expect(
      await runGrantPlatformAdmin(
        validateGrantInput({ email: 'a@b.co' }),
        b.deps,
        {
          dryRun: true,
        },
      ),
    ).toEqual({ kind: 'granted', authUserId: 'u-1' });
    expect(b.calls).toEqual([]);
    expect(b.audits).toEqual([]);
  });

  it('--revoke yetkiyi kaldırır; yönetici değilse no-op', async () => {
    const a = makeDeps({ admin: true });
    expect(
      await runGrantPlatformAdmin(
        validateGrantInput({ email: 'a@b.co', revoke: true }),
        a.deps,
      ),
    ).toEqual({ kind: 'revoked', authUserId: 'u-1' });
    expect(a.calls).toEqual(['delete:u-1']);
    expect(a.audits.map((x) => x.action)).toEqual([
      'platform_admin.revoke',
      'platform_admin.revoke',
    ]);

    const b = makeDeps({ admin: false });
    expect(
      await runGrantPlatformAdmin(
        validateGrantInput({ email: 'a@b.co', revoke: true }),
        b.deps,
      ),
    ).toEqual({ kind: 'not_admin', authUserId: 'u-1' });
    expect(b.calls).toEqual([]);
  });
});
