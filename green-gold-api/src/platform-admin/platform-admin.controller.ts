import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
} from '@nestjs/common';
import {
  CreateHotelRunnerCodeDto,
  CreatePlatformHotelDto,
  RevokeHotelRunnerCodeDto,
} from './dto/platform-admin.dto';
import {
  PlatformActor,
  PlatformAdminOnly,
  type VerifiedPlatformAdmin,
} from './platform-admin.decorators';
import { PlatformHotelsService } from './platform-hotels.service';

/**
 * /admin/* — yalnız platform yöneticileri (Green Gold ekibi). Panel bu uçları
 * yalnız sunucu tarafından, kullanıcının kendi Bearer token'ıyla çağırır.
 *
 * Koruma (@PlatformAdminOnly): global AuthGuard (token) → IP hız sınırı →
 * kullanıcı başına hız sınırı → platform_admins kontrolü; handler'da ayrıca
 * @PlatformActor() doğrulanmış aktör ister. Otel id'si yalnız URL'den, UUID
 * olarak; tenant bağlamı (req.auth) bu rotalarda YOKTUR.
 */
@PlatformAdminOnly()
@Controller('admin')
export class PlatformAdminController {
  constructor(private readonly hotels: PlatformHotelsService) {}

  // GET /admin/me — panel, bölümü göstermeden önce yetkiyi sorar. Yetkisizse 403.
  @Get('me')
  me(@PlatformActor() _actor: VerifiedPlatformAdmin) {
    return { is_platform_admin: true };
  }

  @Get('hotels')
  list(@PlatformActor() actor: VerifiedPlatformAdmin) {
    return this.hotels.listHotels(actor);
  }

  @Post('hotels')
  create(
    @PlatformActor() actor: VerifiedPlatformAdmin,
    @Body() dto: CreatePlatformHotelDto,
  ) {
    return this.hotels.createHotel(actor, dto);
  }

  @Post('hotels/:id/activate')
  @HttpCode(200)
  activate(
    @PlatformActor() actor: VerifiedPlatformAdmin,
    @Param('id', new ParseUUIDPipe()) id: string,
  ) {
    return this.hotels.activateHotel(actor, id);
  }

  @Post('hotels/:id/suspend')
  @HttpCode(200)
  suspend(
    @PlatformActor() actor: VerifiedPlatformAdmin,
    @Param('id', new ParseUUIDPipe()) id: string,
  ) {
    return this.hotels.suspendHotel(actor, id);
  }

  @Post('hotels/:id/hotelrunner-codes')
  @HttpCode(200)
  createCode(
    @PlatformActor() actor: VerifiedPlatformAdmin,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: CreateHotelRunnerCodeDto,
  ) {
    return this.hotels.createHotelRunnerCode(actor, id, dto);
  }

  @Post('hotels/:id/hotelrunner-codes/revoke')
  @HttpCode(200)
  revokeCode(
    @PlatformActor() actor: VerifiedPlatformAdmin,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: RevokeHotelRunnerCodeDto,
  ) {
    return this.hotels.revokeHotelRunnerCode(actor, id, dto);
  }
}
