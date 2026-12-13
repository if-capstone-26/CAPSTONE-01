import { Controller, Get } from '@nestjs/common';
import { UkoRepository } from '../uko/repositories/uko.repository.js';

@Controller('health')
export class HealthController {
  constructor(private readonly ukos: UkoRepository) {}

  /** Liveness check for uptime monitoring and deployments. */
  @Get()
  check() {
    return { status: 'ok', timestamp: new Date().toISOString() };
  }

  /**
   * Latest position date of the ml/data CSVs the backend is serving, and how many UKO they hold. Deploys compare it
   * with the commit's CSVs to prove a data update reached the dashboard; monitoring flags data that stops moving.
   * Public like the liveness check: it reveals only a date and a count.
   */
  @Get('data')
  async data() {
    const ukos = await this.ukos.findAll();
    const dates = ukos.map((uko) => uko.dataAsOf.slice(0, 10)).sort();
    return {
      status: ukos.length > 0 ? 'ok' : 'empty',
      dataAsOf: dates.at(-1) ?? null,
      ukoCount: ukos.length,
    };
  }
}
