import { Controller, Get, VERSION_NEUTRAL } from '@nestjs/common';

export interface HealthStatus {
  status: 'ok';
  service: string;
  uptime_seconds: number;
  timestamp: string;
}

/**
 * Liveness/health endpoint for load balancers and uptime checks.
 * Version-neutral: served at `/api/health` regardless of API version.
 *
 * Readiness (dependency checks: DB, Redis) is added in M0.2/M0.3 as those
 * dependencies are wired in.
 */
@Controller({ path: 'health', version: VERSION_NEUTRAL })
export class HealthController {
  @Get()
  check(): HealthStatus {
    return {
      status: 'ok',
      service: 'backend',
      uptime_seconds: Math.round(process.uptime()),
      timestamp: new Date().toISOString(),
    };
  }
}
