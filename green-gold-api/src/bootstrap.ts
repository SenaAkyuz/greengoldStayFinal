import { INestApplication, ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule } from './app.module';
import { ResponseInterceptor } from './common/response.interceptor';
import { AllExceptionsFilter } from './common/http-exception.filter';
import { SupabaseService } from './supabase/supabase.service';
import { createWidgetCors } from './common/widget-cors';
import {
  HOTELRUNNER_MAX_BODY_BYTES,
  isHotelRunnerPushForm,
} from './integrations/hotelrunner/push-request';

/**
 * Lokal (main.ts, app.listen) ve serverless girişi (api/index.ts) AYNI
 * yapılandırmayı paylaşsın diye tek yer. Global guard'lar zaten AppModule'de
 * (APP_GUARD). Burada: /widget CORS, ValidationPipe, response interceptor,
 * exception filter. app.listen ÇAĞRILMAZ — onu çağıran karar verir.
 */
export function configureApp(app: INestApplication): void {
  // CORS KİLİDİ (Adım 8): global açık CORS YOK. Yalnızca /widget/* için
  // per-hotel origin allow-list. /dashboard/* server-side çağrılır -> CORS gereksiz.
  app.use('/widget', createWidgetCors(app.get(SupabaseService)));

  // HotelRunner push'u: standart parser multipart gövdeyi hiç okumaz ve form
  // gövdesini 100 KB'ta keser. Yalnız push adreslerinde gövde ham okunur
  // (req.rawBody); diğer uçların parser'ı ve sınırı değişmez.
  (app as NestExpressApplication).useBodyParser('raw', {
    type: isHotelRunnerPushForm,
    limit: HOTELRUNNER_MAX_BODY_BYTES,
  });

  // Runtime DTO doğrulaması: bilinmeyen alanları reddet, tipleri dönüştür.
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );

  // Ortak zarf: başarı -> { success, data, error }, hata -> { success:false, ... }
  app.useGlobalInterceptors(new ResponseInterceptor());
  app.useGlobalFilters(new AllExceptionsFilter());
}

/**
 * Yapılandırılmış ama HENÜZ dinlemeyen bir Nest uygulaması oluşturur.
 *
 * `rawBody: true` — Faz 2 webhook ingestion (src/integrations/webhook-ingestion.controller.ts)
 * imza doğrulaması için HAM body bytes'a ihtiyaç duyar (parse edilmiş JSON
 * üzerinden HMAC yeniden hesaplamak güvenilmezdir — encoding/key-order farkları
 * imzayı bozar). Bu seçenek platform-express ile standart body-parser'ı
 * DEĞİŞTİRMEZ; yalnızca `req.rawBody` (Buffer) alanını EK OLARAK doldurur —
 * mevcut `/dashboard`, `/widget` uçları etkilenmez. Serverless girişiyle
 * (api/index.js: app.init(), app.listen DEĞİL) de uyumludur çünkü bu seçenek
 * yalnızca body-parser kurulumunu etkiler, dinleme modeliyle ilgisizdir.
 */
export async function createApp(): Promise<INestApplication> {
  const app = await NestFactory.create(AppModule, { rawBody: true });
  configureApp(app);
  return app;
}
