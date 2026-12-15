'use client';
import { useActionState } from 'react';
import { Button, Notice } from '../ui';
import { ENTRY_IDLE } from '@/lib/connecthub/entry-state';
import type { EntryState } from '@/lib/connecthub';
import styles from './panel.module.css';
import { useLocale } from '@/lib/i18n/client';
import { tx } from '@/lib/i18n/locale';

/**
 * Sonucu belirsiz / takılmış kayıtları KAYITLI değerleriyle yeniden gönderir.
 * Sabit kayıt kimliği sayesinde güvenlidir (mükerrer oluşmaz). `action`
 * yoksa (önizleme) gönderim yapılmaz.
 */
export function ResendUncertainForm({
  count,
  disabled = false,
  action,
}: {
  count: number;
  disabled?: boolean;
  action?: (prev: EntryState, form: FormData) => Promise<EntryState>;
}) {
  const locale = useLocale();
  const t = (tr: string, en: string) => tx(locale, tr, en);
  const [state, formAction, pending] = useActionState<EntryState, FormData>(
    action ?? (async () => ({ status: 'info', message: t('Önizleme: gerçek ekranda belirsiz kayıtlar aynı kimlikle yeniden gönderilir.', 'Preview: on the real screen, records with an unknown outcome are re-sent with the same identifier.') })),
    ENTRY_IDLE,
  );
  return (
    <form action={formAction} className={styles.resendForm}>
      <Notice
        tone="warning"
        title={locale === 'en' ? `${count} record(s) with an unknown outcome` : `${count} kaydın sonucu belirsiz`}
        actions={
          <Button type="submit" size="sm" variant="secondary" disabled={disabled || pending} loading={pending} loadingLabel={t('Gönderiliyor…', 'Sending…')}>
            {t('Güvenle yeniden gönder', 'Re-send safely')}
          </Button>
        }
      >
        {t('Bağlantı yanıt vermeden kesildi. Kayıtlı değerler aynı kimlikle yeniden gönderilir; mükerrer kayıt oluşmaz.', 'The connection dropped before a response. The saved values are re-sent with the same identifier; no duplicate is created.')}
      </Notice>
      {state.status !== 'idle' && !pending && (
        <div className={styles.gapTopSm} aria-live="polite">
          <Notice tone={state.status === 'error' ? 'danger' : state.status === 'confirm' ? 'warning' : state.status}>{state.message}</Notice>
        </div>
      )}
    </form>
  );
}
