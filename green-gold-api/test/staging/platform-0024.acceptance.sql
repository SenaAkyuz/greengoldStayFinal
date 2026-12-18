-- 0024 kabul testleri (W1–W10): platform_admins + platform_audit_log.
-- Çalıştırma sırası: bootstrap → vault stub → 0001..0022 → 0023 (lockdown
-- setup/verify) → 0024 (iki kez, idempotent) → BU DOSYA.
-- Test verisi tek transaction içinde yazılır ve sonda ROLLBACK edilir.

-- Supabase'de service_role BYPASSRLS'tir; vanilla Postgres stub'ında değil.
-- (YALNIZCA test: gerçek ortamda bu satır gerekmez ve çalıştırılmaz.)
ALTER ROLE service_role BYPASSRLS;

-- W1: tablolar var, RLS açık, policy yok (service_role dışı erişim kapalı).
DO $$
BEGIN
  ASSERT to_regclass('public.platform_admins') IS NOT NULL, 'W1: platform_admins yok';
  ASSERT to_regclass('public.platform_audit_log') IS NOT NULL, 'W1: platform_audit_log yok';
  ASSERT (SELECT relrowsecurity FROM pg_class WHERE oid = 'public.platform_admins'::regclass),
    'W1: platform_admins RLS kapalı';
  ASSERT (SELECT relrowsecurity FROM pg_class WHERE oid = 'public.platform_audit_log'::regclass),
    'W1: platform_audit_log RLS kapalı';
  ASSERT NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public'
                      AND tablename IN ('platform_admins', 'platform_audit_log')),
    'W1: bu tablolarda policy olmamalı';
  RAISE NOTICE 'W1 PASS — tablolar var, RLS açık, policy yok';
END $$;

-- W2: anon/authenticated hiçbir yetkiye sahip değil (0023 kilidi korunuyor).
DO $$
DECLARE v_n int;
BEGIN
  SELECT count(*) INTO v_n FROM information_schema.role_table_grants
   WHERE table_schema = 'public' AND grantee IN ('anon', 'authenticated', 'PUBLIC')
     AND table_name IN ('platform_admins', 'platform_audit_log');
  ASSERT v_n = 0, format('W2: %s yetki kaldı', v_n);
  ASSERT NOT has_function_privilege('anon', 'public.platform_audit_log_immutable()', 'EXECUTE'),
    'W2: anon tetikleyici fonksiyonunu çağıramamalı';
  ASSERT NOT has_function_privilege('authenticated', 'public.platform_audit_log_immutable()', 'EXECUTE'),
    'W2: authenticated tetikleyici fonksiyonunu çağıramamalı';
  RAISE NOTICE 'W2 PASS — anon/authenticated yetkisi yok';
END $$;

-- W3: service_role yetkileri tam istenen kadar.
DO $$
BEGIN
  ASSERT has_table_privilege('service_role', 'public.platform_admins', 'SELECT,INSERT,DELETE'),
    'W3: service_role platform_admins SELECT/INSERT/DELETE';
  ASSERT has_table_privilege('service_role', 'public.platform_audit_log', 'SELECT,INSERT'),
    'W3: service_role audit SELECT/INSERT';
  ASSERT NOT has_table_privilege('service_role', 'public.platform_audit_log', 'UPDATE'),
    'W3: service_role audit UPDATE olmamalı';
  ASSERT NOT has_table_privilege('service_role', 'public.platform_audit_log', 'DELETE'),
    'W3: service_role audit DELETE olmamalı';
  ASSERT NOT has_table_privilege('service_role', 'public.platform_audit_log', 'TRUNCATE'),
    'W3: service_role audit TRUNCATE olmamalı';
  RAISE NOTICE 'W3 PASS — service_role: admins S/I/D, audit yalnız S/I';
END $$;

BEGIN;

-- Test verisi
INSERT INTO auth.users (id) VALUES
  ('00000000-0000-0000-0000-00000000a001'),
  ('00000000-0000-0000-0000-00000000a002');
INSERT INTO public.hotels (id, name, hotel_code)
VALUES ('00000000-0000-0000-0000-00000000b001', 'W Otel', 'HTL-W0024');

-- W4: service_role ekleyip okuyabiliyor (identity dizisi ayrı yetki istemiyor).
SET ROLE service_role;
INSERT INTO public.platform_admins (auth_user_id, note)
VALUES ('00000000-0000-0000-0000-00000000a001', 'ilk yönetici');
INSERT INTO public.platform_audit_log
  (request_id, actor_kind, actor_auth_user_id, action, hotel_id, outcome, details)
VALUES
  (gen_random_uuid(), 'platform_admin', '00000000-0000-0000-0000-00000000a001',
   'hotel.activate', '00000000-0000-0000-0000-00000000b001', 'attempt', '{}'),
  (gen_random_uuid(), 'operator_cli', NULL, 'platform_admin.grant', NULL, 'success', '{"via":"cli"}');
DO $$
BEGIN
  ASSERT (SELECT count(*) FROM public.platform_admins) = 1, 'W4: admin okunamadı';
  ASSERT (SELECT count(*) FROM public.platform_audit_log) >= 2, 'W4: audit okunamadı';
  RAISE NOTICE 'W4 PASS — service_role ekledi ve okudu';
END $$;

-- W5: service_role denetim kaydını DEĞİŞTİREMEZ / SİLEMEZ / BOŞALTAMAZ.
DO $$
DECLARE v_ok boolean;
BEGIN
  BEGIN
    UPDATE public.platform_audit_log SET outcome = 'success';
    v_ok := false;
  EXCEPTION WHEN insufficient_privilege THEN v_ok := true;
  END;
  ASSERT v_ok, 'W5: service_role UPDATE reddedilmeliydi';
  BEGIN
    DELETE FROM public.platform_audit_log;
    v_ok := false;
  EXCEPTION WHEN insufficient_privilege THEN v_ok := true;
  END;
  ASSERT v_ok, 'W5: service_role DELETE reddedilmeliydi';
  BEGIN
    EXECUTE 'TRUNCATE public.platform_audit_log';
    v_ok := false;
  EXCEPTION WHEN insufficient_privilege THEN v_ok := true;
  END;
  ASSERT v_ok, 'W5: service_role TRUNCATE reddedilmeliydi';
  RAISE NOTICE 'W5 PASS — service_role audit kaydını değiştiremez';
END $$;
RESET ROLE;

-- W6: yetki olsa bile (süper kullanıcı) tetikleyici UPDATE/DELETE/TRUNCATE'i reddeder.
DO $$
DECLARE v_ok boolean;
BEGIN
  BEGIN
    UPDATE public.platform_audit_log SET outcome = 'success';
    v_ok := false;
  EXCEPTION WHEN insufficient_privilege THEN v_ok := true;
  END;
  ASSERT v_ok, 'W6: süper kullanıcı UPDATE tetikleyiciyle reddedilmeliydi';
  BEGIN
    DELETE FROM public.platform_audit_log;
    v_ok := false;
  EXCEPTION WHEN insufficient_privilege THEN v_ok := true;
  END;
  ASSERT v_ok, 'W6: süper kullanıcı DELETE tetikleyiciyle reddedilmeliydi';
  BEGIN
    EXECUTE 'TRUNCATE public.platform_audit_log';
    v_ok := false;
  EXCEPTION WHEN insufficient_privilege THEN v_ok := true;
  END;
  ASSERT v_ok, 'W6: süper kullanıcı TRUNCATE tetikleyiciyle reddedilmeliydi';
  RAISE NOTICE 'W6 PASS — append-only tetikleyici süper kullanıcıda da çalışıyor';
END $$;

-- W7: CHECK kısıtları (bilinmeyen eylem, aktörsüz admin, nesne olmayan/büyük details).
DO $$
DECLARE v_ok boolean;
BEGIN
  BEGIN
    INSERT INTO public.platform_audit_log (request_id, actor_kind, actor_auth_user_id, action, outcome)
    VALUES (gen_random_uuid(), 'platform_admin', '00000000-0000-0000-0000-00000000a001', 'hotel.delete', 'success');
    v_ok := false;
  EXCEPTION WHEN check_violation THEN v_ok := true;
  END;
  ASSERT v_ok, 'W7: bilinmeyen eylem reddedilmeliydi';
  BEGIN
    INSERT INTO public.platform_audit_log (request_id, actor_kind, action, outcome)
    VALUES (gen_random_uuid(), 'platform_admin', 'hotels.list', 'success');
    v_ok := false;
  EXCEPTION WHEN check_violation THEN v_ok := true;
  END;
  ASSERT v_ok, 'W7: aktörsüz platform_admin satırı reddedilmeliydi';
  BEGIN
    INSERT INTO public.platform_audit_log (request_id, actor_kind, action, outcome, details)
    VALUES (gen_random_uuid(), 'operator_cli', 'hotels.list', 'success', '[1,2]');
    v_ok := false;
  EXCEPTION WHEN check_violation THEN v_ok := true;
  END;
  ASSERT v_ok, 'W7: nesne olmayan details reddedilmeliydi';
  BEGIN
    INSERT INTO public.platform_audit_log (request_id, actor_kind, action, outcome, details)
    VALUES (gen_random_uuid(), 'operator_cli', 'hotels.list', 'success',
            jsonb_build_object('x', repeat(md5(random()::text), 200)));
    v_ok := false;
  EXCEPTION WHEN check_violation THEN v_ok := true;
  END;
  ASSERT v_ok, 'W7: 2 KB üstü details reddedilmeliydi';
  BEGIN
    INSERT INTO public.platform_audit_log (request_id, actor_kind, action, outcome)
    VALUES (gen_random_uuid(), 'operator_cli', 'hotels.list', 'maybe');
    v_ok := false;
  EXCEPTION WHEN check_violation THEN v_ok := true;
  END;
  ASSERT v_ok, 'W7: bilinmeyen outcome reddedilmeliydi';
  RAISE NOTICE 'W7 PASS — audit CHECK kısıtları';
END $$;

-- W8: platform_admins yalnız var olan auth kullanıcısına bağlanır; auth
--     kullanıcısı silinince yetki de gider (CASCADE). Not uzunluğu sınırlı.
DO $$
DECLARE v_ok boolean;
BEGIN
  BEGIN
    INSERT INTO public.platform_admins (auth_user_id) VALUES ('00000000-0000-0000-0000-00000000ffff');
    v_ok := false;
  EXCEPTION WHEN foreign_key_violation THEN v_ok := true;
  END;
  ASSERT v_ok, 'W8: olmayan auth kullanıcısı reddedilmeliydi';
  BEGIN
    INSERT INTO public.platform_admins (auth_user_id, note)
    VALUES ('00000000-0000-0000-0000-00000000a002', repeat('x', 201));
    v_ok := false;
  EXCEPTION WHEN check_violation THEN v_ok := true;
  END;
  ASSERT v_ok, 'W8: 200 karakterden uzun not reddedilmeliydi';
  DELETE FROM auth.users WHERE id = '00000000-0000-0000-0000-00000000a001';
  ASSERT NOT EXISTS (SELECT 1 FROM public.platform_admins
                      WHERE auth_user_id = '00000000-0000-0000-0000-00000000a001'),
    'W8: auth kullanıcısı silinince yönetici satırı da silinmeliydi';
  ASSERT EXISTS (SELECT 1 FROM public.platform_audit_log
                  WHERE actor_auth_user_id = '00000000-0000-0000-0000-00000000a001'),
    'W8: denetim kaydı kullanıcı silinse de kalmalı';
  RAISE NOTICE 'W8 PASS — FK/CASCADE, not sınırı, denetim kaydı kalıcı';
END $$;

-- W9: otel silinebilir (oluşturma geri alınırken) — denetim kaydı FK'siz, kalır.
DO $$
BEGIN
  DELETE FROM public.hotels WHERE id = '00000000-0000-0000-0000-00000000b001';
  ASSERT EXISTS (SELECT 1 FROM public.platform_audit_log
                  WHERE hotel_id = '00000000-0000-0000-0000-00000000b001'),
    'W9: otel silinince denetim kaydı kalmalı';
  RAISE NOTICE 'W9 PASS — otel silme denetim kaydına takılmıyor, kayıt kalıyor';
END $$;

-- W10: anon/authenticated ile gerçek okuma/yazma denemesi reddediliyor.
DO $$
DECLARE v_ok boolean;
BEGIN
  SET LOCAL ROLE anon;
  BEGIN
    PERFORM 1 FROM public.platform_admins LIMIT 1;
    v_ok := false;
  EXCEPTION WHEN insufficient_privilege THEN v_ok := true;
  END;
  RESET ROLE;
  ASSERT v_ok, 'W10: anon platform_admins SELECT reddedilmeliydi';
  SET LOCAL ROLE authenticated;
  BEGIN
    INSERT INTO public.platform_admins (auth_user_id) VALUES ('00000000-0000-0000-0000-00000000a002');
    v_ok := false;
  EXCEPTION WHEN insufficient_privilege THEN v_ok := true;
  END;
  RESET ROLE;
  ASSERT v_ok, 'W10: authenticated kendini yönetici yapamamalı';
  SET LOCAL ROLE authenticated;
  BEGIN
    PERFORM 1 FROM public.platform_audit_log LIMIT 1;
    v_ok := false;
  EXCEPTION WHEN insufficient_privilege THEN v_ok := true;
  END;
  RESET ROLE;
  ASSERT v_ok, 'W10: authenticated audit SELECT reddedilmeliydi';
  RAISE NOTICE 'W10 PASS — anon/authenticated okuyamıyor, kendini yönetici yapamıyor';
END $$;

ROLLBACK;

ALTER ROLE service_role NOBYPASSRLS;
