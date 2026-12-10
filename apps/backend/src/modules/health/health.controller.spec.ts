import { ServiceUnavailableException } from '@nestjs/common';
import { Test, type TestingModule } from '@nestjs/testing';
import { DatabaseService } from '../../common/database/database.service';
import { HealthController } from './health.controller';

describe('HealthController', () => {
  let controller: HealthController;
  const database = { ping: jest.fn() };

  beforeEach(async () => {
    database.ping.mockReset();
    const moduleRef: TestingModule = await Test.createTestingModule({
      controllers: [HealthController],
      providers: [{ provide: DatabaseService, useValue: database }],
    }).compile();

    controller = moduleRef.get(HealthController);
  });

  describe('liveness', () => {
    it('reports an ok status', () => {
      const result = controller.check();
      expect(result.status).toBe('ok');
      expect(result.service).toBe('backend');
    });

    it('reports a non-negative uptime', () => {
      expect(controller.check().uptime_seconds).toBeGreaterThanOrEqual(0);
    });

    it('reports a valid ISO-8601 timestamp', () => {
      const { timestamp } = controller.check();
      expect(Number.isNaN(Date.parse(timestamp))).toBe(false);
    });
  });

  describe('readiness', () => {
    it('is ready when the database responds', async () => {
      database.ping.mockResolvedValue(true);
      await expect(controller.ready()).resolves.toEqual({
        status: 'ready',
        checks: { database: 'up' },
      });
    });

    it('is 503 when the database is unreachable', async () => {
      database.ping.mockRejectedValue(new Error('connection refused'));
      await expect(controller.ready()).rejects.toBeInstanceOf(ServiceUnavailableException);
    });
  });
});
