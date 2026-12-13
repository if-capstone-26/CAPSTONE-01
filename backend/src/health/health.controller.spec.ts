import { UkoRepository } from '../uko/repositories/uko.repository.js';
import { HealthController } from './health.controller.js';

function controllerWith(dataAsOf: string[]) {
  const repository = {
    findAll: vi.fn().mockResolvedValue(
      dataAsOf.map((date, index) => ({
        code: `${1000 + index}`,
        dataAsOf: `${date}T06:00:00+07:00`,
      })),
    ),
  };
  return new HealthController(repository as unknown as UkoRepository);
}

describe('HealthController', () => {
  it('reports liveness', () => {
    expect(controllerWith([]).check().status).toBe('ok');
  });

  it('reports the latest data date over every UKO and their count', async () => {
    await expect(
      controllerWith(['2026-10-30', '2026-10-31', '2026-10-29']).data(),
    ).resolves.toEqual({ status: 'ok', dataAsOf: '2026-10-31', ukoCount: 3 });
  });

  it('reports empty when the CSVs hold no UKO', async () => {
    await expect(controllerWith([]).data()).resolves.toEqual({
      status: 'empty',
      dataAsOf: null,
      ukoCount: 0,
    });
  });
});
