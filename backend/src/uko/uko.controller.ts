import { Controller, Get, Param, Query } from '@nestjs/common';
import { UkoService } from './uko.service.js';

@Controller('uko')
export class UkoController {
  constructor(private readonly ukoService: UkoService) {}

  /** Lists all UKO units as summaries. */
  @Get()
  findAll() {
    return this.ukoService.findAll();
  }

  /** Returns the full dashboard detail for one UKO unit and period (defaults to the UKO's default period). */
  @Get(':code')
  findOne(@Param('code') code: string, @Query('period') period?: string) {
    return this.ukoService.findByCode(code, period);
  }
}
