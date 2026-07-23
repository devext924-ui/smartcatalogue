import 'reflect-metadata';
import { Logger, ValidationPipe, VersioningType } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import helmet from 'helmet';
import { AppModule } from './app.module';
import { AppConfigService } from './common/config/app-config.service';
import { AllExceptionsFilter } from './common/http/all-exceptions.filter';
import { ResponseEnvelopeInterceptor } from './common/http/response.interceptor';

async function bootstrap(): Promise<void> {
  const app = await NestFactory.create(AppModule, { bufferLogs: false });
  const config = app.get(AppConfigService);
  const logger = new Logger('Bootstrap');

  // Security headers at the edge of the app (Cloudflare/WAF sits in front too).
  app.use(helmet());

  // All routes under /api; version via URI (/api/v1/...). Health is version-neutral.
  app.setGlobalPrefix('api');
  app.enableVersioning({ type: VersioningType.URI, defaultVersion: '1' });

  // CORS restricted to configured origins (web-admin, local tooling).
  app.enableCors({
    origin: config.corsOrigins.length > 0 ? config.corsOrigins : false,
    credentials: true,
  });

  // Strict input validation everywhere: strip unknown props, reject extras, coerce types.
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
      transformOptions: { enableImplicitConversion: true },
    }),
  );

  // Uniform success/error envelopes (API_DESIGN.md §3).
  app.useGlobalInterceptors(new ResponseEnvelopeInterceptor());
  app.useGlobalFilters(new AllExceptionsFilter());

  app.enableShutdownHooks();

  const port = config.port;
  try {
    await app.listen(port);
  } catch (error) {
    if (isAddressInUse(error)) {
      logger.error(
        `Port ${port} is already in use — another process (often a previous \`pnpm dev\`) is still running.\n` +
          `  Find it:      lsof -nP -iTCP:${port} -sTCP:LISTEN\n` +
          `  Free it:      kill $(lsof -ti:${port})\n` +
          `  Or use another port:  PORT=3001 pnpm --filter @smartcatalogue/backend dev`,
      );
      process.exit(1);
    }
    throw error;
  }
  logger.log(`SmartCatalogue backend listening on http://localhost:${port}/api (health: /api/health)`);
}

/** Narrows an unknown thrown value to Node's "port already bound" error. */
function isAddressInUse(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    error.code === 'EADDRINUSE'
  );
}

void bootstrap().catch((error: unknown) => {
  // Configuration/boot failures should be readable, not a raw unhandled rejection.
  new Logger('Bootstrap').error(error instanceof Error ? error.message : String(error));
  process.exit(1);
});
