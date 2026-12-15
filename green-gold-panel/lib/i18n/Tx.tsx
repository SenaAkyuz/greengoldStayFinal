'use client';

import { useLocale } from './client';

/**
 * İki dilli metin parçası. Sunucu bileşenlerinde de kullanılabilir (yalnız
 * metin alır): `<Tx tr="Genel bakış" en="Overview" />`.
 */
export function Tx({ tr, en }: { tr: string; en: string }) {
  return useLocale() === 'en' ? en : tr;
}
