'use client';
import { useActionState, useState } from 'react';
import {
  Button,
  Card,
  CardHeader,
  ConfirmDialog,
  EmptyState,
  Field,
  Notice,
  Select,
  StatusPill,
  TextInput,
} from '../ui';
import styles from './panel.module.css';
import type { PlatformHotel } from '@/lib/admin-api';
import { intlLocale, tx, type Locale } from '@/lib/i18n/locale';
import {
  availableStatusActions,
  hotelStatusLabel,
  hotelStatusTone,
} from '@/lib/panel/admin-hotels';
import {
  createCodeAction,
  createHotelAction,
  revokeCodeAction,
  setHotelStatusAction,
  type AdminActionState,
} from '@/app/yonetim/oteller/actions';

const IDLE: AdminActionState = { status: 'idle', message: '' };

function ActionMessage({ state }: { state: AdminActionState }) {
  if (state.status === 'idle') return null;
  return (
    <div className={styles.gapTopSm} aria-live="polite">
      <Notice tone={state.status === 'success' ? 'success' : 'danger'}>
        {state.message}
        {state.code && (
          <>
            {' '}
            <code style={{ fontSize: '1.05em', letterSpacing: '0.06em' }}>{state.code}</code>
          </>
        )}
      </Notice>
    </div>
  );
}

/** Yeni otel + yönetici daveti. */
function CreateHotelForm({ locale }: { locale: Locale }) {
  const t = (tr: string, en: string) => tx(locale, tr, en);
  const [state, action, pending] = useActionState(createHotelAction, IDLE);
  return (
    <Card as="section" aria-labelledby="new-hotel-title">
      <CardHeader
        id="new-hotel-title"
        title={t('Yeni otel ekle', 'Add a new hotel')}
        headingLevel={2}
        description={t(
          'Otel “beklemede” oluşturulur ve yöneticisine davet e-postası gider. Yönetici şifresini kendisi belirler, izinli alan adını Ayarlar’dan ekler; ardından oteli buradan aktive edersiniz.',
          'The hotel is created as “pending” and its manager receives an invitation email. The manager sets their own password and adds the allowed domain under Settings; you then activate the hotel here.',
        )}
      />
      <form action={action} className={styles.stack}>
        <Field id="new-hotel-name" label={t('Otel adı', 'Hotel name')} required>
          {(c) => <TextInput {...c} name="name" maxLength={120} autoComplete="off" />}
        </Field>
        <Field id="new-hotel-email" label={t('Yönetici e-postası', 'Manager email')} required hint={t('Davet bu adrese gider.', 'The invitation goes to this address.')}>
          {(c) => <TextInput {...c} name="admin_email" type="email" maxLength={254} autoComplete="off" />}
        </Field>
        <Field id="new-hotel-admin-name" label={t('Yöneticinin adı', 'Manager name')} optionalLabel>
          {(c) => <TextInput {...c} name="admin_name" maxLength={120} autoComplete="off" />}
        </Field>
        <Field id="new-hotel-city" label={t('Şehir', 'City')} optionalLabel>
          {(c) => <TextInput {...c} name="city" maxLength={120} />}
        </Field>
        <Field id="new-hotel-tz" label={t('Saat dilimi', 'Time zone')} optionalLabel hint={t('Boşsa Europe/Istanbul.', 'Defaults to Europe/Istanbul.')}>
          {(c) => <TextInput {...c} name="timezone" placeholder="Europe/Istanbul" maxLength={64} />}
        </Field>
        <Field id="new-hotel-type" label={t('Otel tipi', 'Hotel type')} optionalLabel>
          {(c) => (
            <Select {...c} name="hotel_type" defaultValue="city">
              <option value="city">{t('Şehir oteli', 'City hotel')}</option>
              <option value="premium">Premium</option>
              <option value="resort">Resort</option>
            </Select>
          )}
        </Field>
        <div>
          <Button type="submit" disabled={pending}>
            {pending ? t('Oluşturuluyor…', 'Creating…') : t('Oteli oluştur ve davet gönder', 'Create hotel and send invitation')}
          </Button>
        </div>
        <ActionMessage state={state} />
      </form>
    </Card>
  );
}

/** Aktive et / askıya al — askıya alma onay ister. */
function StatusActions({ hotel, locale }: { hotel: PlatformHotel; locale: Locale }) {
  const t = (tr: string, en: string) => tx(locale, tr, en);
  const can = availableStatusActions(hotel);
  const [activateState, activate, activating] = useActionState(
    setHotelStatusAction.bind(null, hotel.id, 'activate'),
    IDLE,
  );
  const [suspendState, suspend, suspending] = useActionState(
    setHotelStatusAction.bind(null, hotel.id, 'suspend'),
    IDLE,
  );
  const [confirmOpen, setConfirmOpen] = useState(false);
  const suspendFormId = `suspend-${hotel.id}`;
  return (
    <div>
      <div style={{ display: 'flex', gap: 'var(--ds-space-2)', flexWrap: 'wrap' }}>
        {can.activate && (
          <form action={activate}>
            <Button type="submit" size="sm" disabled={activating || can.activateBlocked}>
              {t('Aktive et', 'Activate')}
            </Button>
          </form>
        )}
        {can.suspend && (
          <form id={suspendFormId} action={suspend}>
            <Button type="button" size="sm" variant="secondary" disabled={suspending} onClick={() => setConfirmOpen(true)}>
              {t('Askıya al', 'Suspend')}
            </Button>
          </form>
        )}
      </div>
      {can.activateBlocked && (
        <p className={styles.small}>
          {t('Aktivasyon için otelin en az bir geçerli izinli alan adı olmalı (otel yöneticisi Ayarlar’dan ekler).', 'Activation needs at least one valid allowed domain (the hotel manager adds it under Settings).')}
        </p>
      )}
      <ConfirmDialog
        open={confirmOpen}
        title={t(`${hotel.name} askıya alınsın mı?`, `Suspend ${hotel.name}?`)}
        confirmLabel={t('Askıya al', 'Suspend')}
        cancelLabel={t('Vazgeç', 'Cancel')}
        tone="danger"
        busy={suspending}
        onCancel={() => setConfirmOpen(false)}
        onConfirm={() => {
          setConfirmOpen(false);
          (document.getElementById(suspendFormId) as HTMLFormElement | null)?.requestSubmit();
        }}
      >
        {t('Misafir ekranı bu otelin sitesinde gösterilmez. Otel yöneticisinin panel girişi etkilenmez; oteli sonra yeniden aktive edebilirsiniz.', 'The guest screen will no longer show on this hotel’s website. The hotel manager can still sign in; you can reactivate the hotel later.')}
      </ConfirmDialog>
      <ActionMessage state={activateState.status !== 'idle' ? activateState : suspendState} />
    </div>
  );
}

/** HotelRunner Store kodu: üret (ortam seçerek) / iptal et. */
function HotelRunnerCodes({ hotel, locale }: { hotel: PlatformHotel; locale: Locale }) {
  const t = (tr: string, en: string) => tx(locale, tr, en);
  const [createState, create, creating] = useActionState(createCodeAction.bind(null, hotel.id), IDLE);
  const date = (iso: string) =>
    new Intl.DateTimeFormat(intlLocale(locale), { day: 'numeric', month: 'short', year: 'numeric' }).format(new Date(iso));
  return (
    <div className={styles.gapTop}>
      <strong>{t('HotelRunner Store kodu', 'HotelRunner Store code')}</strong>
      {hotel.hotelrunner_codes.length > 0 ? (
        <dl className={styles.facts}>
          {hotel.hotelrunner_codes.map((c) => (
            <RevokableCode key={`${c.environment}-${c.code}`} hotelId={hotel.id} locale={locale} code={c} dateFmt={date} />
          ))}
        </dl>
      ) : (
        <p className={styles.small}>{t('Henüz kod yok.', 'No code yet.')}</p>
      )}
      <form action={create} className={styles.gapTopSm} style={{ display: 'flex', gap: 'var(--ds-space-2)', flexWrap: 'wrap', alignItems: 'end' }}>
        <Field id={`env-${hotel.id}`} label={t('Ortam', 'Environment')}>
          {(c) => (
            <Select {...c} name="environment" defaultValue="sandbox">
              <option value="sandbox">{t('Test (sandbox)', 'Test (sandbox)')}</option>
              <option value="production">{t('Canlı', 'Live')}</option>
            </Select>
          )}
        </Field>
        <Field id={`contact-${hotel.id}`} label={t('Otel iletişim e-postası', 'Hotel contact email')} optionalLabel>
          {(c) => <TextInput {...c} name="contact_email" type="email" maxLength={320} autoComplete="off" />}
        </Field>
        <Field id={`days-${hotel.id}`} label={t('Geçerlilik (gün)', 'Valid for (days)')} optionalLabel>
          {(c) => <TextInput {...c} name="expires_days" type="number" min={1} max={365} numeric />}
        </Field>
        <Button type="submit" size="sm" variant="secondary" disabled={creating}>
          {t('Kod üret', 'Issue code')}
        </Button>
      </form>
      <ActionMessage state={createState} />
    </div>
  );
}

function RevokableCode({
  hotelId,
  code,
  locale,
  dateFmt,
}: {
  hotelId: string;
  code: PlatformHotel['hotelrunner_codes'][number];
  locale: Locale;
  dateFmt: (iso: string) => string;
}) {
  const t = (tr: string, en: string) => tx(locale, tr, en);
  const [state, revoke, revoking] = useActionState(revokeCodeAction.bind(null, hotelId, code.environment), IDLE);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const formId = `revoke-${hotelId}-${code.environment}`;
  return (
    <div>
      <dt>
        {code.environment === 'production' ? t('Canlı', 'Live') : t('Test', 'Test')}
        <span className={styles.recordNote}>
          {code.status === 'activated'
            ? `${t('Etkinleştirildi', 'Activated')}${code.hr_id ? ` · HR_ID ${code.hr_id}` : ''}${code.activated_at ? ` · ${dateFmt(code.activated_at)}` : ''}`
            : `${t('Girilmesi bekleniyor', 'Waiting to be entered')}${code.expires_at ? ` · ${t('son', 'until')} ${dateFmt(code.expires_at)}` : ''}`}
        </span>
      </dt>
      <dd>
        <code>{code.code}</code>
        <form id={formId} action={revoke}>
          <Button type="button" size="sm" variant="ghost" disabled={revoking} onClick={() => setConfirmOpen(true)}>
            {t('İptal et', 'Revoke')}
          </Button>
        </form>
      </dd>
      <ConfirmDialog
        open={confirmOpen}
        title={t('Kod iptal edilsin mi?', 'Revoke this code?')}
        confirmLabel={t('İptal et', 'Revoke')}
        cancelLabel={t('Vazgeç', 'Cancel')}
        tone="danger"
        busy={revoking}
        onCancel={() => setConfirmOpen(false)}
        onConfirm={() => {
          setConfirmOpen(false);
          (document.getElementById(formId) as HTMLFormElement | null)?.requestSubmit();
        }}
      >
        {t('Kod artık HotelRunner Store’da kullanılamaz. Bağlı entegrasyon (varsa) olduğu gibi kalır.', 'The code can no longer be used in the HotelRunner Store. Any connected integration stays as it is.')}
      </ConfirmDialog>
      <ActionMessage state={state} />
    </div>
  );
}

function HotelCard({ hotel, locale }: { hotel: PlatformHotel; locale: Locale }) {
  const t = (tr: string, en: string) => tx(locale, tr, en);
  const titleId = `hotel-${hotel.id}`;
  return (
    <Card as="article" aria-labelledby={titleId}>
      <CardHeader
        id={titleId}
        title={hotel.name}
        headingLevel={3}
        description={[hotel.city, hotel.hotel_code].filter(Boolean).join(' · ')}
        actions={<StatusPill tone={hotelStatusTone(hotel.status)}>{hotelStatusLabel(hotel.status, locale)}</StatusPill>}
      />
      <dl className={styles.facts}>
        <div>
          <dt>{t('Yönetici', 'Manager')}</dt>
          <dd>{hotel.managers.length ? hotel.managers.map((m) => m.email).join(', ') : '—'}</dd>
        </div>
        <div>
          <dt>{t('İzinli alan adları', 'Allowed domains')}</dt>
          <dd>{hotel.allowed_origins.length ? hotel.allowed_origins.join(', ') : t('henüz yok', 'none yet')}</dd>
        </div>
        <div>
          <dt>{t('Widget anahtarı', 'Widget key')}</dt>
          <dd><code>{hotel.public_widget_key}</code></dd>
        </div>
      </dl>
      <div className={styles.gapTop}>
        <StatusActions hotel={hotel} locale={locale} />
      </div>
      <HotelRunnerCodes hotel={hotel} locale={locale} />
    </Card>
  );
}

export function PlatformHotelsView({
  hotels,
  loadError,
  locale,
}: {
  hotels: PlatformHotel[];
  loadError: string | null;
  locale: Locale;
}) {
  const t = (tr: string, en: string) => tx(locale, tr, en);
  return (
    <div className={styles.stack}>
      <CreateHotelForm locale={locale} />
      <section aria-labelledby="hotels-title" className={styles.stack}>
        <h2 id="hotels-title" style={{ margin: 0 }}>
          {t('Oteller', 'Hotels')} ({hotels.length})
        </h2>
        {loadError && <Notice tone="warning">{loadError}</Notice>}
        {!loadError && hotels.length === 0 && (
          <EmptyState headingLevel={3} title={t('Henüz otel yok', 'No hotels yet')} description={t('Yukarıdaki formla ilk oteli ekleyin.', 'Add the first hotel with the form above.')} />
        )}
        {hotels.map((h) => (
          <HotelCard key={h.id} hotel={h} locale={locale} />
        ))}
      </section>
    </div>
  );
}
