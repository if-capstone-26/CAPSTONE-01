import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayNotEmpty,
  IsArray,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsObject,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { INPUT_HASH } from '../../ingest-fingerprints/fingerprints.js';
import { URGENCIES } from '../anomaly-clusters.types.js';
import type {
  MetricScores,
  MetricValues,
  Urgency,
} from '../anomaly-clusters.types.js';

const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;
export const MAX_ASSIGNMENTS_PER_RUN = 1000;
export const MAX_CLUSTERS_PER_RUN = 32;

export class IngestClusterDto {
  @IsInt()
  @Min(0)
  id: number;

  @IsString()
  @IsNotEmpty()
  @MaxLength(255)
  label: string;

  @IsIn(URGENCIES)
  urgency: Urgency;

  @IsArray()
  @IsString({ each: true })
  anomalies: string[];

  @IsObject()
  centroid: MetricScores;

  @IsObject()
  median: MetricValues;
}

export class IngestClusterAssignmentDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(32)
  ukoCode: string;

  @IsInt()
  @Min(0)
  clusterId: number;

  @IsString()
  @IsNotEmpty()
  @MaxLength(32)
  officeType: string;

  @IsIn(URGENCIES)
  urgency: Urgency;

  @IsArray()
  @IsString({ each: true })
  anomalies: string[];

  @IsNumber()
  @Min(0)
  distance: number;

  @IsObject()
  values: MetricValues;

  @IsObject()
  scores: MetricScores;
}

export class IngestClustersDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(64)
  modelVersion: string;

  @Matches(DATE_ONLY)
  asOf: string;

  @IsInt()
  @Min(1)
  k: number;

  @IsArray()
  @ArrayNotEmpty()
  @IsString({ each: true })
  metrics: string[];

  @IsArray()
  @ArrayNotEmpty()
  @ArrayMaxSize(MAX_CLUSTERS_PER_RUN)
  @ValidateNested({ each: true })
  @Type(() => IngestClusterDto)
  clusters: IngestClusterDto[];

  @IsArray()
  @ArrayNotEmpty()
  @ArrayMaxSize(MAX_ASSIGNMENTS_PER_RUN)
  @ValidateNested({ each: true })
  @Type(() => IngestClusterAssignmentDto)
  assignments: IngestClusterAssignmentDto[];

  /** Hash of the inputs this run was computed from. */
  @IsOptional()
  @Matches(INPUT_HASH)
  inputHash?: string;
}
