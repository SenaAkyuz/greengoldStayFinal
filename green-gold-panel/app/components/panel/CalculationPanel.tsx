'use client';
import { useActionState, useMemo, useRef, useState } from 'react';
import { Button, Card, CardHeader, ConfirmDialog, Notice, StatusPill } from '../ui';
// İstemci bileşeni: değerler alt modüllerden alınır (barrel sunucu istemcisini de içerir).
import { guestDisclosure } from '@/lib/connecthub/logic';
import {
  CALC_IDLE,
  PUBLISH_IDLE,
  explainResult,
  explainStored,
  priceComparison,
  resultSource,
  storedToResult,
} from '@/lib/connecthub/result';
import type { CalcState, CalculatePeriodResult, PublishState, StoredMeasurement } from '@/lib/connecthub';
import { CalculationResultView } from './CalculationResultView';
import styles from './panel.module.css';
import { useLocale } from '@/lib/i18n/client';
import { tx } from '@/lib/i18n/locale';

type CalcAction = (prev: CalcState, form: FormData) => Promise<CalcState>;
type PublishAction = (prev: PublishState, form: FormData) => Promise<PublishState>;

export interface CurrentPrice {
  amount_per_night: number;
  currency: string;
  estimated_co2_per_night_kg: number;
}

/**
 * 4 · HESAP ve 5 · MİSAFİR EKRANI.
 *
 * "Hesapla" açık bir eylemdir (sayfa açılışında sağlayıcıya istek atılmaz).
 * Yayın düğmesi yalnız `publishGate` izin verirse etkindir; sunucu eylemi
 * hesabı yeniden çalıştırıp kapıyı tekrar kontrol eder, backend de ayrıca
 * 409 ile korur. Mevcut widget fiyatı yalnız başarılı aktivasyonla değişir.
 * `calcAction` yoksa (önizleme) `previewResult` gösterilir, hiçbir şey
 * kaydedilmez.
 *
 * Kaydedilmiş ölçüm (`stored`, salt okuma ucu) sayfa açılışında gösterilir;
 * yeni hesap yapılınca ekrandaki sonucun kaynağı rozetle ayrılır:
 * "Kaydedilmiş ölçüm" ↔ "Yalnız önizleme · kaydedilmedi".
 */
export function CalculationPanel({
  period,
  periodLabel,
  occupied,
  current,
  disabledReason,
  hasStoredMeasurement,
  stored = null,
  storedError = null,
  calcAction,
  publishAction,
  previewResult,
}: {
  period: string;
  periodLabel: string;
  occupied: number | null;
  current: CurrentPrice | null;
  disabledReason?: string | null;
  hasStoredMeasurement: boolean;
  /** Dönemin kaydedilmiş ölçümü (GET …/measurement); yoksa null. */
  stored?: StoredMeasurement | null;
  storedError?: string | null;
  calcAction?: CalcAction;
  publishAction?: PublishAction;
  previewResult?: CalculatePeriodResult;
}) {
  const locale = useLocale();
  const t = (tr: string, en: string) => tx(locale, tr, en);
  const [calc, runCalc, calculating] = useActionState<CalcState, FormData>(
    calcAction ?? (async () => (previewResult ? { status: 'result', result: previewResult } : { status: 'error', message: t('Önizleme sonucu yok.', 'No preview result.') })),
    CALC_IDLE,
  );
  const [pub, runPublish, publishing] = useActionState<PublishState, FormData>(
    publishAction ?? (async () => ({ status: 'error', message: t('Önizlemede yayın yapılmaz.', 'Nothing is published in the preview.') })),
    PUBLISH_IDLE,
  );
  const [confirm, setConfirm] = useState(false);
  const publishRef = useRef<HTMLFormElement>(null);
  const fresh = calc.status === 'result' && calc.result ? calc.result : null;
  const fromStored = !fresh && !!stored;
  const shown = fresh ?? (stored ? storedToResult(stored, period) : null);
  const model = useMemo(
    () =>
      fresh
        ? explainResult(fresh, periodLabel, occupied, locale)
        : stored
          ? explainStored(stored, period, periodLabel, occupied, locale)
          : null,
    [fresh, stored, period, periodLabel, occupied, locale],
  );
  const source = shown ? resultSource(shown, stored, fromStored, locale) : null;
  const pricing = shown && (shown.status === 'calculated' || shown.status === 'preview_only') ? shown.pricing : null;
  const cmp = priceComparison(current, pricing, locale);
  // UX-3.10: bu ölçüm zaten misafir ekranındaysa yeniden aktivasyon istenmez.
  const isLive =
    (!!stored?.is_active && !!model?.measurementId && stored.id === model.measurementId) ||
    pub.status === 'success';
  const canPublish = !!model?.gate.allowed && !!model.measurementId && !!publishAction && !isLive;

  return (
    <Card as="section" aria-labelledby="calc-title">
      <CardHeader
        id="calc-title"
        title={t('5 · Hesap ve misafir ekranı', '5 · Calculation and guest screen')}
        description={t('Ölçüm ortağımızdaki onaylı kayıtlar ve envanter faktörleriyle hesaplanır. Hesaplamak misafir ekranını değiştirmez.', 'Calculated with the approved records and inventory factors held by our measurement partner. Calculating does not change the guest screen.')}
        actions={
          <form action={runCalc}>
            <Button type="submit" disabled={!!disabledReason || calculating} loading={calculating} loadingLabel={t('Hesaplanıyor…', 'Calculating…')}>
              {model ? t('Yeniden hesapla', 'Recalculate') : t('Hesapla', 'Calculate')}
            </Button>
          </form>
        }
      />
      <div className={styles.stack}>
        {disabledReason && <Notice tone="info">{disabledReason}</Notice>}
        {!model && !disabledReason && calc.status !== 'error' && (
          <p className={styles.small}>
            {hasStoredMeasurement
              ? t('Bu dönem için kaydedilmiş bir hesap var. Güncel sonucu ve ayrıntıları görmek için hesaplayın.', 'There is a saved calculation for this period. Calculate to see the current result and details.')
              : t('Kayıtlar onaylandıktan sonra hesaplayın. Onay bekleyen kayıt varsa hesap yapılmaz ve hangi kayıtların beklediği gösterilir.', 'Calculate once the records are approved. If any record is still awaiting approval, no calculation is run and the pending records are listed.')}
          </p>
        )}
        {calc.status === 'error' && !calculating && <Notice tone="danger" title={t('Hesaplanamadı', 'Could not calculate')}>{calc.message}</Notice>}
        {storedError && !model && <Notice tone="warning">{storedError}</Notice>}
        {source && !calculating && (
          <div className={styles.sourceRow}>
            <StatusPill tone={source.tone}>{source.label}</StatusPill>
            <span className={styles.small}>{source.detail}</span>
          </div>
        )}
        {source?.staleText && !calculating && <Notice tone="warning">{source.staleText}</Notice>}
        {model && !calculating && <CalculationResultView model={model} locale={locale} />}

        {model && pricing && !calculating && (
          <div className={styles.publishBox}>
            <div className={styles.inlineRow}>
              <p className={styles.groupTitle} style={{ margin: 0 }}>{t('Misafir ekranı', 'Guest screen')}</p>
              {isLive && <StatusPill tone="success">{t('Yayında', 'Live')}</StatusPill>}
            </div>
            {isLive ? (
              <div className={`${styles.priceCard} ${styles.priceCardLive}`}>
                <span className={styles.priceLabel}>{t('Şu an misafirde · bu ölçüm', 'Shown to guests now · this measurement')}</span>
                <strong>{cmp.next ?? cmp.current ?? '—'}</strong>
              </div>
            ) : (
              <div className={styles.compare}>
                <div className={styles.priceCard}>
                  <span className={styles.priceLabel}>{t('Şu an misafirde', 'Shown to guests now')}</span>
                  <strong>{cmp.current ?? '—'}</strong>
                </div>
                <div className={`${styles.priceCard} ${model.gate.allowed ? styles.priceCardNext : styles.priceCardBlocked}`}>
                  <span className={styles.priceLabel}>
                    {model.gate.allowed ? <>{t('Yayına alınırsa', 'If published')} <StatusPill tone="info" dot={false}>{t('Yeni', 'New')}</StatusPill></> : t('Bu hesaba göre · yayınlanamaz', 'Based on this calculation · cannot be published')}
                  </span>
                  <strong>{cmp.next ?? '—'}</strong>
                  {model.gate.allowed && !cmp.changes && <span className={styles.small}>{t('Gecelik katkı değişmiyor.', 'The contribution per night does not change.')}</span>}
                </div>
              </div>
            )}
            {model.gateText && <Notice tone="info">{model.gateText}</Notice>}
            {model.gate.allowed && (
              <details className={styles.details}>
                <summary>{t('Misafir ne görür?', 'What do guests see?')}</summary>
                <p className={styles.small}>{guestDisclosure(locale)}</p>
              </details>
            )}
            {pub.status !== 'idle' && !publishing && (
              <Notice tone={pub.status === 'success' ? 'success' : 'danger'}>{pub.message}</Notice>
            )}
            <form ref={publishRef} action={runPublish} className={styles.publishRow}>
              <input type="hidden" name="measurementId" value={model.measurementId ?? ''} />
              <p className={`${styles.small} ${styles.grow}`}>
                {isLive
                  ? t('Bu ölçüm misafir ekranında; yeniden yayına almanız gerekmez. Yeni bir dönem hesaplandığında buradan güncelleyebilirsiniz.', 'This measurement is on the guest screen; there is no need to publish it again. When a new period is calculated, you can update it here.')
                  : t('Mevcut katkı tutarı, yalnız bu düğmeyle ve tüm kontroller geçerse değişir.', 'The current contribution changes only with this button, and only if all checks pass.')}
              </p>
              <Button
                type="button"
                disabled={!canPublish || publishing}
                loading={publishing}
                loadingLabel={t('Yayına alınıyor…', 'Publishing…')}
                onClick={() => setConfirm(true)}
              >
                {isLive ? t('Yayında', 'Live') : t('Misafir ekranına al', 'Publish to guest screen')}
              </Button>
            </form>
          </div>
        )}
      </div>
      <ConfirmDialog
        open={confirm}
        title={t('Misafir ekranı güncellensin mi?', 'Update the guest screen?')}
        confirmLabel={t('Yayına al', 'Publish')}
        cancelLabel={t('Vazgeç', 'Cancel')}
        busy={publishing}
        onCancel={() => setConfirm(false)}
        onConfirm={() => {
          setConfirm(false);
          publishRef.current?.requestSubmit();
        }}
      >
        <dl className={styles.facts}>
          <div><dt>{t('Şu an', 'Now')}</dt><dd>{cmp.current ?? '—'}</dd></div>
          <div><dt>{t('Yeni', 'New')}</dt><dd>{cmp.next ?? '—'}</dd></div>
        </dl>
        <p>{locale === 'en' ? `Based on the ${periodLabel} measurement; guests see only the emissions and the voluntary contribution amount.` : `${periodLabel} ölçümüne dayanır; misafir yalnız emisyonu ve gönüllü katkı tutarını görür.`}</p>
      </ConfirmDialog>
    </Card>
  );
}
