import { Test, type TestingModule } from '@nestjs/testing';
import { HealthController } from './health.controller';

describe('HealthController', () => {
  let controller: HealthController;

  beforeEach(async () => {
    const moduleRef: TestingModule = await Test.createTestingModule({
      controllers: [HealthController],
    }).compile();

    controller = moduleRef.get(HealthController);
  });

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
