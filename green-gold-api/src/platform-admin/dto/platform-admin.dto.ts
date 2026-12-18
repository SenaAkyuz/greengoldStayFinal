import { Transform, Type } from 'class-transformer';
import {
  IsEmail,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import { HOTEL_TYPES } from '../../common/hotel-type';
import { IsIanaTimeZone } from '../../common/is-iana-timezone.validator';
import { CODE_ENVIRONMENTS } from '../core/create-hotelrunner-code.core';

const trim = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;
const emptyToUndefined = ({ value }: { value: unknown }) => {
  if (typeof value !== 'string') return value;
  const v = value.trim();
  return v === '' ? undefined : v;
};

/**
 * POST /admin/hotels — yeni otel + yönetici daveti.
 * Rol ve şifre bilinçli olarak YOK: panelden yalnız `otel_yoneticisi` davet
 * edilir, şifreyi kişi davet e-postasındaki bağlantıyla kendisi belirler.
 * (Demo hesabı gibi istisnalar CLI'da kalır.)
 */
export class CreatePlatformHotelDto {
  @Transform(trim)
  @IsString()
  @MinLength(1, { message: 'Otel adı zorunlu.' })
  @MaxLength(120)
  name!: string;

  @Transform(trim)
  @IsEmail({}, { message: 'Geçerli bir yönetici e-postası girin.' })
  @MaxLength(254)
  admin_email!: string;

  @IsOptional()
  @Transform(emptyToUndefined)
  @IsString()
  @MaxLength(120)
  admin_name?: string;

  @IsOptional()
  @Transform(emptyToUndefined)
  @IsString()
  @MaxLength(120)
  city?: string;

  @IsOptional()
  @Transform(emptyToUndefined)
  @IsIanaTimeZone()
  timezone?: string;

  @IsOptional()
  @Transform(emptyToUndefined)
  @IsIn(HOTEL_TYPES as readonly string[])
  hotel_type?: string;
}

/** POST /admin/hotels/:id/hotelrunner-codes */
export class CreateHotelRunnerCodeDto {
  @IsIn(CODE_ENVIRONMENTS as readonly string[])
  environment!: 'sandbox' | 'production';

  @IsOptional()
  @Transform(emptyToUndefined)
  @IsEmail({}, { message: 'İletişim e-postası geçerli değil.' })
  @MaxLength(320)
  contact_email?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(365)
  expires_days?: number;
}

/** POST /admin/hotels/:id/hotelrunner-codes/revoke */
export class RevokeHotelRunnerCodeDto {
  @IsIn(CODE_ENVIRONMENTS as readonly string[])
  environment!: 'sandbox' | 'production';
}
