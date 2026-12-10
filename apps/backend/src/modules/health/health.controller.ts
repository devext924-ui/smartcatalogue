import {
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  ServiceUnavailableException,
  VERSION_NEUTRAL,
} from '@nestjs/common';
import { DatabaseService } from '../../common/database/database.service';

export interface HealthStatus {
  status: 'ok';
  service: string;
  uptime_seconds: number;
  timestamp: string;
}

export interface ReadinessStatus {
  status: 'ready';
  checks: { database: 'up' };
}

/**
 * Health endpoints for load balancers and uptime checks (version-neutral:
 * served at `/api/health*` regardless of API version).
 *
 * - `/api/health`        liveness — process is up (no dependencies touched).
 * - `/api/health/ready`  readiness — dependencies (DB) reachable; 503 if not.
 */
@Controller({ path: 'health', version: VERSION_NEUTRAL })
export class HealthController {
  constructor(private readonly database: DatabaseService) {}

  @Get()
  check(): HealthStatus {
    return {
      status: 'ok',
      service: 'backend',
      uptime_seconds: Math.round(process.uptime()),
      timestamp: new Date().toISOString(),
    };
  }

  @Get('ready')
  @HttpCode(HttpStatus.OK)
  async ready(): Promise<ReadinessStatus> {
    const dbUp = await this.database.ping().catch(() => false);
    if (!dbUp) {
      throw new ServiceUnavailableException({
        code: 'INTERNAL',
        message: 'Database is not reachable.',
      });
    }
    return { status: 'ready', checks: { database: 'up' } };
  }
}
