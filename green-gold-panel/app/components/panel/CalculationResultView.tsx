import { DataTable, Notice, StatusPill } from '../ui';
import type { ResultLine, ResultModel } from '@/lib/connecthub';
import { periodStatusView } from '@/lib/carbon-ui/status';
import styles from './panel.module.css';
import { tx, type Locale } from '@/lib/i18n/locale';

/**
 * Hesap sonucunun görünümü (hook yok; istemci panelinin içinde çizilir).
 * İçerik `explainResult` modelinden gelir: sırasıyla sonuç durumu →
 * özet cümle → kapsamlar → kalem/faktör/ülke tablosu → uyarılar.
 */
export function CalculationResultView({ model, locale = 'tr' }: { model: ResultModel; locale?: Locale }) {
  const t = (tr: string, en: string) => tx(locale, tr, en);
  const view = periodStatusView(model.status, locale);
  return (
    <div className={styles.stack}>
      <Notice tone={model.tone} title={model.title} layout="block">
        {model.message}
      </Notice>

      {model.pending && (
        <ul className={styles.plainList}>
          {model.pending.map((p, i) => (
            <li key={i}>
              <strong>{p.name}</strong> · {p.amount} — {p.reason}
            </li>
          ))}
        </ul>
      )}

      {model.blocking && model.blocking.length > 0 && (
        <div>
          <p className={styles.groupTitle}>{t('Hesaplanamayan kalemler', 'Items that could not be calculated')}</p>
          <ul className={styles.plainList}>
            {model.blocking.map((b, i) => (
              <li key={i}>
                <strong>{b.name}</strong>: {b.text}
              </li>
            ))}
          </ul>
        </div>
      )}

      {model.allocation && model.totals && (
        <>
          <div className={styles.resultSummary}>
            <div className={styles.resultBig}>
              <span className={styles.muted}>{t('Oda-gece başına', 'Per room-night')}</span>
              <strong>{model.allocation.perNightKg}</strong>
            </div>
            <div className={styles.resultBig}>
              <span className={styles.muted}>{t('Gece başı katkı', 'Contribution per night')}</span>
              <strong>{model.allocation.amount}</strong>
            </div>
            <div className={styles.resultBig}>
              <span className={styles.muted}>{t('Tesis toplamı', 'Property total')}</span>
              <strong>{model.totals.totalText}</strong>
            </div>
          </div>
          <p className={styles.resultSentence}>{model.allocation.sentence}</p>

          <div className={styles.split2}>
            <div>
              <p className={styles.groupTitle}>{t('Kapsamlara göre', 'By scope')}</p>
              <dl className={styles.facts}>
                {model.totals.scopes.map((s) => (
                  <div key={s.key}>
                    <dt>{s.label}</dt>
                    <dd>{s.kgText} <span className={styles.small}>{s.share}</span></dd>
                  </div>
                ))}
              </dl>
              <p className={`${styles.small} ${styles.gapTopSm}`}>{model.totals.coverage}</p>
              {model.totals.biogenic && <p className={`${styles.small} ${styles.gapTopSm}`}>{model.totals.biogenic}</p>}
            </div>
            <div>
              <p className={styles.groupTitle}>{t('Konaklamaya dağıtım', 'Allocation to stays')}</p>
              <dl className={styles.facts}>
                <div><dt>{t('Konaklama alan payı', 'Guest-area share')}</dt><dd>{model.allocation.roomShare}</dd></div>
                <div><dt>{t('Konaklamaya düşen', 'Allocated to stays')}</dt><dd>{model.allocation.guestroomsText}</dd></div>
                <div><dt>{t('Doluluk', 'Occupancy')}</dt><dd>{model.allocation.occupancy}</dd></div>
                <div><dt>{t('Ton fiyatı', 'Price per tonne')}</dt><dd>{model.allocation.pricePerTonne}</dd></div>
              </dl>
            </div>
          </div>
        </>
      )}

      {model.lines && model.lines.length > 0 && (
        <div>
          <p className={styles.groupTitle}>{t('Kalemler ve kullanılan faktörler', 'Items and factors used')}</p>
          <DataTable<ResultLine>
            caption={t('Kalem bazında hesap', 'Calculation by item')}
            captionHidden
            rows={model.lines}
            rowKey={(r) => r.record_id}
            columns={[
              {
                key: 'n',
                header: t('Kalem', 'Item'),
                primary: true,
                cell: (r) => (
                  <>
                    {r.name} <span className={styles.small}>· {r.amount}</span>
                    <span className={styles.recordNote}>{r.scope}</span>
                    {r.factor && (
                      <span className={styles.recordNote}>
                        {t('Faktör:', 'Factor:')} {r.factor}{r.factorSource ? ` · ${r.factorSource}` : ''}
                      </span>
                    )}
                    {(r.factorCredit || r.factorUrl) && (
                      <details className={`${styles.details} ${styles.detailsInline}`}>
                        <summary>{t('Kaynak ve lisans', 'Source and licence')}</summary>
                        <span className={styles.recordNote}>
                          {r.factorCredit}
                          {r.factorUrl && (
                            <>
                              {r.factorCredit ? ' · ' : ''}
                              <a className={styles.textLink} href={r.factorUrl} target="_blank" rel="noopener noreferrer">
                                {t('Kaynağı aç', 'Open source')}
                              </a>
                            </>
                          )}
                        </span>
                      </details>
                    )}
                    {r.notes.map((n) => <span key={n} className={styles.recordNote}>{n}</span>)}
                  </>
                ),
              },
              {
                key: 'c',
                header: t('Ülke', 'Country'),
                cell: (r) =>
                  r.country ? (
                    <span title={r.country.message}>
                      <StatusPill tone={r.country.tone}>{r.country.label}</StatusPill>
                      {r.country.factorCountry && <span className={styles.recordNote}>{t('Faktör:', 'Factor:')} {r.country.factorCountry}</span>}
                    </span>
                  ) : (
                    '—'
                  ),
              },
              { key: 'kg', header: t('Emisyon', 'Emissions'), align: 'end', cell: (r) => (r.excluded ? <span className={styles.small}>{t('Sayılmaz', 'Not counted')}</span> : r.kgText) },
            ]}
          />
        </div>
      )}

      {(model.countryMessages.length > 0 || model.warnings.length > 0) && (
        <Notice
          tone={model.gate.allowed ? 'info' : 'warning'}
          title={model.gate.allowed ? t('Kontroller · bilgi amaçlı', 'Checks · for information') : t('Kontroller · yayından önce bakın', 'Checks · review before publishing')}
          layout="block"
        >
          <ul className={styles.checks}>
            {model.countryMessages.map((m) => <li key={`c-${m}`}><span aria-hidden="true">!</span>{m}</li>)}
            {model.warnings.map((m) => <li key={`w-${m}`}><span aria-hidden="true">!</span>{m}</li>)}
          </ul>
          {model.gate.allowed && <p className={styles.small}>{t('Bu notlar yayını engellemez; değerleri ölçüm ortağının panelinden kontrol edebilirsiniz.', 'These notes do not block publishing; you can check the values in the measurement partner’s dashboard.')}</p>}
        </Notice>
      )}
      {model.ignored.length > 0 && (
        <p className={styles.small}>{t('Hesaba katılmayan kayıtlar:', 'Records not included:')} {model.ignored.join('; ')}</p>
      )}
      <p className={styles.small}>
        {t('Durum:', 'Status:')} <StatusPill tone={view.tone}>{view.label}</StatusPill>
        {model.inventory ? ` · ${t('Faktör envanteri:', 'Factor inventory:')} ${model.inventory}` : ''} · {t('Resmi envanter raporu ölçüm ortağımızdadır.', 'The official inventory report is held by our measurement partner.')}
      </p>
    </div>
  );
}
