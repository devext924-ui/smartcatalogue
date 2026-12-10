import { type MiddlewareConsumer, Module, type NestModule } from '@nestjs/common';
import { AppConfigModule } from './common/config/config.module';
import { DatabaseModule } from './common/database/database.module';
import { RequestIdMiddleware } from './common/http/request-id.middleware';
import { BusinessModule } from './modules/business/business.module';
import { HealthModule } from './modules/health/health.module';
import { IdentityModule } from './modules/identity/identity.module';

/**
 * Composition root of the modular monolith. Feature modules (identity, business,
 * catalogue, feed, ...) are registered here as they are built, each behind its
 * own `*.public.ts` boundary (see FOLDER_STRUCTURE.md §3.2).
 */
@Module({
  imports: [AppConfigModule, DatabaseModule, HealthModule, IdentityModule, BusinessModule],
})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer): void {
    consumer.apply(RequestIdMiddleware).forRoutes('*');
  }
}
