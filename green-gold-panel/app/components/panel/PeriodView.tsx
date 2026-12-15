import Link from '@/lib/i18n/link';
import {
  ButtonLink, Card, CardHeader, DataTable, EmptyState, Notice, PageHeader, StatusPill, Stepper,
  type StepItem,
} from '../ui';
import {
  canCalculate,
  canSaveOccupancy,
  canSubmit,
  isSafeRetry,
  maxOccupancyFor,
  readinessText,
  isLinkMissing,
  linkMissingShort,
  recordDisplayStatus,
  recordNote,
  uomLabel,
  type ActivityRecord,
  type ConnectHubItem,
  type ConnectHubStatus,
  type CalcState,
  type CalculatePeriodResult,
  type MeasurementVersion,
  type StoredMeasurement,
  type EntryState,
  type PublishState,
  type PeriodDetail,
  type PeriodEditability,
  type ProviderRecord,
} from '@/lib/connecthub';
import { formatNumber, formatPeriod, recordStatusView } from '@/lib/carbon-ui/status';
import { PeriodEntryForm } from './PeriodEntryForm';
import { OccupancyForm } from './OccupancyForm';
import { ProviderRecordsView } from './ProviderRecordsView';
import { ResendUncertainForm } from './ResendUncertainForm';
import { CalculationPanel, type CurrentPrice } from './CalculationPanel';
import { MeasurementVersionsView } from './MeasurementVersionsView';
import { IconArrow } from './icons';
import styles from './panel.module.css';
import { intlLocale, tx, type Locale } from '@/lib/i18n/locale';

type EntryAction = (prev: EntryState, form: FormData) => Promise<EntryState>;

const qtyFormat = (locale: Locale) => new Intl.NumberFormat(intlLocale(locale), { maximumFractionDigits: 6 });

export interface PeriodViewProps {
  period: string;
  editability: PeriodEditability;
  status: ConnectHubStatus | null;
  statusError?: string | null;
  detail: PeriodDetail | null;
  detailError?: string | null;
  items: ConnectHubItem[] | null;
  itemsError?: string | null;
  isDemo: boolean;
  now: Date;
  links: { list: string; profile: string };
  /** Misafir ekranındaki mevcut (aktif) tahmini katkı — `GET /dashboard/hotel`. */
  current: CurrentPrice | null;
  /** Ölçüm ortağındaki onaylı dönem kayıtları (salt okuma); okunamadıysa null. */
  providerRecords?: ProviderRecord[] | null;
  providerRecordsError?: string | null;
  actions?: {
    /** Yalnız doluluk (yerel; ölçüm ortağına istek yok). */
    occupancy: EntryAction;
    /** Tüketim kayıtlarını ölçüm ortağına gönderir. */
    submit: EntryAction;
    resend: EntryAction;
    calculate: (prev: CalcState, form: FormData) => Promise<CalcState>;
    publish: (prev: PublishState, form: FormData) => Promise<PublishState>;
  };
  /** Yalnız önizleme: "Hesapla"nın göstereceği örnek sonuç. */
  previewResult?: CalculatePeriodResult;
  /** Dönemin kaydedilmiş ölçümü (salt okuma ucu) ya da incelenen önceki sürüm; yoksa null. */
  stored?: StoredMeasurement | null;
  storedError?: string | null;
  /** Dönemin kayıtlı sürümleri (ölçüm geçmişi). */
  versions?: MeasurementVersion[] | null;
  versionsError?: string | null;
  /** İncelenen önceki sürüm (`?surum=`); yoksa güncel. */
  viewingVersionId?: string | null;
  versionHref?: (id: string | null) => string;
  locale?: Locale;
}

function steps(
  detail: PeriodDetail | null,
  providerRecords: ProviderRecord[] | null | undefined,
  stored: StoredMeasurement | null | undefined,
  items: ConnectHubItem[] | null,
  now: Date,
  locale: Locale = 'tr',
): StepItem[] {
  const t = (tr: string, en: string) => tx(locale, tr, en);
  const en = locale === 'en';
  // Onaylı kaydı olan ama faktörü ölçüm ortağında paylaşılamayan kalemler: hesap bunlarda durur.
  const waitingFactor = [
    ...new Set(
      (providerRecords ?? [])
        .map((r) => items?.find((i) => i.id === r.item_id))
        .filter((i): i is ConnectHubItem => !!i && (i.factor_status === 'factor_unavailable' || i.factor_status === 'not_available'))
        .map((i) => i.name),
    ),
  ];
  const records = detail?.records ?? [];
  const occ = detail?.occupied_room_nights ?? null;
  const approved = providerRecords?.length ?? 0;
  const accepted = records.filter((r) => r.status === 'accepted').length;
  const problems = records.filter((r) => r.status === 'rejected' || isSafeRetry(r, now)).length;
  const hasUse = records.length > 0 || approved > 0;
  return [
    { key: 'occ', label: t('Doluluk', 'Occupancy'), state: occ ? 'done' : 'current', status: occ ? `${formatNumber(occ, 0, locale)} ${t('oda-gece', 'room-nights')}` : t('Girilmedi', 'Not entered') },
    {
      key: 'use',
      label: t('Tüketim', 'Consumption'),
      state: hasUse ? 'done' : occ ? 'current' : 'upcoming',
      status: records.length
        ? en ? `${records.length} items submitted` : `${records.length} kalem gönderildi`
        : approved
          ? en ? `${approved} records at the measurement partner` : `${approved} kayıt ölçüm ortağında`
          : t('Girilmedi', 'Not entered'),
    },
    {
      key: 'ok',
      label: t('Onay', 'Approval'),
      state: problems ? 'blocked' : approved ? 'done' : accepted ? 'current' : 'upcoming',
      status: problems
        ? en ? `${problems} records need attention` : `${problems} kayıt işlem bekliyor`
        : approved
          ? en ? `${approved} approved records` : `${approved} onaylı kayıt`
          : accepted
            ? t('Ölçüm ortağında onay bekleniyor', 'Awaiting approval by the measurement partner')
            : '—',
    },
    detail?.measurement_id
      ? { key: 'calc', label: t('Hesap', 'Calculation'), state: 'done', status: t('Kaydedilmiş hesap var', 'Saved calculation available') }
      : waitingFactor.length
        ? { key: 'calc', label: t('Hesap', 'Calculation'), state: 'blocked', status: `${t('Faktör bekleniyor:', 'Waiting for a factor:')} ${waitingFactor.join(', ')}` }
        : { key: 'calc', label: t('Hesap', 'Calculation'), state: approved && occ ? 'current' : 'upcoming', status: approved && occ ? t('Hesaplanabilir', 'Ready to calculate') : t('Kayıtlar onaylanınca', 'Once records are approved') },
    stored?.is_active
      ? { key: 'pub', label: t('Misafir ekranı', 'Guest screen'), state: 'done', status: t('Bu dönemin ölçümü yayında', 'This period’s measurement is live') }
      : { key: 'pub', label: t('Misafir ekranı', 'Guest screen'), state: 'upcoming', status: t('Hesap sonrası yayına alınır', 'Published after calculation') },
  ];
}

/**
 * DÖNEM SAYFASI — doluluk, dinamik tüketim kalemleri, gönderim ve kayıt
 * durumları. Gerçek sayfa ve önizleme ORTAK kullanır (`actions` yoksa
 * önizleme: hiçbir şey gönderilmez). Hesap sonucu ve yayın sonraki adımdadır.
 */
export function PeriodView(p: PeriodViewProps) {
  const locale = p.locale ?? 'tr';
  const t = (tr: string, en: string) => tx(locale, tr, en);
  const QTY = qtyFormat(locale);
  const periodLabel = formatPeriod(p.period, locale);
  const title = locale === 'en' ? `${periodLabel} data` : `${periodLabel} verileri`;
  const header = (
    <PageHeader
      size="compact"
      eyebrow={<><Link href={p.links.list} className={styles.crumb}>{t('Karbon ölçümü', 'Carbon measurement')}</Link> / {t('Dönem', 'Period')}</>}
      title={title}
      description={t('Doluluğu kaydedin, aylık tüketimi ölçüm ortağına gönderin. Onaylanan kayıtlarla dönemi hesaplayıp sonucu misafir ekranına alabilirsiniz.', 'Save occupancy and send monthly consumption to the measurement partner. With the approved records you can calculate the period and publish the result to the guest screen.')}
      actions={<ButtonLink href={p.links.list} variant="secondary">{t('Tüm dönemler', 'All periods')}</ButtonLink>}
    />
  );

  if (p.editability !== 'open') {
    return (
      <>
        {header}
        <Card>
          <EmptyState
            title={p.editability === 'future' ? t('Bu ay henüz başlamadı', 'This month has not started yet') : t('Ay sürüyor', 'Month in progress')}
            description={t('Veriler ay tamamlandıktan sonra girilebilir; faturalar ve doluluk raporu ay sonunda kesinleşir.', 'Data can be entered once the month is complete; invoices and the occupancy report are final at month end.')}
            actions={<ButtonLink href={p.links.list}>{t('Dönemlere dön', 'Back to periods')}</ButtonLink>}
          />
        </Card>
      </>
    );
  }

  const occReady = p.status ? canSaveOccupancy(p.status) : null;
  const occDisabled = p.isDemo || !p.detail || !!(occReady && !occReady.ready);
  const occDisabledReason = p.isDemo
    ? t('Demo hesabında veri kaydedilemez.', 'Data cannot be saved in the demo account.')
    : occReady && !occReady.ready
      ? readinessText(occReady, locale)
      : null;
  const readiness = p.status ? canSubmit(p.status) : null;
  const linkMissing = isLinkMissing(readiness);
  const notReady = readiness && !readiness.ready ? (linkMissing ? linkMissingShort(locale) : readinessText(readiness, locale)) : null;
  const records = p.detail?.records ?? [];
  const uncertain = records.filter((r) => isSafeRetry(r, p.now));
  const formDisabled = p.isDemo || !!notReady || !p.detail || !p.items;
  const disabledReason = p.isDemo ? t('Demo hesabında veri gönderilemez.', 'Data cannot be submitted in the demo account.') : notReady;
  const calcReady = p.status ? canCalculate(p.status) : null;
  const calcDisabled = p.isDemo
    ? t('Demo hesabında hesaplama yapılamaz.', 'Calculations cannot be run in the demo account.')
    : !p.status
      ? t('Bağlantı durumu alınamadığı için hesaplanamıyor.', 'Cannot calculate because the connection status could not be loaded.')
      : calcReady && !calcReady.ready
        ? isLinkMissing(calcReady) ? linkMissingShort(locale) : readinessText(calcReady, locale)
        : null;
  const itemName = (r: ActivityRecord) =>
    p.items?.find((i) => i.id === r.item_id)?.name ?? r.item_name ?? t('Kalem', 'Item');

  return (
    <>
      {header}
      <div className={styles.stack}>
        {p.statusError && <Notice tone="warning" title={t('Bağlantı durumu alınamadı', 'The connection status could not be loaded')}>{p.statusError}</Notice>}
        {p.detailError && <Notice tone="danger" title={t('Dönem bilgisi alınamadı', 'The period details could not be loaded')}>{p.detailError}</Notice>}
        {p.itemsError && (
          <Notice tone="warning" title={t('Kalemler alınamadı', 'The items could not be loaded')}>
            {p.itemsError} {t('Kalemler gelmeden tüketim girilemez; gönderilmiş kayıtlar aşağıda.', 'Consumption cannot be entered until the items load; submitted records are listed below.')}
          </Notice>
        )}
        {linkMissing && readiness && !readiness.ready && (
          <Notice tone="info" title={t('Ölçüm ortağı bağlantısı yok', 'No measurement partner connection')}>
            {readinessText(readiness, locale)} {t('Bu sırada doluluğu kaydedebilir ve tesis profilini doldurabilirsiniz; destek için Green Gold ekibine yazın.', 'Meanwhile you can save occupancy and complete the property profile; contact the Green Gold team for support.')}
          </Notice>
        )}
        {p.status?.schema_ready && !p.status.profile && (
          <Notice tone="info" actions={<ButtonLink href={p.links.profile} size="sm" variant="secondary">{t('Tesis profili', 'Property profile')}</ButtonLink>}>
            {t('Doluluk üst sınırı ve hesaplama için tesis profilini doldurun.', 'Complete the property profile to set the occupancy limit and run calculations.')}
          </Notice>
        )}

        <Card className={styles.stepperCard}>
          <Stepper label={t('Dönem adımları', 'Period steps')} steps={steps(p.detail, p.providerRecords, p.stored, p.items, p.now, locale)} />
        </Card>

        {p.detail && (
          <OccupancyForm
            occupancy={p.detail.occupied_room_nights}
            maxOccupancy={maxOccupancyFor(p.period, p.status?.profile?.rooms)}
            disabled={occDisabled}
            disabledReason={occDisabledReason}
            action={p.actions?.occupancy}
          />
        )}

        {p.detail && p.items && (
          <PeriodEntryForm
            period={p.period}
            items={p.items}
            records={records}
            providerRecords={p.providerRecords}
            disabled={formDisabled}
            disabledReason={disabledReason}
            action={p.actions?.submit}
          />
        )}

        <Card as="section" aria-labelledby="sent-title">
          <CardHeader
            id="sent-title"
            title={t('3 · Panelden gönderdikleriniz', '3 · What you sent from the dashboard')}
            description={t('Bu panelden ölçüm ortağına iletilen kayıtlar ve iletim durumu. “Alındı”, kaydın ulaştığını gösterir; onay ölçüm ortağında ayrıca yapılır ve onaylı kayıtlar 4. bölümde listelenir.', 'Records sent from this dashboard to the measurement partner and their delivery status. “Received” means the record arrived; approval happens separately at the measurement partner, and approved records are listed in section 4.')}
          />
          {uncertain.length > 0 && (
            <ResendUncertainForm count={uncertain.length} disabled={formDisabled} action={p.actions?.resend} />
          )}
          <DataTable<ActivityRecord>
            caption={locale === 'en' ? `${periodLabel} submitted records` : `${periodLabel} gönderilen kayıtlar`}
            captionHidden
            rows={records}
            rowKey={(r) => r.id}
            emptyText={t('Bu ay için henüz kayıt gönderilmedi.', 'No records have been submitted for this month yet.')}
            columns={[
              {
                key: 'name',
                header: t('Kalem', 'Item'),
                primary: true,
                cell: (r) => {
                  const note = recordNote(r, p.now, locale);
                  return (
                    <>
                      {itemName(r)}
                      {note && (
                        <span className={`${styles.recordNote} ${r.status === 'rejected' ? styles.recordNoteDanger : ''}`}>{note}</span>
                      )}
                    </>
                  );
                },
              },
              { key: 'qty', header: t('Miktar', 'Amount'), align: 'end', cell: (r) => `${QTY.format(r.quantity)} ${uomLabel(r.uom, locale)}` },
              {
                key: 'st',
                header: t('Durum', 'Status'),
                cell: (r) => {
                  const v = recordStatusView(recordDisplayStatus(r, p.now), locale);
                  return <StatusPill tone={v.tone}>{v.label}</StatusPill>;
                },
              },
            ]}
          />
          <p className={`${styles.small} ${styles.gapTop}`}>
            {t('Hesapta kullanılan onaylı kayıtlar bir sonraki bölümdedir.', 'The approved records used in the calculation are in the next section.')} <Link className={styles.textLink} href={p.links.list}>{t('Dönemlere dön', 'Back to periods')} <IconArrow /></Link>
          </p>
        </Card>

        <ProviderRecordsView
          periodLabel={periodLabel}
          records={p.providerRecords ?? null}
          error={p.providerRecordsError ?? null}
          locale={locale}
        />

        <CalculationPanel
          key={p.stored?.id ?? 'none'}
          period={p.period}
          periodLabel={periodLabel}
          occupied={p.detail?.occupied_room_nights ?? null}
          current={p.current}
          hasStoredMeasurement={!!p.detail?.measurement_id}
          disabledReason={calcDisabled}
          calcAction={p.actions?.calculate}
          publishAction={p.actions?.publish}
          previewResult={p.previewResult}
          stored={p.stored ?? null}
          storedError={p.storedError ?? null}
        />

        {p.versionHref && (
          <MeasurementVersionsView
            versions={p.versions ?? null}
            error={p.versionsError ?? null}
            viewingId={p.viewingVersionId ?? null}
            links={{ version: p.versionHref }}
            locale={locale}
          />
        )}
      </div>
    </>
  );
}
