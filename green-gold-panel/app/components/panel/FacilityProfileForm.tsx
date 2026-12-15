'use client';
import { useActionState, useMemo, useState } from 'react';
import { Button, Field, Meter, Notice, Select, TextInput } from '../ui';
import {
  countryOptions,
  validateProfile,
  type ProfileInput,
} from '@/lib/carbon-ui/profile';
import { formatPercent } from '@/lib/carbon-ui/status';
import { PROFILE_IDLE, type ProfileSaveState } from './profile-state';
import styles from './panel.module.css';
import { useLocale } from '@/lib/i18n/client';
import { tx } from '@/lib/i18n/locale';

type SaveAction = (prev: ProfileSaveState, form: FormData) => Promise<ProfileSaveState>;

/**
 * Tesis profili formu — gerçek sayfa ve önizleme ORTAK kullanır.
 * `action` verilirse Server Action ile kaydeder; verilmezse (önizleme)
 * yalnız doğrular, hiçbir şey kaydetmez. `readOnly` (demo) kaydı kapatır.
 * Doğrulama kuralları backend ile aynı (`validateProfile`); sunucu yine
 * doğrular.
 */
export function FacilityProfileForm({
  initial,
  action,
  readOnly = false,
  readOnlyReason,
}: {
  initial: ProfileInput;
  action?: SaveAction;
  readOnly?: boolean;
  readOnlyReason?: string;
}) {
  const locale = useLocale();
  const t = (tr: string, en: string) => tx(locale, tr, en);
  const [form, setForm] = useState<ProfileInput>(initial);
  const [submitted, setSubmitted] = useState(false);
  const [state, formAction, pending] = useActionState<ProfileSaveState, FormData>(
    action ?? (async () => ({ status: 'success', message: t('Önizleme: profil geçerli. Gerçek ekranda bu adımda profil kaydedilir.', 'Preview: the profile is valid. On the live screen, this step saves the profile.') })),
    PROFILE_IDLE,
  );
  const { errors, roomShare } = useMemo(() => validateProfile(form, locale), [form, locale]);
  const countries = useMemo(() => countryOptions(initial.countryCode, locale), [initial.countryCode, locale]);
  const serverErrors = state.status === 'error' ? state.fieldErrors ?? {} : {};
  const show = (k: keyof ProfileInput) => (submitted ? errors[k] : undefined) ?? serverErrors[k];
  const set = (k: keyof ProfileInput) => (e: { target: { value: string } }) =>
    setForm((f) => ({ ...f, [k]: e.target.value }));
  const hasErrors = Object.keys(errors).length > 0;
  const disabled = readOnly || pending;

  return (
    <form
      noValidate
      action={formAction}
      onSubmit={(e) => {
        setSubmitted(true);
        if (hasErrors || readOnly) e.preventDefault();
      }}
    >
      {readOnly && readOnlyReason && (
        <div className={styles.gapBottom}>
          <Notice tone="info">{readOnlyReason}</Notice>
        </div>
      )}
      <fieldset disabled={readOnly} className={styles.fieldset}>
        <div className={styles.formGrid}>
          <Field id="country" label={t('Tesisin bulunduğu ülke', 'Country of the property')} hint={t('Elektrik gibi ülkeye bağlı faktörlerin doğruluğu bununla kontrol edilir.', 'Used to check country-dependent factors such as electricity.')} error={show('countryCode')} required>
            {(c) => (
              <Select {...c} name="countryCode" value={form.countryCode} onChange={set('countryCode')}>
                <option value="">{t('Ülke seçin…', 'Select a country…')}</option>
                {countries.map((ct) => <option key={ct.code} value={ct.code}>{ct.name}</option>)}
              </Select>
            )}
          </Field>
          <Field id="rooms" label={t('Oda sayısı', 'Number of rooms')} hint={t('Satışa açık oda sayısı.', 'Rooms available for sale.')} error={show('rooms')} required>
            {(c) => <TextInput {...c} name="rooms" numeric inputMode="numeric" value={form.rooms} onChange={set('rooms')} />}
          </Field>
          <Field id="total" label={t('Toplam kapalı alan (m²)', 'Total indoor area (m²)')} error={show('totalArea')} required>
            {(c) => <TextInput {...c} name="totalArea" numeric inputMode="decimal" value={form.totalArea} onChange={set('totalArea')} />}
          </Field>
          <Field id="roomsArea" label={t('Odaların toplam alanı (m²)', 'Total guest room area (m²)')} hint={t('Misafir odaları ve banyoları.', 'Guest rooms and their bathrooms.')} error={show('roomsArea')} required>
            {(c) => <TextInput {...c} name="roomsArea" numeric inputMode="decimal" value={form.roomsArea} onChange={set('roomsArea')} />}
          </Field>
          <Field id="meeting" label={t('Toplantı / etkinlik alanı (m²)', 'Meeting / event space (m²)')} hint={t('Yoksa boş bırakın.', 'Leave blank if there is none.')} error={show('meetingArea')} optionalLabel>
            {(c) => <TextInput {...c} name="meetingArea" numeric inputMode="decimal" value={form.meetingArea} onChange={set('meetingArea')} />}
          </Field>
          <div className={styles.highlight}>
            <Meter label={t('Konaklamaya düşen pay', 'Share allocated to stays')} value={roomShare ?? 0} valueText={formatPercent(roomShare, 0, locale) ?? '—'} />
            <p className={styles.small}>{t('Tesis emisyonunun bu oranı konaklamaya, kalanı toplantı alanlarına ayrılır.', 'This share of the property’s emissions is allocated to stays, and the rest to meeting spaces.')}</p>
          </div>
        </div>
      </fieldset>
      {state.status !== 'idle' && !pending && (
        <div className={styles.gapTop} aria-live="polite">
          <Notice tone={state.status === 'success' ? 'success' : 'danger'}>{state.message}</Notice>
        </div>
      )}
      <div className={styles.actionsRow}>
        <Button type="submit" disabled={disabled} loading={pending} loadingLabel={t('Kaydediliyor…', 'Saving…')}>
          {t('Profili kaydet', 'Save profile')}
        </Button>
      </div>
    </form>
  );
}
