'use client';
import { useActionState, useState } from 'react';
import { Button, Card, Field, Notice, TextInput } from '../ui';
import { planSubmission } from '@/lib/connecthub/logic';
import { ENTRY_IDLE } from '@/lib/connecthub/entry-state';
import type { EntryState } from '@/lib/connecthub';
import { formatNumber } from '@/lib/carbon-ui/status';
import styles from './panel.module.css';
import { useLocale } from '@/lib/i18n/client';
import { tx } from '@/lib/i18n/locale';

type EntryAction = (prev: EntryState, form: FormData) => Promise<EntryState>;

/**
 * DÖNEM — 1 · Doluluk (tüketim gönderiminden AYRI form ve eylem).
 *
 * Yalnız yerel `carbon_periods` satırına yazılır; ölçüm ortağına hiçbir şey
 * gönderilmez ve 3pmetrics anahtarı gerekmez. Değer hesap adımında
 * (oda-gece başına emisyon) kullanılır. `action` yoksa (önizleme) yalnız
 * doğrulama çalışır.
 */
export function OccupancyForm({
  occupancy,
  maxOccupancy,
  disabled = false,
  disabledReason,
  action,
}: {
  occupancy: number | null;
  maxOccupancy?: number;
  disabled?: boolean;
  disabledReason?: string | null;
  action?: EntryAction;
}) {
  const locale = useLocale();
  const t = (tr: string, en: string) => tx(locale, tr, en);
  const [value, setValue] = useState(occupancy !== null ? String(occupancy) : '');
  const previewAction: EntryAction = async () => {
    const plan = planSubmission({ drafts: [], items: [], existing: [], occupancy: value, maxOccupancy, now: new Date(), locale });
    if (!value.trim()) return { status: 'error', message: t('Dolu oda-gece sayısını girin.', 'Enter the number of occupied room-nights.') };
    if (plan.errors.length) return { status: 'error', message: plan.errors[0].message };
    return { status: 'info', message: t('Önizleme: gerçek ekranda bu değer kaydedilir. Ölçüm ortağına bir şey gönderilmez.', 'Preview: on the real screen this value is saved. Nothing is sent to the measurement partner.') };
  };
  const [state, formAction, pending] = useActionState<EntryState, FormData>(action ?? previewAction, ENTRY_IDLE);
  const fieldError = state.status === 'error' ? state.issues?.find((i) => i.item_id === 'occupancy')?.message ?? state.message : undefined;

  return (
    <Card as="section" aria-labelledby="occ-title" className={styles.inlineCard}>
      <div>
        <h2 id="occ-title" className={styles.h3}>{t('1 · Doluluk', '1 · Occupancy')}</h2>
        <p className={styles.small}>
          {t('Bu ay satılan (dolu) oda-gece sayısı. PMS’inizin aylık doluluk raporunda bulunur. Yalnız panelde saklanır; ölçüm ortağına gönderilmez.', 'The number of room-nights sold (occupied) this month. You will find it in your PMS’s monthly occupancy report. It is stored only in the dashboard and is not sent to the measurement partner.')}
        </p>
      </div>
      <form action={formAction} noValidate className={styles.occForm}>
        <fieldset disabled={disabled} className={styles.fieldset}>
          <div className={styles.occRow}>
            <Field
              id="occupancy"
              label={t('Dolu oda-gece', 'Occupied room-nights')}
              hint={maxOccupancy ? (locale === 'en' ? `At most ${formatNumber(maxOccupancy, 0, locale)} (rooms × days).` : `En fazla ${formatNumber(maxOccupancy)} (oda × gün).`) : t('Tesis profilindeki oda sayısıyla kontrol edilir.', 'Checked against the number of rooms in the property profile.')}
              error={fieldError}
            >
              {(c) => (
                <TextInput {...c} name="occupancy" numeric inputMode="numeric" value={value} onChange={(e) => setValue(e.target.value)} />
              )}
            </Field>
            <Button type="submit" variant="secondary" disabled={disabled || pending} loading={pending} loadingLabel={t('Kaydediliyor…', 'Saving…')}>
              {t('Doluluğu kaydet', 'Save occupancy')}
            </Button>
          </div>
        </fieldset>
        {disabled && disabledReason && <Notice tone="info">{disabledReason}</Notice>}
        {state.status !== 'idle' && state.status !== 'error' && !pending && (
          <div aria-live="polite">
            <Notice tone={state.status === 'confirm' ? 'info' : state.status}>{state.message}</Notice>
          </div>
        )}
      </form>
    </Card>
  );
}
