'use client';
import { RANGE_LABELS, RANGE_LABELS_EN, type RangeKey } from '@/lib/range';
import { useLocale } from '@/lib/i18n/client';
import { SegmentedTabs } from './ui';

const ORDER: RangeKey[] = ['month', '7d', '30d'];

/**
 * Tarih aralığı seçimi (bu ay / 7 gün / 30 gün). G2: görünüm tasarım
 * dilinin `SegmentedTabs` bileşeni; adresler ve davranış aynı
 * (`?range=`, "bu ay" parametresiz).
 */
export function RangePills({
  active,
  basePath = '/',
}: {
  active: RangeKey;
  basePath?: string;
}) {
  const locale = useLocale();
  const labels = locale === 'en' ? RANGE_LABELS_EN : RANGE_LABELS;
  return (
    <SegmentedTabs
      label={locale === 'en' ? 'Date range' : 'Tarih aralığı'}
      activeKey={active}
      items={ORDER.map((key) => ({
        key,
        label: labels[key],
        href: key === 'month' ? basePath : `${basePath}?range=${key}`,
      }))}
    />
  );
}
