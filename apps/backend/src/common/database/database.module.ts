import {
  Global,
  Inject,
  Injectable,
  Module,
  type OnApplicationShutdown,
} from '@nestjs/common';
import { drizzle } from 'drizzle-orm/postgres-js';
import postgres, { type Sql } from 'postgres';
import { AppConfigService } from '../config/app-config.service';
import { DatabaseService } from './database.service';
import { DRIZZLE } from './database.types';
import * as schema from './schema';

const POSTGRES_CLIENT = Symbol('POSTGRES_CLIENT');

/** Closes the underlying connection pool on application shutdown. */
@Injectable()
class DatabaseLifecycle implements OnApplicationShutdown {
  constructor(@Inject(POSTGRES_CLIENT) private readonly client: Sql) {}

  async onApplicationShutdown(): Promise<void> {
    await this.client.end({ timeout: 5 });
  }
}

/**
 * Global database module. The app connects as a NON-superuser, RLS-subject role
 * (DATABASE_URL points at `app_user`); migrations run separately as the owner
 * (see db:migrate). `prepare: false` keeps us compatible with transaction-mode
 * connection pooling (PgBouncer/RDS Proxy) in production.
 */
@Global()
@Module({
  providers: [
    {
      provide: POSTGRES_CLIENT,
      inject: [AppConfigService],
      useFactory: (config: AppConfigService): Sql =>
        postgres(config.get('DATABASE_URL'), { max: 10, prepare: false }),
    },
    {
      provide: DRIZZLE,
      inject: [POSTGRES_CLIENT],
      useFactory: (client: Sql) => drizzle(client, { schema }),
    },
    DatabaseLifecycle,
    DatabaseService,
  ],
  exports: [DRIZZLE, DatabaseService],
})
export class DatabaseModule {}
