'use client';

import { PasswordSetupForm } from '../components/PasswordSetupForm';
import { useLocale } from '@/lib/i18n/client';
import { tx } from '@/lib/i18n/locale';

// Davet akışı: yeni yönetici ilk şifresini belirler. Recovery (/reset-password)
// akışından AYRI — davet linki tek kullanımlık ve hassastır.
export default function SetPasswordPage() {
  const locale = useLocale();
  return (
    <PasswordSetupForm
      copy={{
        kicker: tx(locale, 'Hesap etkinleştirme', 'Account activation'),
        title: tx(locale, 'Hesabınızı etkinleştirin', 'Activate your account'),
        intro: tx(locale, 'Panele erişmek için bir şifre belirleyin (en az 8 karakter).', 'Set a password to access the dashboard (at least 8 characters).'),
        invalidLink:
          tx(locale, 'Davet bağlantısı geçersiz veya süresi dolmuş. Bu bağlantı tek kullanımlıktır — operatörden yeni bir davet linki isteyin.', 'The invitation link is invalid or has expired. Each link can be used only once — ask the operator for a new invitation.'),
        invalidLinkHref: '/login',
        invalidLinkLabel: tx(locale, 'Girişe dön', 'Back to sign-in'),
        updateError:
          tx(locale, 'Şifre belirlenemedi. Davet linkinin süresi dolmuş olabilir; operatörden yeni link isteyin.', 'The password could not be set. The invitation may have expired; ask the operator for a new link.'),
        passwordLabel: tx(locale, 'Şifre', 'Password'),
        confirmLabel: tx(locale, 'Şifre (tekrar)', 'Password (again)'),
        submitLabel: tx(locale, 'Şifreyi belirle ve gir', 'Set password and sign in'),
        submittingLabel: tx(locale, 'Kaydediliyor…', 'Saving…'),
        successHref: '/login?welcome=1',
      }}
    />
  );
}
