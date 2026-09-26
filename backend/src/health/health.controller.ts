import { Controller, Get } from '@nestjs/common';

@Controller('health')
export class HealthController {
  /** Liveness check for uptime monitoring and deployments. */
  @Get()
  check() {
    return { status: 'ok', timestamp: new Date().toISOString() };
  }
}
