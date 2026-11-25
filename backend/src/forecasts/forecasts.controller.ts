import { Body, Controller, Post, UseGuards } from '@nestjs/common';
import { ApiKeyGuard } from '../auth/api-key.guard.js';
import { IngestForecastsDto } from './dto/ingest-forecasts.dto.js';
import { ForecastsService } from './forecasts.service.js';

@Controller('ingest')
@UseGuards(ApiKeyGuard)
export class ForecastsController {
  constructor(private readonly forecasts: ForecastsService) {}

  /** Accepts a batch of t+1 forecasts from the daily forecast job. */
  @Post('forecasts')
  ingest(@Body() dto: IngestForecastsDto) {
    return this.forecasts.ingest(dto);
  }
}
