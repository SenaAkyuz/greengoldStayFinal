import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Request } from 'express';
import { SupabaseService } from '../supabase/supabase.service';
import { IS_PUBLIC_KEY, PLATFORM_ADMIN_KEY } from './route-metadata';

export interface AuthContext {
  authUserId: string;
  hotelId: string;
  role: string;
}

export interface AuthenticatedRequest extends Request {
  auth: AuthContext;
}

/**
 * Platform rotasındaki istek sahibi. `verified` yalnız PlatformAdminGuard
 * `platform_admins` tablosunu kontrol ettikten sonra true olur; handler'lar
 * aktörü `@PlatformActor()` ile alır ve bu bayrak yoksa 403 döner.
 */
export interface PlatformActorContext {
  authUserId: string;
  verified: boolean;
}

export interface PlatformRequest extends Request {
  platformActor?: PlatformActorContext;
}

/**
 * Supabase Auth guard.
 *   1. Bearer token'ı al, supabase.auth.getUser(token) ile doğrula -> auth.uid().
 *   2. public.users'tan auth_user_id = uid ile satırı çek -> hotel_id & role'ü request'e koy.
 *   3. Geçersizse -> 401.
 *
 * request.auth.hotel_id tenant izolasyonunun ASIL kaynağıdır (sorgular bununla filtrelenir).
 *
 * İstisna: @PlatformAdminOnly() rotaları — bkz. PLATFORM_ADMIN_KEY.
 */
@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    private readonly supabase: SupabaseService,
    private readonly reflector: Reflector,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    // @Public() ile işaretli uçlar (widget, health) auth'tan muaf.
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) return true;

    const req = context.switchToHttp().getRequest<AuthenticatedRequest>();

    const authHeader = req.headers['authorization'];
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      throw new UnauthorizedException('Bearer token gerekli.');
    }
    const token = authHeader.slice('Bearer '.length).trim();
    if (!token) {
      throw new UnauthorizedException('Bearer token gerekli.');
    }

    const { data, error } = await this.supabase.getUserFromToken(token);
    if (error || !data?.user) {
      throw new UnauthorizedException('Geçersiz veya süresi dolmuş token.');
    }

    const authUserId = data.user.id;

    // Platform yöneticisi rotası: kimlik doğrulandı; otel profili ARANMAZ ve
    // req.auth (tenant bağlamı) KONMAZ — bu rotalar tek bir otele bağlı değil.
    // Yetki (platform_admins) kararı PlatformAdminGuard'da.
    const isPlatformRoute = this.reflector.getAllAndOverride<boolean>(
      PLATFORM_ADMIN_KEY,
      [context.getHandler(), context.getClass()],
    );
    if (isPlatformRoute) {
      (req as PlatformRequest).platformActor = { authUserId, verified: false };
      return true;
    }

    const { data: profile, error: profileError } = await this.supabase.db
      .from('users')
      .select('hotel_id, role')
      .eq('auth_user_id', authUserId)
      .single();

    if (profileError || !profile) {
      throw new UnauthorizedException('Kullanıcı profili bulunamadı.');
    }

    req.auth = {
      authUserId,
      hotelId: profile.hotel_id as string,
      role: profile.role as string,
    };

    return true;
  }
}
