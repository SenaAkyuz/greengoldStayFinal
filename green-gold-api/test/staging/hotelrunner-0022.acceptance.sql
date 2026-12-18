-- 0022 kabul testleri (tek kullanımlık Postgres). Her test NOTICE: Uxx PASS basar.
\set ON_ERROR_STOP 1
SET client_min_messages = notice;

-- Ortak veri
INSERT INTO hotels (id, name, public_widget_key, hotel_code)
VALUES ('11111111-1111-1111-1111-111111111111', 'Otel A', 'key-a', 'HTL-A'),
       ('22222222-2222-2222-2222-222222222222', 'Otel B', 'key-b', 'HTL-B');
INSERT INTO hotel_integrations (id, hotel_id, provider, environment, status, external_property_id, product_code, secret_ref)
VALUES ('aaaaaaaa-0000-0000-0000-000000000001', '11111111-1111-1111-1111-111111111111', 'hotelrunner', 'sandbox', 'active', '777', 'GREENGOLD', 'HR_A_REF');

-- U1: yeni rezervasyon konaklama alanlarıyla yazılır
DO $$
DECLARE r JSONB; v reservations%ROWTYPE;
BEGIN
  r := ingest_reservation_event('aaaaaaaa-0000-0000-0000-000000000001','ev1','R1','h',
        '{"property_id":"777"}'::jsonb,'processed',NULL,NULL,FALSE,
        '{"booking_status":"confirmed","provider_updated_at":"2026-02-23T10:00:00Z","arrival_date":"2026-02-23","departure_date":"2026-02-25","nights":2,"room_count":3,"room_nights":6}'::jsonb,
        '{"selected":true,"amount_minor":300,"currency":"EUR","status":"pending","line_item_reference":"GREENGOLD"}'::jsonb);
  SELECT * INTO v FROM reservations WHERE provider_reservation_id='R1';
  ASSERT v.arrival_date='2026-02-23' AND v.departure_date='2026-02-25' AND v.nights=2 AND v.room_count=3 AND v.room_nights=6, 'U1 alanlar';
  RAISE NOTICE 'U1 PASS';
END $$;

-- U2: konaklama alanı olmayan güncelleme mevcut değerleri korur (eski API kodu)
DO $$
DECLARE v reservations%ROWTYPE;
BEGIN
  PERFORM ingest_reservation_event('aaaaaaaa-0000-0000-0000-000000000001','ev2','R1','h',
        '{"property_id":"777"}'::jsonb,'processed',NULL,'2026-02-23T10:00:00Z',TRUE,
        '{"booking_status":"cancelled","provider_updated_at":"2026-02-24T10:00:00Z"}'::jsonb,
        '{"selected":true,"amount_minor":300,"currency":"EUR","status":"voided","line_item_reference":"GREENGOLD"}'::jsonb);
  SELECT * INTO v FROM reservations WHERE provider_reservation_id='R1';
  ASSERT v.booking_status='cancelled' AND v.nights=2 AND v.room_nights=6 AND v.room_count=3, 'U2 korunmadı';
  RAISE NOTICE 'U2 PASS';
END $$;

-- U3: konaklama alanı yeni değerle güncellenir
DO $$
DECLARE v reservations%ROWTYPE;
BEGIN
  PERFORM ingest_reservation_event('aaaaaaaa-0000-0000-0000-000000000001','ev3','R2','h',
        '{"property_id":"777"}'::jsonb,'processed',NULL,NULL,FALSE,
        '{"booking_status":"confirmed","provider_updated_at":"2026-03-01T10:00:00Z","nights":2,"room_nights":2}'::jsonb, NULL);
  PERFORM ingest_reservation_event('aaaaaaaa-0000-0000-0000-000000000001','ev4','R2','h',
        '{"property_id":"777"}'::jsonb,'processed',NULL,'2026-03-01T10:00:00Z',TRUE,
        '{"booking_status":"confirmed","provider_updated_at":"2026-03-02T10:00:00Z","nights":3,"room_nights":3}'::jsonb, NULL);
  SELECT * INTO v FROM reservations WHERE provider_reservation_id='R2';
  ASSERT v.nights=3 AND v.room_nights=3 AND v.arrival_date IS NULL, 'U3';
  RAISE NOTICE 'U3 PASS';
END $$;

-- U4: CHECK kısıtları ve atomiklik (geçersiz room_count -> tüm işlem geri alınır)
DO $$
DECLARE n_before INT; n_after INT;
BEGIN
  SELECT count(*) INTO n_before FROM integration_deliveries;
  BEGIN
    PERFORM ingest_reservation_event('aaaaaaaa-0000-0000-0000-000000000001','ev5','R3','h',
        '{"property_id":"777"}'::jsonb,'processed',NULL,NULL,FALSE,
        '{"booking_status":"confirmed","provider_updated_at":"2026-03-01T10:00:00Z","room_count":0}'::jsonb, NULL);
    RAISE EXCEPTION 'U4 kısıt çalışmadı';
  EXCEPTION WHEN check_violation THEN NULL;
  END;
  SELECT count(*) INTO n_after FROM integration_deliveries;
  ASSERT n_before = n_after AND NOT EXISTS (SELECT 1 FROM reservations WHERE provider_reservation_id='R3'), 'U4 kısmi yazım';
  RAISE NOTICE 'U4 PASS';
END $$;

-- U5: imza tek overload, yetkiler korunur
DO $$
BEGIN
  ASSERT (SELECT count(*) FROM pg_proc WHERE proname='ingest_reservation_event') = 1, 'U5 overload';
  ASSERT has_function_privilege('service_role','public.ingest_reservation_event(uuid,text,text,text,jsonb,text,text,timestamptz,boolean,jsonb,jsonb)','EXECUTE'), 'U5 service_role';
  ASSERT NOT has_function_privilege('anon','public.ingest_reservation_event(uuid,text,text,text,jsonb,text,text,timestamptz,boolean,jsonb,jsonb)','EXECUTE'), 'U5 anon';
  ASSERT NOT has_function_privilege('authenticated','public.ingest_reservation_event(uuid,text,text,text,jsonb,text,text,timestamptz,boolean,jsonb,jsonb)','EXECUTE'), 'U5 authenticated';
  ASSERT has_function_privilege('service_role','public.hotelrunner_store_activate(text,text,text,jsonb,text)','EXECUTE'), 'U5 store sr';
  ASSERT NOT has_function_privilege('anon','public.hotelrunner_store_activate(text,text,text,jsonb,text)','EXECUTE'), 'U5 store anon';
  ASSERT NOT has_function_privilege('authenticated','public.hotelrunner_store_activate(text,text,text,jsonb,text)','EXECUTE'), 'U5 store auth';
  RAISE NOTICE 'U5 PASS';
END $$;

-- U6: kod biçimi ve otel+ortam başına tek geçerli kod
DO $$
BEGIN
  INSERT INTO hotelrunner_store_activations (hotel_id, code, contact_email)
  VALUES ('22222222-2222-2222-2222-222222222222','GG-ABCD-EF23','gm@b.example');
  BEGIN
    INSERT INTO hotelrunner_store_activations (hotel_id, code) VALUES ('22222222-2222-2222-2222-222222222222','GG-ZZZZ-ZZZZ');
    RAISE EXCEPTION 'U6 ikinci kod kabul edildi';
  EXCEPTION WHEN unique_violation THEN NULL; END;
  BEGIN
    INSERT INTO hotelrunner_store_activations (hotel_id, code, environment) VALUES ('22222222-2222-2222-2222-222222222222','GG-ABC0-EF23','production');
    RAISE EXCEPTION 'U6 bozuk kod kabul edildi';
  EXCEPTION WHEN check_violation THEN NULL; END;
  RAISE NOTICE 'U6 PASS';
END $$;

-- U7: aktivasyon entegrasyonu açar ve kodu bağlar
DO $$
DECLARE r JSONB; i hotel_integrations%ROWTYPE; a hotelrunner_store_activations%ROWTYPE;
BEGIN
  r := hotelrunner_store_activate('GG-ABCD-EF23','888','gg-plan','{"reservations":"read"}'::jsonb,'HR_STORE_ABC');
  ASSERT r->>'status' = 'activated', 'U7 status ' || r::text;
  SELECT * INTO i FROM hotel_integrations WHERE id = (r->>'integration_id')::uuid;
  ASSERT i.hotel_id='22222222-2222-2222-2222-222222222222' AND i.provider='hotelrunner' AND i.environment='sandbox'
     AND i.status='active' AND i.external_property_id='888' AND i.product_code='GREENGOLD' AND i.secret_ref='HR_STORE_ABC', 'U7 entegrasyon';
  SELECT * INTO a FROM hotelrunner_store_activations WHERE code='GG-ABCD-EF23';
  ASSERT a.status='activated' AND a.hr_id='888' AND a.integration_id=i.id AND a.campaign_code='gg-plan' AND a.activated_at IS NOT NULL, 'U7 kod';
  RAISE NOTICE 'U7 PASS';
END $$;

-- U8: aynı tesisin yeniden gönderimi idempotent; yeni ref -> rotasyon zamanı
DO $$
DECLARE r JSONB; n INT; i hotel_integrations%ROWTYPE;
BEGIN
  r := hotelrunner_store_activate('GG-ABCD-EF23','888',NULL,NULL,'HR_STORE_NEW');
  ASSERT r->>'status'='activated', 'U8';
  SELECT count(*) INTO n FROM hotel_integrations WHERE external_property_id='888';
  SELECT * INTO i FROM hotel_integrations WHERE external_property_id='888';
  ASSERT n=1 AND i.secret_ref='HR_STORE_NEW' AND i.secret_last_rotated_at IS NOT NULL, 'U8 tekil/rotasyon';
  ASSERT (SELECT campaign_code FROM hotelrunner_store_activations WHERE code='GG-ABCD-EF23')='gg-plan', 'U8 campaign korunmadı';
  RAISE NOTICE 'U8 PASS';
END $$;

-- U9: kod başka tesise taşınamaz; başka otelin aktif tesisi alınamaz
DO $$
BEGIN
  ASSERT (hotelrunner_store_activate('GG-ABCD-EF23','999',NULL,NULL,'HR_STORE_X'))->>'status' = 'hr_id_mismatch', 'U9a';
  INSERT INTO hotels (id, name, public_widget_key, hotel_code) VALUES ('33333333-3333-3333-3333-333333333333','Otel C','key-c','HTL-C');
  INSERT INTO hotelrunner_store_activations (hotel_id, code) VALUES ('33333333-3333-3333-3333-333333333333','GG-CCCC-CCCC');
  ASSERT (hotelrunner_store_activate('GG-CCCC-CCCC','777',NULL,NULL,'HR_STORE_C'))->>'status' = 'hr_id_in_use', 'U9b (777 Otel A''da aktif)';
  ASSERT (SELECT status FROM hotelrunner_store_activations WHERE code='GG-CCCC-CCCC') = 'issued', 'U9c kod değişmemeli';
  RAISE NOTICE 'U9 PASS';
END $$;

-- U10: iptal edilmiş / süresi dolmuş / bilinmeyen kod
DO $$
BEGIN
  UPDATE hotelrunner_store_activations SET status='revoked' WHERE code='GG-CCCC-CCCC';
  ASSERT (hotelrunner_store_activate('GG-CCCC-CCCC','555',NULL,NULL,'HR_STORE_C'))->>'status' = 'not_eligible', 'U10a';
  INSERT INTO hotelrunner_store_activations (hotel_id, code, expires_at) VALUES ('33333333-3333-3333-3333-333333333333','GG-DDDD-DDDD', now() - interval '1 day');
  ASSERT (hotelrunner_store_activate('GG-DDDD-DDDD','555',NULL,NULL,'HR_STORE_D'))->>'status' = 'not_eligible', 'U10b';
  ASSERT (hotelrunner_store_activate('GG-EEEE-EEEE','555',NULL,NULL,'HR_STORE_E'))->>'status' = 'not_found', 'U10c';
  ASSERT NOT EXISTS (SELECT 1 FROM hotel_integrations WHERE external_property_id='555'), 'U10 entegrasyon açılmamalı';
  RAISE NOTICE 'U10 PASS';
END $$;

-- U11: askıdaki entegrasyon aktivasyonla açılmaz
DO $$
BEGIN
  UPDATE hotel_integrations SET status='suspended' WHERE external_property_id='888';
  PERFORM hotelrunner_store_activate('GG-ABCD-EF23','888',NULL,NULL,'HR_STORE_NEW');
  ASSERT (SELECT status FROM hotel_integrations WHERE external_property_id='888')='suspended', 'U11';
  RAISE NOTICE 'U11 PASS';
END $$;

-- U12: geçersiz secret_ref reddedilir
DO $$
BEGIN
  BEGIN
    PERFORM hotelrunner_store_activate('GG-ABCD-EF23','888',NULL,NULL,'kucuk-harf');
    RAISE EXCEPTION 'U12 kabul edildi';
  EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
  RAISE NOTICE 'U12 PASS';
END $$;

-- U13: RLS açık, yalnız SELECT policy; tenant kendi kodunu görür
DO $$
BEGIN
  ASSERT (SELECT relrowsecurity FROM pg_class WHERE relname='hotelrunner_store_activations'), 'U13 RLS';
  ASSERT (SELECT count(*) FROM pg_policies WHERE tablename='hotelrunner_store_activations') = 1, 'U13 policy sayısı';
  ASSERT (SELECT cmd FROM pg_policies WHERE tablename='hotelrunner_store_activations') = 'SELECT', 'U13 yalnız SELECT';
  RAISE NOTICE 'U13 PASS';
END $$;
