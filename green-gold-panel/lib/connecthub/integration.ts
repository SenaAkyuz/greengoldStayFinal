/**
 * Ayarlar → "Ölçüm ortağı (ConnectHub)" durumu ve ölçüm geçmişi (saf fonksiyonlar).
 *
 * Kurallar:
 *  - Yalnız `GET …/connecthub/status` ve `GET …/connecthub/periods` (yerel veri)
 *    kullanılır; sağlayıcıya istek atılmaz, bir şey yazılmaz.
 *  - Anahtar DEĞERLERİ hiçbir zaman gelmez/gösterilmez; yalnız "hazır mı".
 *  - Ölçüm geçmişi = her ayın GÜNCEL kaydedilmiş ölçümü (dönem satırının
 *    bağlı olduğu ölçüm). Aynı ayın eski sürümlerini listeleyen bir uç yok;
 *    burada uydurulmaz.
 */
import type { UiTone } from '../carbon-ui/status';
import { canCalculate, canSubmit, readinessText } from './logic';
import type { ConnectHubStatus, PeriodList } from './types';
import { tx, type Locale } from '../i18n/locale';

export interface StatusFact {
  key: string;
  label: string;
  value: string;
  tone: UiTone;
}

export interface IntegrationModel {
  /** Tek satırlık özet ve tonu. */
  headline: string;
  tone: UiTone;
  facts: StatusFact[];
  submitText: string | null;
  calculateText: string | null;
}

const yesNo = (ok: boolean, yes: string, no: string, noTone: UiTone = 'warning'): Pick<StatusFact, 'value' | 'tone'> =>
  ok ? { value: yes, tone: 'success' } : { value: no, tone: noTone };

const ENV_LABEL: Record<string, string> = { sandbox: 'Test (sandbox)', production: 'Canlı' };
const ENV_LABEL_EN: Record<string, string> = { sandbox: 'Test (sandbox)', production: 'Live' };

export function envLabel(env: string | null | undefined, locale: Locale = 'tr'): string {
  if (!env) return '—';
  return (locale === 'en' ? ENV_LABEL_EN : ENV_LABEL)[env] ?? env;
}

export function integrationModel(status: ConnectHubStatus, locale: Locale = 'tr'): IntegrationModel {
  const t = (tr: string, en: string) => tx(locale, tr, en);
  const submit = canSubmit(status);
  const calc = canCalculate(status);
  const facts: StatusFact[] = [];

  facts.push({
    key: 'schema',
    label: t('Ölçüm altyapısı', 'Measurement infrastructure'),
    ...yesNo(status.schema_ready, t('Etkin', 'Active'), t('Bu ortamda henüz etkin değil', 'Not enabled in this environment yet')),
  });
  facts.push({
    key: 'link',
    label: t('Tesis bağlantısı', 'Property connection'),
    ...(status.link
      ? { value: status.link.unit_name ?? t('Bağlı', 'Connected'), tone: 'success' as const }
      : { value: t('Bağlı değil', 'Not connected'), tone: 'warning' as const }),
  });
  facts.push({ key: 'env', label: t('Ortam', 'Environment'), value: envLabel(status.environment, locale), tone: 'neutral' });
  if (status.link) {
    facts.push({
      key: 'env-match',
      label: t('Bağlantı ortamı', 'Connection environment'),
      ...(status.environment_matches === false
        ? { value: `${envLabel(status.link.environment, locale)} · ${t('eşleşmiyor', 'does not match')}`, tone: 'danger' as const }
        : { value: `${envLabel(status.link.environment, locale)} · ${t('uygun', 'matches')}`, tone: 'success' as const }),
    });
  }
  facts.push({ key: 'write', label: t('Veri gönderme yetkisi', 'Permission to send data'), ...yesNo(status.write_key_ready, t('Hazır', 'Ready'), t('Tanımlı değil', 'Not set up')) });
  facts.push({ key: 'read', label: t('Okuma yetkisi (hesap)', 'Read permission (calculation)'), ...yesNo(status.read_key_ready, t('Hazır', 'Ready'), t('Tanımlı değil', 'Not set up')) });
  facts.push({
    key: 'profile',
    label: t('Tesis profili', 'Property profile'),
    ...(status.profile
      ? status.profile.country_code
        ? { value: locale === 'en' ? `Saved · ${status.profile.rooms} rooms` : `Kayıtlı · ${status.profile.rooms} oda`, tone: 'success' as const }
        : { value: t('Kayıtlı · ülke kodu eksik', 'Saved · country code missing'), tone: 'warning' as const }
      : { value: t('Doldurulmadı', 'Not completed'), tone: 'warning' as const }),
  });

  const ok = submit.ready && calc.ready;
  return {
    headline: ok
      ? t('Ölçüm ortağı bağlantısı hazır: veri gönderebilir ve hesaplayabilirsiniz.', 'The measurement partner connection is ready: you can send data and calculate.')
      : submit.ready
        ? t('Veri gönderebilirsiniz; hesaplama için eksik var.', 'You can send data; something is still missing for calculations.')
        : t('Ölçüm ortağı bağlantısı henüz tamamlanmadı.', 'The measurement partner connection is not complete yet.'),
    tone: ok ? 'success' : submit.ready ? 'info' : 'warning',
    facts,
    submitText: readinessText(submit, locale),
    calculateText: submit.ready ? readinessText(calc, locale) : null,
  };
}

export interface HistoryRow {
  period: string;
  totalText: string;
  active: boolean;
}

/** Kaydedilmiş ölçümü olan aylar, yeniden eskiye. */
export function measurementHistory(list: PeriodList | null, format: (tonnes: number) => string): HistoryRow[] {
  if (!list?.schema_ready) return [];
  return list.periods
    .filter((p) => p.measurement && p.measurement.total_tonnes !== null)
    .map((p) => ({
      period: p.period,
      totalText: format(p.measurement!.total_tonnes as number),
      active: p.measurement!.is_active,
    }))
    .sort((a, b) => b.period.localeCompare(a.period));
}
