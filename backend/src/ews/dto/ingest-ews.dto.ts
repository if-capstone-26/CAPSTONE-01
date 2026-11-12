import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  ValidateNested,
} from 'class-validator';

const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;
export const MAX_ALERTS_PER_BATCH = 200;

export class IngestEwsAlertDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(32)
  ukoCode: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(32)
  metric: string;

  @IsIn(['history', 'band', 'drift', 'regime', 'forecast'])
  rule: 'history' | 'band' | 'drift' | 'regime' | 'forecast';

  @IsIn(['info', 'warning', 'critical'])
  severity: 'info' | 'warning' | 'critical';

  @Matches(DATE_ONLY)
  detectedOn: string;

  @Matches(DATE_ONLY)
  lastSeenOn: string;

  @IsBoolean()
  isActive: boolean;

  @IsString()
  @IsNotEmpty()
  @MaxLength(255)
  title: string;

  @IsString()
  @IsNotEmpty()
  description: string;

  @IsNumber()
  value: number;

  @IsOptional()
  @IsNumber()
  zScore?: number | null;

  @IsOptional()
  @IsNumber()
  sigmaEwma?: number | null;

  @IsOptional()
  @IsNumber()
  sigmaRolling?: number | null;
}

export class IngestEwsDto {
  @Matches(DATE_ONLY)
  asOf: string;

  @IsBoolean()
  reset: boolean;

  @IsArray()
  @ArrayMaxSize(MAX_ALERTS_PER_BATCH)
  @ValidateNested({ each: true })
  @Type(() => IngestEwsAlertDto)
  alerts: IngestEwsAlertDto[];
}
