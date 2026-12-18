-- 0023 — Veri API'si rollerini kilitle (anon / authenticated).
--
-- Neden: Supabase her yeni tabloya, diziye ve fonksiyona varsayılan olarak
-- `anon` (herkese açık publishable anahtar) ve `authenticated` (giriş yapmış
-- kullanıcı JWT'si) rollerine TAM yetki verir. Panelin JS paketinde bu anahtar
-- görünür. Bugüne kadar RLS (yalnız tenant SELECT policy'leri) sayesinde bu
-- yolla veri okunamıyor/yazılamıyordu; ama TRUNCATE gibi RLS'in kapsamadığı
-- yetkiler, GraphQL şema keşfi ve "bir tabloda RLS unutulursa" riski kalıyordu.
--
-- Mimari: Panel Supabase'i YALNIZ kimlik doğrulama (Auth) için kullanır. Tüm veri
-- erişimi API üzerinden service_role ile yapılır; tenant (hotel_id) API'nin
-- AuthGuard'ında kullanıcının users satırından türetilir. Bu yüzden anon ve
-- authenticated rollerinin public şemasında HİÇBİR yetkiye ihtiyacı yoktur.
--
-- Bu migration:
--   1) public şemasındaki tüm tablo ve dizilerde anon/authenticated yetkilerini kaldırır,
--   2) public şemasındaki tüm fonksiyonlarda PUBLIC/anon/authenticated EXECUTE'u
--      kaldırır, service_role'e açıkça verir,
--   3) Bundan sonra oluşturulacak nesneler için varsayılan yetkileri de kapatır.
-- RLS ve tenant SELECT policy'leri ikinci savunma hattı olarak YERİNDE KALIR.
-- Veri ve şema değişmez; yalnız yetkiler. Tekrar çalıştırılabilir.
-- service_role'e DOKUNULMAZ (API çalışmaya devam eder).

-- 1) Tablolar ve diziler
REVOKE ALL ON ALL TABLES    IN SCHEMA public FROM anon, authenticated;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM anon, authenticated;

-- 2) Fonksiyonlar (PUBLIC üzerinden gelen varsayılan EXECUTE dahil)
DO $$
DECLARE
    r record;
BEGIN
    FOR r IN
        SELECT p.oid::regprocedure AS sig
          FROM pg_proc p
          JOIN pg_namespace n ON n.oid = p.pronamespace
         WHERE n.nspname = 'public'
           AND p.prokind = 'f'
    LOOP
        EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon, authenticated', r.sig);
        EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO service_role', r.sig);
    END LOOP;
END
$$;

-- 3) Gelecekteki nesneler: varsayılan yetkileri kapat. Supabase'de nesneleri
--    `postgres` (SQL Editor / migration) ve `supabase_admin` oluşturur; yetkimiz
--    olmayan ya da var olmayan rol atlanır (NOTICE).
DO $$
DECLARE
    v_role text;
BEGIN
    FOREACH v_role IN ARRAY ARRAY['postgres', 'supabase_admin', current_user]
    LOOP
        BEGIN
            EXECUTE format('ALTER DEFAULT PRIVILEGES FOR ROLE %I IN SCHEMA public '
                           'REVOKE ALL ON TABLES FROM anon, authenticated', v_role);
            EXECUTE format('ALTER DEFAULT PRIVILEGES FOR ROLE %I IN SCHEMA public '
                           'REVOKE ALL ON SEQUENCES FROM anon, authenticated', v_role);
            EXECUTE format('ALTER DEFAULT PRIVILEGES FOR ROLE %I IN SCHEMA public '
                           'REVOKE ALL ON FUNCTIONS FROM anon, authenticated', v_role);
            -- PUBLIC'in fonksiyon EXECUTE varsayılanı şema bazında kaldırılamaz;
            -- rol genelinde kaldırılır (migration'lar zaten açık GRANT kullanır).
            EXECUTE format('ALTER DEFAULT PRIVILEGES FOR ROLE %I '
                           'REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC', v_role);
        EXCEPTION
            WHEN undefined_object OR insufficient_privilege THEN
                RAISE NOTICE '0023: % rolü için varsayılan yetkiler atlandı (%)',
                    v_role, SQLERRM;
        END;
    END LOOP;
END
$$;
