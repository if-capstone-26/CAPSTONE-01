import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  ValidateNested,
} from 'class-validator';
import { INPUT_HASH } from '../../ingest-fingerprints/fingerprints.js';

const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;
const SERIES_ID = /^[a-z0-9-]+$/;
export const MAX_FORECASTS_PER_BATCH = 1000;

export class IngestForecastDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(32)
  ukoCode: string;

  @Matches(SERIES_ID)
  @MaxLength(32)
  series: string;

  @Matches(DATE_ONLY)
  date: string;

  @IsNumber()
  value: number;

  @IsNumber()
  lower: number;

  @IsNumber()
  upper: number;

  @IsString()
  @IsNotEmpty()
  @MaxLength(32)
  model: string;
}

export class IngestForecastsDto {
  @Matches(DATE_ONLY)
  asOf: string;

  @IsBoolean()
  reset: boolean;

  /** Sent with the last batch only: the hash of the inputs the whole delivery was computed from. */
  @IsOptional()
  @Matches(INPUT_HASH)
  inputHash?: string;

  @IsArray()
  @ArrayMaxSize(MAX_FORECASTS_PER_BATCH)
  @ValidateNested({ each: true })
  @Type(() => IngestForecastDto)
  forecasts: IngestForecastDto[];
}
