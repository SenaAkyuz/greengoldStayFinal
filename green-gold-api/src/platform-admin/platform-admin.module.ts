import { Module } from '@nestjs/common';
import { PlatformAdminController } from './platform-admin.controller';
import { PlatformAdminGuard } from './platform-admin.guard';
import { PlatformAdminRateGuard } from './platform-admin-rate.guard';
import { PlatformAuditService } from './platform-audit.service';
import { PlatformHotelsService } from './platform-hotels.service';

// Platform yöneticisi (Green Gold ekibi) bölümü — bkz. migration 0024.
@Module({
  controllers: [PlatformAdminController],
  providers: [
    PlatformAuditService,
    PlatformHotelsService,
    PlatformAdminGuard,
    PlatformAdminRateGuard,
  ],
})
export class PlatformAdminModule {}
