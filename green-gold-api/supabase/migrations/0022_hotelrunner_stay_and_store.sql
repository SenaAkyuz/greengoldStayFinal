-- 0022 — HotelRunner: rezervasyon konaklama bilgisi + Store aktivasyonu.
--
-- Yalnız EKLEYİCİ: mevcut satırlar, sütunlar ve kısıtlar değişmez. Tekrar
-- çalıştırılabilir (IF NOT EXISTS / CREATE OR REPLACE / DROP POLICY IF EXISTS).
--
-- 1) reservations: room_count, room_nights (arrival_date, departure_date,
--    nights 0010'dan beri vardı ama doldurulmuyordu). Kişisel veri YOK.
--    Rezervasyon başına kg CO₂e = room_nights × otelin oda-gece katsayısı.
-- 2) ingest_reservation_event: aynı imza; rezervasyon yamasındaki konaklama
--    alanlarını yazar. Eski API kodu bu alanları göndermez -> COALESCE ile
--    mevcut değerler korunur; yeni kod eski fonksiyona gönderirse alanlar
--    yok sayılır. Yani migration ile deploy sırası serbesttir.
-- 3) hotelrunner_store_activations: HotelRunner Store / "3rd Party Account
--    Verification" akışı için Green Gold'un otele verdiği tek kullanımlık
--    okunur kod. HotelRunner kodu bize sorar (getEligibility), uygunsa tesisin
--    hr_id + token'ını gönderir; token Vault'a yazılır (integration_secret_set,
--    0017) ve hotelrunner_store_activate() entegrasyonu tek transaction'da
--    açar/günceller. TOKEN bu tabloda ASLA tutulmaz.

-- ---------------------------------------------------------------------------
-- 1) reservations
-- ---------------------------------------------------------------------------
ALTER TABLE reservations
    ADD COLUMN IF NOT EXISTS room_count  INTEGER,
    ADD COLUMN IF NOT EXISTS room_nights INTEGER;

ALTER TABLE reservations DROP CONSTRAINT IF EXISTS reservations_room_count_check;
ALTER TABLE reservations
    ADD CONSTRAINT reservations_room_count_check
    CHECK (room_count IS NULL OR room_count BETWEEN 1 AND 500);

ALTER TABLE reservations DROP CONSTRAINT IF EXISTS reservations_room_nights_check;
ALTER TABLE reservations
    ADD CONSTRAINT reservations_room_nights_check
    CHECK (room_nights IS NULL OR room_nights BETWEEN 1 AND 182500);

-- ---------------------------------------------------------------------------
-- 2) ingest_reservation_event (0013 gövdesi + konaklama alanları)
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.ingest_reservation_event(
    p_integration_id               UUID,
    p_provider_event_id            TEXT,
    p_provider_reservation_id      TEXT,
    p_payload_hash                 TEXT,
    p_normalized_snapshot          JSONB,
    p_delivery_status              TEXT,
    p_error_code                   TEXT,
    p_expected_provider_updated_at TIMESTAMPTZ,
    p_expected_reservation_exists  BOOLEAN,
    p_reservation_patch            JSONB,
    p_contribution_patch           JSONB
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    -- DB'den TÜRETİLEN tenant bağı — çağırandan ALINMAZ.
    v_hotel_id            UUID;
    v_provider            TEXT;
    v_integration_status  TEXT;
    v_external_property   TEXT;
    v_snapshot_property   TEXT;

    v_delivery_id       UUID;
    v_reservation_id    UUID;
    v_current_updated   TIMESTAMPTZ;
    v_reservation_found BOOLEAN;
    v_contribution_id   UUID;
    v_now               TIMESTAMPTZ := now();
BEGIN
    -- 0) Parametre savunması. Tablolardaki CHECK kısıtları zaten son sözü
    --    söyler; bu, SECURITY DEFINER yüzeyinde erken ve net hata için.
    IF p_integration_id IS NULL THEN
        RAISE EXCEPTION 'integration_id zorunlu' USING ERRCODE = '22023';
    END IF;
    IF p_provider_event_id IS NULL OR length(btrim(p_provider_event_id)) = 0 THEN
        RAISE EXCEPTION 'provider_event_id zorunlu' USING ERRCODE = '22023';
    END IF;
    IF p_provider_reservation_id IS NULL
       OR length(btrim(p_provider_reservation_id)) = 0 THEN
        RAISE EXCEPTION 'provider_reservation_id zorunlu' USING ERRCODE = '22023';
    END IF;
    IF p_delivery_status NOT IN (
        'processed', 'rejected_out_of_order', 'rejected_invalid_payload',
        'manual_review', 'error'
    ) THEN
        RAISE EXCEPTION 'gecersiz delivery_status: %', p_delivery_status
            USING ERRCODE = '22023';
    END IF;

    -- ========================================================================
    -- 1) TENANT BAĞI: integration satırını KİLİTLEYEREK oku ve hotel_id/provider'ı
    --    BURADAN türet. FOR SHARE: satır bizim işimiz sürerken silinemez/
    --    status'ü değiştirilemez, ama aynı entegrasyonun farklı rezervasyonları
    --    paralel işlenebilir (rezervasyon bazlı serileştirme advisory lock'ta).
    --    Bu blok BAŞARISIZ olursa fonksiyon fırlatır; advisory lock ve delivery
    --    insert dahil HİÇBİR kalıcı yazım yapılmamış olur.
    -- ========================================================================
    SELECT hotel_id, provider, status, external_property_id
      INTO v_hotel_id, v_provider, v_integration_status, v_external_property
      FROM hotel_integrations
     WHERE id = p_integration_id
     FOR SHARE;

    IF NOT FOUND THEN
        -- Bilinmeyen integration -> fail closed. Audit satırı bile yazılmaz:
        -- geçerli bir tenant (hotel_id) bilinmediği için yazılacak güvenli bir
        -- yer yoktur; enumeration'a da bilgi sızdırmayız.
        RAISE EXCEPTION 'integration bulunamadi: %', p_integration_id
            USING ERRCODE = '22023';
    END IF;

    IF v_integration_status <> 'active' THEN
        RAISE EXCEPTION 'integration aktif degil (status=%)', v_integration_status
            USING ERRCODE = '22023';
    END IF;

    -- 2) İKİNCİ SAVUNMA — property bağı. Asıl kontrol service sınırındadır
    --    (webhook-ingestion.service.ts, 403 property_id_mismatch); bu, o katman
    --    atlansa bile çapraz property yazımını DB'de durdurur.
    v_snapshot_property := p_normalized_snapshot->>'property_id';
    IF v_snapshot_property IS NULL THEN
        RAISE EXCEPTION 'normalized_snapshot.property_id zorunlu'
            USING ERRCODE = '22023';
    END IF;
    IF v_snapshot_property <> v_external_property THEN
        RAISE EXCEPTION
            'property_id bu integration ile eslesmiyor'
            USING ERRCODE = '22023';
    END IF;

    -- 3) Aynı rezervasyon için tüm işlemleri serileştir (satır henüz yokken de).
    --    Tenant bağı DOĞRULANDIKTAN SONRA alınır.
    PERFORM pg_advisory_xact_lock(
        hashtextextended(p_integration_id::text || ':' || p_provider_reservation_id, 0)
    );

    -- 4) Idempotency kapısı. Çakışırsa hiçbir domain yazımı YAPILMADAN çıkılır.
    --    hotel_id ve provider DB'den türetilmiş değerlerdir.
    INSERT INTO integration_deliveries (
        hotel_id, integration_id, provider, provider_event_id,
        payload_hash, signature_verified, processing_status, normalized_snapshot
    )
    VALUES (
        v_hotel_id, p_integration_id, v_provider, p_provider_event_id,
        p_payload_hash, TRUE, 'received', p_normalized_snapshot
    )
    ON CONFLICT (integration_id, provider_event_id)
        WHERE provider_event_id IS NOT NULL
        DO NOTHING
    RETURNING id INTO v_delivery_id;

    IF v_delivery_id IS NULL THEN
        RETURN jsonb_build_object('status', 'already_processed');
    END IF;

    -- 5) Mevcut rezervasyonu KİLİTLEYEREK oku (aynı tx'te güncelleyeceğiz).
    SELECT id, provider_updated_at
      INTO v_reservation_id, v_current_updated
      FROM reservations
     WHERE integration_id = p_integration_id
       AND provider_reservation_id = p_provider_reservation_id
     FOR UPDATE;

    v_reservation_found := FOUND;

    -- 6) Optimistic concurrency: uygulamanın kararını verdiği ön koşul hâlâ
    --    geçerli mi? Değilse karar bayat -> 40001, tüm tx geri alınır.
    IF v_reservation_found <> COALESCE(p_expected_reservation_exists, FALSE) THEN
        RAISE EXCEPTION
            'stale decision: reservation varlik durumu degisti (beklenen=%, guncel=%)',
            COALESCE(p_expected_reservation_exists, FALSE), v_reservation_found
            USING ERRCODE = '40001';
    END IF;

    IF v_reservation_found
       AND v_current_updated IS DISTINCT FROM p_expected_provider_updated_at THEN
        RAISE EXCEPTION
            'stale decision: provider_updated_at degisti'
            USING ERRCODE = '40001';
    END IF;

    -- 7) Reservation patch (NULL ise uygulanmaz — ör. reject veya geçişin
    --    kendisinin şüpheli olduğu manual_review).
    IF p_reservation_patch IS NOT NULL THEN
        IF v_reservation_found THEN
            UPDATE reservations
               SET booking_status      = p_reservation_patch->>'booking_status',
                   provider_updated_at = (p_reservation_patch->>'provider_updated_at')::TIMESTAMPTZ,
                   -- 0022: konaklama bilgisi. Yamada olmayan alan mevcut
                   -- değeri korur (sağlayıcı bir bildirimde göndermezse silinmez).
                   arrival_date        = COALESCE((p_reservation_patch->>'arrival_date')::DATE, arrival_date),
                   departure_date      = COALESCE((p_reservation_patch->>'departure_date')::DATE, departure_date),
                   nights              = COALESCE((p_reservation_patch->>'nights')::INTEGER, nights),
                   room_count          = COALESCE((p_reservation_patch->>'room_count')::INTEGER, room_count),
                   room_nights         = COALESCE((p_reservation_patch->>'room_nights')::INTEGER, room_nights),
                   updated_at          = v_now
             WHERE id = v_reservation_id;
        ELSE
            BEGIN
                INSERT INTO reservations (
                    hotel_id, integration_id, provider_reservation_id,
                    booking_status, provider_created_at, provider_updated_at,
                    arrival_date, departure_date, nights, room_count, room_nights
                )
                VALUES (
                    v_hotel_id, p_integration_id, p_provider_reservation_id,
                    p_reservation_patch->>'booking_status',
                    (p_reservation_patch->>'provider_created_at')::TIMESTAMPTZ,
                    (p_reservation_patch->>'provider_updated_at')::TIMESTAMPTZ,
                    (p_reservation_patch->>'arrival_date')::DATE,
                    (p_reservation_patch->>'departure_date')::DATE,
                    (p_reservation_patch->>'nights')::INTEGER,
                    (p_reservation_patch->>'room_count')::INTEGER,
                    (p_reservation_patch->>'room_nights')::INTEGER
                )
                RETURNING id INTO v_reservation_id;
            EXCEPTION WHEN unique_violation THEN
                -- Advisory lock'a rağmen (ör. lock alınmadan yazan bir yol)
                -- yarış olduysa: retry edilebilir hata olarak yüzeye çıkar.
                RAISE EXCEPTION 'concurrent reservation insert'
                    USING ERRCODE = '40001';
            END;
        END IF;
    END IF;

    -- 8) Contribution patch (yalnızca 'apply' kararında dolu gelir).
    IF p_contribution_patch IS NOT NULL THEN
        IF v_reservation_id IS NULL THEN
            RAISE EXCEPTION 'contribution icin reservation yok'
                USING ERRCODE = '22023';
        END IF;

        -- Aktif (voided olmayan) katkıyı kilitleyerek bul.
        SELECT id INTO v_contribution_id
          FROM contributions
         WHERE reservation_id = v_reservation_id
           AND status <> 'voided'
         FOR UPDATE;

        IF FOUND THEN
            UPDATE contributions
               SET selected                     = (p_contribution_patch->>'selected')::BOOLEAN,
                   amount_minor                 = (p_contribution_patch->>'amount_minor')::INTEGER,
                   currency                     = p_contribution_patch->>'currency',
                   status                       = p_contribution_patch->>'status',
                   provider_line_item_reference = p_contribution_patch->>'line_item_reference',
                   collected_at                 = COALESCE(
                       (p_contribution_patch->>'collected_at')::TIMESTAMPTZ, collected_at),
                   refunded_at                  = COALESCE(
                       (p_contribution_patch->>'refunded_at')::TIMESTAMPTZ, refunded_at),
                   updated_at                   = v_now
             WHERE id = v_contribution_id;
        ELSE
            INSERT INTO contributions (
                hotel_id, reservation_id, selected, amount_minor, currency,
                status, provider_line_item_reference, collected_at, refunded_at
            )
            VALUES (
                v_hotel_id,
                v_reservation_id,
                (p_contribution_patch->>'selected')::BOOLEAN,
                (p_contribution_patch->>'amount_minor')::INTEGER,
                p_contribution_patch->>'currency',
                p_contribution_patch->>'status',
                p_contribution_patch->>'line_item_reference',
                (p_contribution_patch->>'collected_at')::TIMESTAMPTZ,
                (p_contribution_patch->>'refunded_at')::TIMESTAMPTZ
            );
        END IF;
    END IF;

    -- 9) Delivery final status — aynı transaction sınırında.
    UPDATE integration_deliveries
       SET processing_status = p_delivery_status,
           error_code        = p_error_code,
           processed_at      = v_now
     WHERE id = v_delivery_id;

    RETURN jsonb_build_object(
        'status', p_delivery_status,
        'delivery_id', v_delivery_id,
        'reservation_id', v_reservation_id,
        -- Çağıranın DB'den türetilen bağı doğrulayabilmesi için (audit/log).
        'hotel_id', v_hotel_id
    );
END;
$$;

-- Yetki: yalnızca service_role. anon/authenticated ASLA çağıramaz — bu
-- fonksiyon RLS'i bypass eden finansal yazım yapar.
REVOKE ALL ON FUNCTION public.ingest_reservation_event(
    UUID, TEXT, TEXT, TEXT, JSONB, TEXT, TEXT, TIMESTAMPTZ, BOOLEAN, JSONB, JSONB
) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.ingest_reservation_event(
    UUID, TEXT, TEXT, TEXT, JSONB, TEXT, TEXT, TIMESTAMPTZ, BOOLEAN, JSONB, JSONB
) FROM anon, authenticated;
GRANT EXECUTE ON FUNCTION public.ingest_reservation_event(
    UUID, TEXT, TEXT, TEXT, JSONB, TEXT, TEXT, TIMESTAMPTZ, BOOLEAN, JSONB, JSONB
) TO service_role;


-- ---------------------------------------------------------------------------
-- 3) HotelRunner Store aktivasyon kodları
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS hotelrunner_store_activations (
    id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    hotel_id         UUID NOT NULL REFERENCES hotels(id) ON DELETE CASCADE,
    -- Otelin HotelRunner'a gireceği okunur kod: GG-XXXX-XXXX (karışan
    -- karakterler 0/O/1/I yok). Tahmin edilmeye karşı asıl koruma, uçların
    -- paylaşılan anahtarla korunmasıdır (HOTELRUNNER_STORE_KEY).
    code             TEXT NOT NULL UNIQUE
                     CHECK (code ~ '^GG-[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}$'),
    environment      TEXT NOT NULL DEFAULT 'sandbox'
                     CHECK (environment IN ('sandbox', 'production')),
    product_code     TEXT NOT NULL DEFAULT 'GREENGOLD'
                     CHECK (length(btrim(product_code)) BETWEEN 1 AND 200),
    contact_email    TEXT CHECK (contact_email IS NULL OR length(contact_email) <= 320),
    status           TEXT NOT NULL DEFAULT 'issued'
                     CHECK (status IN ('issued', 'activated', 'revoked')),
    expires_at       TIMESTAMPTZ,
    -- HotelRunner'ın gönderdikleri (token HARİÇ).
    campaign_code    TEXT CHECK (campaign_code IS NULL OR length(campaign_code) <= 200),
    hr_id            TEXT CHECK (hr_id IS NULL OR length(hr_id) <= 200),
    permissions      JSONB,
    integration_id   UUID REFERENCES hotel_integrations(id) ON DELETE SET NULL,
    last_checked_at  TIMESTAMPTZ,
    activated_at     TIMESTAMPTZ,
    created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Otel + ortam başına en fazla bir geçerli (iptal edilmemiş) kod.
CREATE UNIQUE INDEX IF NOT EXISTS uniq_hotelrunner_store_activation_live
    ON hotelrunner_store_activations (hotel_id, environment)
    WHERE status <> 'revoked';

CREATE INDEX IF NOT EXISTS idx_hotelrunner_store_activations_hotel
    ON hotelrunner_store_activations (hotel_id);

ALTER TABLE hotelrunner_store_activations ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS hotelrunner_store_activations_tenant_select
    ON hotelrunner_store_activations;
CREATE POLICY hotelrunner_store_activations_tenant_select
    ON hotelrunner_store_activations
    FOR SELECT USING (hotel_id = public.current_hotel_id());
-- Yazma policy'si yok: yalnız service_role (API) yazar.

-- Aktivasyon: kod + entegrasyon tek transaction'da. Token parametre olarak
-- ALINMAZ — çağıran önce integration_secret_set(p_secret_ref, token) ile
-- Vault'a yazar; burada yalnız referans bağlanır.
CREATE OR REPLACE FUNCTION public.hotelrunner_store_activate(
    p_code          TEXT,
    p_hr_id         TEXT,
    p_campaign_code TEXT,
    p_permissions   JSONB,
    p_secret_ref    TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_act            hotelrunner_store_activations%ROWTYPE;
    v_integration_id UUID;
    v_now            TIMESTAMPTZ := now();
BEGIN
    IF p_code IS NULL OR p_hr_id IS NULL OR length(btrim(p_hr_id)) = 0
       OR length(p_hr_id) > 200 THEN
        RAISE EXCEPTION 'code ve hr_id zorunlu' USING ERRCODE = '22023';
    END IF;
    IF p_secret_ref IS NULL OR p_secret_ref !~ '^[A-Z][A-Z0-9_]{2,63}$' THEN
        RAISE EXCEPTION 'gecersiz secret_ref' USING ERRCODE = '22023';
    END IF;

    SELECT * INTO v_act
      FROM hotelrunner_store_activations
     WHERE code = p_code
     FOR UPDATE;

    IF NOT FOUND THEN
        RETURN jsonb_build_object('status', 'not_found');
    END IF;
    IF v_act.status = 'revoked'
       OR (v_act.expires_at IS NOT NULL AND v_act.expires_at <= v_now) THEN
        RETURN jsonb_build_object('status', 'not_eligible');
    END IF;
    -- Kod bir kez bir tesise bağlanınca başka tesise taşınamaz.
    IF v_act.hr_id IS NOT NULL AND v_act.hr_id <> p_hr_id THEN
        RETURN jsonb_build_object('status', 'hr_id_mismatch');
    END IF;

    -- Aynı tesis aynı ortamda BAŞKA bir otele aktif bağlıysa reddet:
    -- push bildirimi hr_id ile yönlendirildiği için belirsizlik olmamalı.
    IF EXISTS (
        SELECT 1 FROM hotel_integrations
         WHERE provider = 'hotelrunner'
           AND environment = v_act.environment
           AND external_property_id = p_hr_id
           AND status = 'active'
           AND hotel_id <> v_act.hotel_id
    ) THEN
        RETURN jsonb_build_object('status', 'hr_id_in_use');
    END IF;

    SELECT id INTO v_integration_id
      FROM hotel_integrations
     WHERE hotel_id = v_act.hotel_id
       AND provider = 'hotelrunner'
       AND environment = v_act.environment
       AND external_property_id = p_hr_id
     FOR UPDATE;

    IF FOUND THEN
        UPDATE hotel_integrations
           SET secret_ref             = p_secret_ref,
               secret_last_rotated_at = CASE WHEN secret_ref <> p_secret_ref
                                             THEN v_now ELSE secret_last_rotated_at END,
               status                 = CASE WHEN status = 'suspended'
                                             THEN status ELSE 'active' END,
               updated_at             = v_now
         WHERE id = v_integration_id;
    ELSE
        INSERT INTO hotel_integrations (
            hotel_id, provider, environment, status,
            external_property_id, product_code, secret_ref
        )
        VALUES (
            v_act.hotel_id, 'hotelrunner', v_act.environment, 'active',
            p_hr_id, v_act.product_code, p_secret_ref
        )
        RETURNING id INTO v_integration_id;
    END IF;

    UPDATE hotelrunner_store_activations
       SET status          = 'activated',
           hr_id           = p_hr_id,
           campaign_code   = COALESCE(p_campaign_code, campaign_code),
           permissions     = COALESCE(p_permissions, permissions),
           integration_id  = v_integration_id,
           activated_at    = COALESCE(activated_at, v_now),
           updated_at      = v_now
     WHERE id = v_act.id;

    RETURN jsonb_build_object(
        'status', 'activated',
        'integration_id', v_integration_id,
        'hotel_id', v_act.hotel_id
    );
END;
$$;

REVOKE ALL ON FUNCTION public.hotelrunner_store_activate(TEXT, TEXT, TEXT, JSONB, TEXT)
    FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.hotelrunner_store_activate(TEXT, TEXT, TEXT, JSONB, TEXT)
    TO service_role;
