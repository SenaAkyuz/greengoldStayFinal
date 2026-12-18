-- 0023 kabul testleri (V1–V7). Önce Supabase'in varsayılan yetkileri taklit
-- edilir (anon/authenticated'a TAM yetki), sonra 0023 uygulanır, sonra doğrulanır.
-- Çalıştırma sırası: bootstrap → vault stub → 0001..0022 → BU DOSYANIN 1. BÖLÜMÜ
-- → 0023 → BU DOSYANIN 2. BÖLÜMÜ. Runbook'ta iki parça halinde çağrılır:
--   psql ... -v phase=setup  -f lockdown-0023.acceptance.sql
--   psql ... -f supabase/migrations/0023_lock_down_data_api_roles.sql
--   psql ... -v phase=verify -f lockdown-0023.acceptance.sql

\if :{?phase}
\else
  \echo 'phase değişkeni gerekli (setup | verify)'
  \quit
\endif

SELECT :'phase' = 'setup' AS is_setup \gset

\if :is_setup
-- ---------------------------------------------------------------------------
-- SETUP: Supabase varsayılanını taklit et
-- ---------------------------------------------------------------------------
GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;
GRANT ALL ON ALL TABLES    IN SCHEMA public TO anon, authenticated, service_role;
GRANT ALL ON ALL SEQUENCES IN SCHEMA public TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.current_hotel_id() TO anon, authenticated;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO anon, authenticated;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON FUNCTIONS TO anon, authenticated;

-- Supabase'in ensure_rls benzeri event trigger'ı: yeni tabloya RLS açar.
CREATE OR REPLACE FUNCTION public.rls_auto_enable_test()
RETURNS event_trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE r record;
BEGIN
  FOR r IN SELECT * FROM pg_event_trigger_ddl_commands() WHERE command_tag = 'CREATE TABLE'
  LOOP
    EXECUTE format('ALTER TABLE %s ENABLE ROW LEVEL SECURITY', r.object_identity);
  END LOOP;
END $$;
DROP EVENT TRIGGER IF EXISTS ensure_rls_test;
CREATE EVENT TRIGGER ensure_rls_test ON ddl_command_end
  WHEN TAG IN ('CREATE TABLE') EXECUTE FUNCTION public.rls_auto_enable_test();

DO $$ BEGIN
  ASSERT has_table_privilege('anon', 'public.reservations', 'SELECT'),
    'setup: taklit anon SELECT vermeliydi';
  RAISE NOTICE 'SETUP OK — Supabase varsayılan yetkileri taklit edildi';
END $$;

\else
-- ---------------------------------------------------------------------------
-- VERIFY
-- ---------------------------------------------------------------------------

-- V1: anon/authenticated hiçbir public tablosunda hiçbir yetkiye sahip değil.
DO $$
DECLARE v_n int;
BEGIN
  SELECT count(*) INTO v_n
    FROM information_schema.role_table_grants
   WHERE table_schema = 'public' AND grantee IN ('anon', 'authenticated');
  ASSERT v_n = 0, format('V1: %s tablo yetkisi kaldı', v_n);
  RAISE NOTICE 'V1 PASS — anon/authenticated tablo yetkisi yok';
END $$;

-- V2: hiçbir public fonksiyonu anon/authenticated tarafından çağrılamıyor.
DO $$
DECLARE v_list text;
BEGIN
  SELECT string_agg(p.proname, ',') INTO v_list
    FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
   WHERE n.nspname = 'public' AND p.prokind = 'f'
     AND (has_function_privilege('anon', p.oid, 'EXECUTE')
          OR has_function_privilege('authenticated', p.oid, 'EXECUTE'));
  ASSERT v_list IS NULL, 'V2: çağrılabilir fonksiyon kaldı: ' || v_list;
  RAISE NOTICE 'V2 PASS — anon/authenticated fonksiyon çağıramıyor';
END $$;

-- V3: service_role yetkileri sağlam (API çalışır).
DO $$
BEGIN
  ASSERT has_table_privilege('service_role', 'public.reservations', 'SELECT,INSERT,UPDATE'),
    'V3: service_role reservations';
  ASSERT has_table_privilege('service_role', 'public.hotelrunner_store_activations', 'SELECT,INSERT,UPDATE'),
    'V3: service_role store_activations';
  ASSERT has_function_privilege('service_role',
    'public.ingest_reservation_event(uuid,text,text,text,jsonb,text,text,timestamptz,boolean,jsonb,jsonb)', 'EXECUTE'),
    'V3: service_role ingest';
  ASSERT has_function_privilege('service_role',
    'public.hotelrunner_store_activate(text,text,text,jsonb,text)', 'EXECUTE'),
    'V3: service_role store_activate';
  ASSERT has_function_privilege('service_role', 'public.integration_secret_get(text)', 'EXECUTE'),
    'V3: service_role secret_get';
  RAISE NOTICE 'V3 PASS — service_role yetkileri yerinde';
END $$;

-- V4: anon rolüyle gerçek okuma/yazma/TRUNCATE denemesi reddediliyor.
DO $$
DECLARE v_ok boolean;
BEGIN
  SET LOCAL ROLE anon;
  BEGIN
    PERFORM 1 FROM public.reservations LIMIT 1;
    v_ok := false;
  EXCEPTION WHEN insufficient_privilege THEN v_ok := true;
  END;
  ASSERT v_ok, 'V4: anon SELECT reddedilmeliydi';
  BEGIN
    EXECUTE 'TRUNCATE public.widget_events';
    v_ok := false;
  EXCEPTION WHEN insufficient_privilege THEN v_ok := true;
  END;
  ASSERT v_ok, 'V4: anon TRUNCATE reddedilmeliydi';
  BEGIN
    PERFORM public.current_hotel_id();
    v_ok := false;
  EXCEPTION WHEN insufficient_privilege THEN v_ok := true;
  END;
  ASSERT v_ok, 'V4: anon current_hotel_id reddedilmeliydi';
  RESET ROLE;
  RAISE NOTICE 'V4 PASS — anon SELECT/TRUNCATE/RPC reddedildi';
END $$;

-- V5: authenticated rolüyle INSERT reddediliyor.
DO $$
DECLARE v_ok boolean;
BEGIN
  SET LOCAL ROLE authenticated;
  BEGIN
    INSERT INTO public.hotels (name) VALUES ('x');
    v_ok := false;
  EXCEPTION WHEN insufficient_privilege THEN v_ok := true;
  END;
  RESET ROLE;
  ASSERT v_ok, 'V5: authenticated INSERT reddedilmeliydi';
  RAISE NOTICE 'V5 PASS — authenticated INSERT reddedildi';
END $$;

-- V6: 0023'ten SONRA oluşturulan tablo da anon/authenticated'a kapalı,
--     ve EXECUTE'u kaldırılmış event trigger hâlâ çalışıyor (RLS otomatik açılıyor).
CREATE TABLE public.zz_lockdown_probe (id int);
-- Süper kullanıcı olmayan bir rol tablo oluştursun: Supabase'de SQL Editor'ın
-- `postgres` rolü süper kullanıcı değildir; EXECUTE kaldırılmış event trigger
-- fonksiyonunun yine de çalıştığını gerçekçi koşulda kanıtlar.
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'zz_ddl_probe') THEN
    CREATE ROLE zz_ddl_probe NOLOGIN;
  END IF;
END $$;
GRANT USAGE, CREATE ON SCHEMA public TO zz_ddl_probe;
SET ROLE zz_ddl_probe;
CREATE TABLE public.zz_lockdown_probe2 (id int);
RESET ROLE;
DO $$
BEGIN
  ASSERT NOT has_table_privilege('anon', 'public.zz_lockdown_probe', 'SELECT'),
    'V6: yeni tabloda anon SELECT olmamalı';
  ASSERT NOT has_table_privilege('authenticated', 'public.zz_lockdown_probe', 'INSERT'),
    'V6: yeni tabloda authenticated INSERT olmamalı';
  ASSERT (SELECT relrowsecurity FROM pg_class WHERE oid = 'public.zz_lockdown_probe'::regclass),
    'V6: event trigger (süper kullanıcı) RLS açmalıydı';
  ASSERT (SELECT relrowsecurity FROM pg_class WHERE oid = 'public.zz_lockdown_probe2'::regclass),
    'V6: event trigger (süper kullanıcı OLMAYAN rol) RLS açmalıydı';
  RAISE NOTICE 'V6 PASS — yeni nesneler kapalı, event trigger süper kullanıcı olmayan rolde de çalışıyor';
END $$;
DROP TABLE public.zz_lockdown_probe;
DROP TABLE public.zz_lockdown_probe2;
REVOKE ALL ON SCHEMA public FROM zz_ddl_probe;
DROP ROLE zz_ddl_probe;

-- V7: RLS ve tenant policy'leri yerinde (ikinci savunma hattı).
DO $$
DECLARE v_off text;
BEGIN
  SELECT string_agg(c.relname, ',') INTO v_off
    FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
   WHERE n.nspname = 'public' AND c.relkind = 'r' AND NOT c.relrowsecurity;
  ASSERT v_off IS NULL, 'V7: RLS kapalı tablo: ' || v_off;
  RAISE NOTICE 'V7 PASS — tüm tablolarda RLS açık';
END $$;

DROP EVENT TRIGGER IF EXISTS ensure_rls_test;
DROP FUNCTION IF EXISTS public.rls_auto_enable_test();
\endif
