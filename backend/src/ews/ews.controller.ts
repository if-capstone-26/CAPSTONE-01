import { Body, Controller, Post, UseGuards } from '@nestjs/common';
import { ApiKeyGuard } from '../auth/api-key.guard.js';
import { IngestEwsDto } from './dto/ingest-ews.dto.js';
import { EwsService } from './ews.service.js';

@Controller('ingest')
@UseGuards(ApiKeyGuard)
export class EwsController {
  constructor(private readonly ews: EwsService) {}

  /** Accepts a batch of alerts from the daily EWS job. */
  @Post('ews')
  ingest(@Body() dto: IngestEwsDto) {
    return this.ews.ingest(dto);
  }
}
