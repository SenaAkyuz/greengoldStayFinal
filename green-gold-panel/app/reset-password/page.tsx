'use client';

import { PasswordSetupForm } from '../components/PasswordSetupForm';
import { useLocale } from '@/lib/i18n/client';
import { tx } from '@/lib/i18n/locale';

// Recovery akışı: "şifremi unuttum" bağlantısıyla gelen kullanıcı yeni şifre belirler.
export default function ResetPasswordPage() {
  const locale = useLocale();
  return (
    <PasswordSetupForm
      copy={{
        kicker: tx(locale, 'Şifre kurtarma', 'Password recovery'),
        title: tx(locale, 'Yeni şifre belirle', 'Set a new password'),
        intro: tx(locale, 'Hesabın için yeni bir şifre gir (en az 8 karakter).', 'Enter a new password for your account (at least 8 characters).'),
        invalidLink:
          tx(locale, 'Bağlantı geçersiz veya süresi dolmuş. Lütfen yeni bir sıfırlama bağlantısı iste.', 'The link is invalid or has expired. Please request a new reset link.'),
        invalidLinkHref: '/forgot-password',
        invalidLinkLabel: tx(locale, 'Yeni bağlantı iste', 'Request a new link'),
        updateError:
          tx(locale, 'Şifre güncellenemedi. Bağlantının süresi dolmuş olabilir, yeniden isteyin.', 'The password could not be updated. The link may have expired; please request a new one.'),
        passwordLabel: tx(locale, 'Yeni şifre', 'New password'),
        confirmLabel: tx(locale, 'Yeni şifre (tekrar)', 'New password (again)'),
        submitLabel: tx(locale, 'Şifreyi güncelle', 'Update password'),
        submittingLabel: tx(locale, 'Güncelleniyor…', 'Updating…'),
        successHref: '/login?reset=success',
      }}
    />
  );
}
