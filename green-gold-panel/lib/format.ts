// Panel genelinde sayı biçimleri (TR varsayılan; EN için locale verilir).
import { intlLocale, type Locale } from './i18n/locale';

export const formatNumber = (n: number, locale: Locale = 'tr') => n.toLocaleString(intlLocale(locale));

export const formatPercent = (n: number, locale: Locale = 'tr') =>
  locale === 'en' ? `${n.toLocaleString(intlLocale(locale))}%` : `%${n.toLocaleString('tr-TR')}`;

// En fazla `digits` ondalık; tam sayılarda ondalık göstermez.
export const formatDecimal = (n: number, digits = 1, locale: Locale = 'tr') =>
  n.toLocaleString(intlLocale(locale), {
    minimumFractionDigits: 0,
    maximumFractionDigits: digits,
  });
