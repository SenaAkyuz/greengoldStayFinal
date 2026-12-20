import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import type { RawBodyRequest } from '@nestjs/common';
import { ThrottlerGuard } from '@nestjs/throttler';
import type { Request } from 'express';
import { PlainResponse } from '../../common/response.interceptor';
import { Public } from '../../common/route-metadata';
import { HOTELRUNNER_PROVIDER } from '../adapters/hotelrunner.adapter';
import { WebhookIngestionService } from '../webhook-ingestion.service';
import type { WebhookQuery } from '../adapters/provider-adapter.interface';
import {
  HotelRunnerStoreService,
  presentedStoreKey,
} from './hotelrunner-store.service';

function flat(input: unknown): Record<string, unknown> {
  return input && typeof input === 'object' && !Array.isArray(input)
    ? (input as Record<string, unknown>)
    : {};
}

function flatQuery(query: Request['query']): WebhookQuery {
  const out: WebhookQuery = {};
  for (const [key, value] of Object.entries(query ?? {})) {
    if (typeof value === 'string') out[key] = value;
  }
  return out;
}

/**
 * HotelRunner'ın çağırdığı uçlar (hepsi @Public; kendi doğrulamaları var).
 *
 * Store aktivasyonu (bkz. HotelRunnerStoreService):
 *   GET  /integrations/hotelrunner/store/eligibility?uid=&campaign_code=
 *   POST /integrations/hotelrunner/store/credentials   { hr_id, token, uid, campaign_code, permissions? }
 *   — anahtar başlıkta; HotelRunner başlık ekleyemiyorsa aynı uçlar
 *   /integrations/hotelrunner/store/<HOTELRUNNER_STORE_KEY>/… adresinde.
 *
 * Uygulama düzeyinde tek push adresi:
 *   POST /integrations/hotelrunner/push?token=&hr_id=
 *
 * Başarılı cevaplar ortak zarfa SARILMAZ (PlainResponse): HotelRunner alanları
 * (`eligible`, `status`) en üst düzeyde bekler.
 */
@Public()
@UseGuards(ThrottlerGuard)
@Controller('integrations/hotelrunner')
export class HotelRunnerStoreController {
  constructor(
    private readonly store: HotelRunnerStoreService,
    private readonly ingestion: WebhookIngestionService,
  ) {}

  @Get('store/eligibility')
  async eligibility(@Query() query: unknown, @Req() req: Request) {
    this.store.authorize(presentedStoreKey(req.headers));
    return new PlainResponse(await this.store.eligibility(flat(query)));
  }

  @Get('store/:key/eligibility')
  async eligibilityWithPathKey(
    @Param('key') key: string,
    @Query() query: unknown,
    @Req() req: Request,
  ) {
    this.store.authorize(presentedStoreKey(req.headers, key));
    return new PlainResponse(await this.store.eligibility(flat(query)));
  }

  @Post('store/credentials')
  @HttpCode(200)
  async credentials(
    @Body() body: unknown,
    @Query() query: unknown,
    @Req() req: Request,
  ) {
    this.store.authorize(presentedStoreKey(req.headers));
    return new PlainResponse(
      await this.store.receiveCredentials({ ...flat(query), ...flat(body) }),
    );
  }

  @Post('store/:key/credentials')
  @HttpCode(200)
  async credentialsWithPathKey(
    @Param('key') key: string,
    @Body() body: unknown,
    @Query() query: unknown,
    @Req() req: Request,
  ) {
    this.store.authorize(presentedStoreKey(req.headers, key));
    return new PlainResponse(
      await this.store.receiveCredentials({ ...flat(query), ...flat(body) }),
    );
  }

  @Post('push')
  @HttpCode(200)
  async push(@Req() req: RawBodyRequest<Request>) {
    const result = await this.ingestion.ingestHotelRunnerPush(
      req.rawBody,
      req.headers,
      flatQuery(req.query),
    );
    return this.ingestion.acknowledge(HOTELRUNNER_PROVIDER, result);
  }
}
