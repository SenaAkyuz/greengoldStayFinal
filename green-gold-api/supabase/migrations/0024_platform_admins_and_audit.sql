-- 0024 — Platform yöneticileri (Green Gold ekibi) ve platform denetim kaydı.
--
-- Neden: Otel ekleme / aktive etme / askıya alma ve HotelRunner Store kodu
-- verme bugüne kadar yalnız komut satırı script'leriyle (service_role) yapılıyordu.
-- Panelde yalnız platform yöneticilerinin görebildiği bir "Oteller" bölümü için
-- iki şey gerekir: (1) kimin platform yöneticisi olduğunu tutan bir kayıt,
-- (2) bu kişilerin her işleminin silinemez denetim kaydı.
--
-- Tasarım kararı — `users.role = 'platform_admin'` DEĞİL, ayrı tablo:
--   * `users` bir OTEL (tenant) tablosudur: `hotel_id NOT NULL`. Platform
--     yöneticisi hiçbir otele ait değildir; role'ü users'a koymak ya sahte bir
--     otel bağı ister ya da hotel_id'yi nullable yapıp tüm tenant sorgularını
--     riske atar (AuthGuard'ın tenant kaynağı users.hotel_id'dir).
--   * Yetki yükseltme yüzeyi küçülür: `users` satırına yazan her yol (otel
--     oluşturma, demo kullanıcısını yeniden bağlama, ileride "kullanıcı davet
--     et") yanlışlıkla ya da bir açıkla role'ü değiştirebilirse kişi TÜM
--     platformun yöneticisi olurdu. Ayrı tabloya yalnız bu migration'da
--     tanımlanan yollar yazar (SQL Editor / grant-platform-admin script'i).
--   * Denetlemesi ve geri alması kolay: kimin yönetici olduğu tek tabloda;
--     yetkiyi kaldırmak bir satırı silmektir, otel profiline dokunulmaz.
--
-- Güvenlik:
--   * Panel Supabase'i YALNIZ Auth için kullanır; tüm veri erişimi API →
--     service_role. Bu yüzden anon/authenticated'a HİÇBİR yetki verilmez
--     (0023 kilidi; schema_health.sql 11–12. kontroller yakalar).
--   * RLS iki tabloda da açık ve policy YOK → service_role dışında kimse
--     okuyamaz/yazamaz (ikinci savunma hattı).
--   * Denetim kaydı EKLEMEYE AÇIK, değiştirilemez: UPDATE/DELETE/TRUNCATE bir
--     tetikleyiciyle reddedilir — service_role (API anahtarı) sızsa bile geçmiş
--     kayıtlar sessizce silinemez. Tetikleyiciyi yalnız tablo sahibi (postgres)
--     kaldırabilir.
--   * Denetim kaydına kişisel veri ve token YAZILMAZ: kim (auth kullanıcı id),
--     ne (action), ne zaman, hangi otel (hotel_id), sonuç. `details` yalnız
--     küçük, kişisel veri içermeyen alanlar taşır (ör. ortam, HTTP durum kodu).
--
-- Tekrar çalıştırılabilir (IF NOT EXISTS / OR REPLACE / DROP IF EXISTS).

-- ---------------------------------------------------------------------------
-- 1) Platform yöneticileri
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.platform_admins (
    auth_user_id  UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
    -- Kişisel veri YAZMAYIN; ör. "operasyon ekibi", "ilk yönetici".
    note          TEXT CHECK (note IS NULL OR char_length(note) <= 200),
    created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

COMMENT ON TABLE public.platform_admins IS
  'Green Gold platform yöneticileri (otel ekler/aktive eder). Yalnız API (service_role) okur. '
  'Eklemek: npm run grant-platform-admin -- --email <e-posta> (bkz. scripts/README.md).';

ALTER TABLE public.platform_admins ENABLE ROW LEVEL SECURITY;

-- ---------------------------------------------------------------------------
-- 2) Platform denetim kaydı (append-only)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.platform_audit_log (
    id                  BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    occurred_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
    -- Aynı işlemin 'attempt' ve sonuç satırlarını eşler.
    request_id          UUID NOT NULL,
    -- platform_admin: panel/API üzerinden; operator_cli: service_role script'i.
    actor_kind          TEXT NOT NULL CHECK (actor_kind IN ('platform_admin', 'operator_cli')),
    -- FK YOK (bilinçli): kayıt, kullanıcı silinse de kalmalı.
    actor_auth_user_id  UUID,
    action              TEXT NOT NULL CHECK (action IN (
                            'access.denied',
                            'hotels.list',
                            'hotel.create',
                            'hotel.activate',
                            'hotel.suspend',
                            'hotelrunner_code.create',
                            'hotelrunner_code.revoke',
                            'platform_admin.grant',
                            'platform_admin.revoke'
                        )),
    -- FK YOK (bilinçli): otel silinse (ör. oluşturma geri alınırsa) kayıt kalmalı.
    hotel_id            UUID,
    outcome             TEXT NOT NULL CHECK (outcome IN ('attempt', 'success', 'denied', 'error')),
    details             JSONB NOT NULL DEFAULT '{}'::jsonb
                          CHECK (jsonb_typeof(details) = 'object' AND pg_column_size(details) <= 2048),
    CONSTRAINT platform_audit_actor_present CHECK (
        actor_kind = 'operator_cli' OR actor_auth_user_id IS NOT NULL
    )
);

COMMENT ON TABLE public.platform_audit_log IS
  'Platform yöneticisi işlemlerinin değiştirilemez denetim kaydı. Kişisel veri/token yazılmaz.';

CREATE INDEX IF NOT EXISTS idx_platform_audit_occurred
    ON public.platform_audit_log (occurred_at DESC);
CREATE INDEX IF NOT EXISTS idx_platform_audit_hotel
    ON public.platform_audit_log (hotel_id, occurred_at DESC) WHERE hotel_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_platform_audit_actor
    ON public.platform_audit_log (actor_auth_user_id, occurred_at DESC);

ALTER TABLE public.platform_audit_log ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.platform_audit_log_immutable()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog
AS $$
BEGIN
    RAISE EXCEPTION 'platform_audit_log değiştirilemez (% reddedildi)', TG_OP
        USING ERRCODE = 'insufficient_privilege';
END
$$;

DROP TRIGGER IF EXISTS platform_audit_log_no_update ON public.platform_audit_log;
CREATE TRIGGER platform_audit_log_no_update
    BEFORE UPDATE OR DELETE ON public.platform_audit_log
    FOR EACH ROW EXECUTE FUNCTION public.platform_audit_log_immutable();

DROP TRIGGER IF EXISTS platform_audit_log_no_truncate ON public.platform_audit_log;
CREATE TRIGGER platform_audit_log_no_truncate
    BEFORE TRUNCATE ON public.platform_audit_log
    FOR EACH STATEMENT EXECUTE FUNCTION public.platform_audit_log_immutable();

-- ---------------------------------------------------------------------------
-- 3) Yetkiler — yalnız service_role. 0023'ün varsayılan yetki kilidi zaten
--    kapsıyor; yine de açıkça (migration hangi rolle çalışırsa çalışsın).
-- ---------------------------------------------------------------------------
REVOKE ALL ON public.platform_admins    FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.platform_audit_log FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.platform_audit_log_immutable() FROM PUBLIC, anon, authenticated;

GRANT SELECT, INSERT, DELETE ON public.platform_admins TO service_role;
-- Denetim kaydı: okuma + ekleme. UPDATE/DELETE/TRUNCATE yetkisi VERİLMEZ
-- (tetikleyici ayrıca reddeder).
GRANT SELECT, INSERT ON public.platform_audit_log TO service_role;
REVOKE UPDATE, DELETE, TRUNCATE ON public.platform_audit_log FROM service_role;
