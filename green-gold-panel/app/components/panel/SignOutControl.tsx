'use client';
import { useRef, useState } from 'react';
import { signOut } from '../../actions';
import { ConfirmDialog } from '../ui';
import styles from './panel.module.css';
import { useLocale } from '@/lib/i18n/client';
import { tx } from '@/lib/i18n/locale';

/**
 * Oturum kapatma (UX-2.7). Panelde "hesap değiştirmek" = bu tarayıcıdaki
 * oturumu kapatıp başka e-postayla giriş yapmak; aynı anda iki hesap açık
 * tutulmaz. Bunu tek tıkla sürpriz yapmamak için önce onay penceresi açılır.
 */
export function SignOutControl({ variant }: { variant: 'top' | 'side' }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const form = useRef<HTMLFormElement>(null);
  const top = variant === 'top';
  const locale = useLocale();
  const t = (tr: string, en: string) => tx(locale, tr, en);
  return (
    <>
      <form ref={form} action={signOut} className={top ? styles.hideXs : undefined}>
        <button
          type="button"
          className={top ? styles.topAction : styles.sideAction}
          aria-haspopup="dialog"
          onClick={() => setOpen(true)}
        >
          {top ? t('Hesap değiştir', 'Switch account') : t('↪ Güvenli çıkış', '↪ Sign out')}
        </button>
      </form>
      <ConfirmDialog
        open={open}
        busy={busy}
        title={top ? t('Hesap değiştirmek için çıkış yapılır', 'Switching accounts signs you out') : t('Oturum kapatılsın mı?', 'Sign out?')}
        confirmLabel={top ? t('Çıkış yap ve girişe git', 'Sign out and go to sign-in') : t('Çıkış yap', 'Sign out')}
        onCancel={() => setOpen(false)}
        onConfirm={() => {
          setBusy(true);
          form.current?.requestSubmit();
        }}
      >
        <p>
          {t('Bu tarayıcıdaki oturumunuz kapatılır ve giriş sayfasına yönlendirilirsiniz.', 'You will be signed out in this browser and taken to the sign-in page.')}
          {top && t(' Diğer otel hesabının e-posta adresi ve şifresiyle giriş yapın.', ' Sign in with the other hotel account’s email address and password.')}
        </p>
        <p>{t('Kaydetmediğiniz form değişiklikleri kaybolur.', 'Unsaved form changes will be lost.')}</p>
      </ConfirmDialog>
    </>
  );
}
