import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsNotEmpty,
  IsNumber,
  IsObject,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  ValidateIf,
  ValidateNested,
} from 'class-validator';
import { INPUT_HASH } from '../../ingest-fingerprints/fingerprints.js';

const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;

export class IngestRecommendationDto {
  @IsOptional()
  @Matches(/^\d+$/)
  recommendationId?: string;

  @ValidateIf((o: IngestRecommendationDto) => !o.recommendationId)
  @IsString()
  @IsNotEmpty()
  @MaxLength(255)
  title?: string;

  @ValidateIf((o: IngestRecommendationDto) => !o.recommendationId)
  @IsString()
  @IsNotEmpty()
  body?: string;

  @IsOptional()
  @IsNumber()
  baseScore?: number;
}

export class IngestClusterDto {
  @IsOptional()
  @IsString()
  @MaxLength(64)
  templateCode?: string;

  @ValidateIf((o: IngestClusterDto) => !o.templateCode)
  @IsString()
  @IsNotEmpty()
  @MaxLength(255)
  label?: string;

  @IsOptional()
  @IsString()
  description?: string;

  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => IngestRecommendationDto)
  recommendations: IngestRecommendationDto[];
}

export class IngestRunDto {
  /** Operational user the run belongs to; give this or `ukoCode`, not both. */
  @ValidateIf((o: IngestRunDto) => o.ukoCode === undefined)
  @Matches(/^\d+$/)
  userId?: string;

  /** UKO code (e.g. from the ML pipeline); the run goes to that UKO's active operational user. */
  @ValidateIf((o: IngestRunDto) => o.userId === undefined)
  @IsString()
  @IsNotEmpty()
  @MaxLength(32)
  ukoCode?: string;

  @Matches(DATE_ONLY, { message: 'periodStart must be YYYY-MM-DD' })
  periodStart: string;

  @Matches(DATE_ONLY, { message: 'periodEnd must be YYYY-MM-DD' })
  periodEnd: string;

  @IsOptional()
  @IsString()
  summaryText?: string;

  @IsOptional()
  @IsObject()
  metrics?: Record<string, unknown>;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  modelVersion?: string;

  @IsOptional()
  @Matches(INPUT_HASH, { message: 'inputSignature must be a sha256 hex' })
  inputSignature?: string;

  /**
   * Input hash of the ML job, sent only on the run that completes a delivery (the last UKO of a job run whose
   * every run was accepted). Staging then skips an unchanged rerun; a run without it forgets the stored hash.
   */
  @IsOptional()
  @Matches(INPUT_HASH, { message: 'inputHash must be a sha256 hex digest' })
  inputHash?: string;

  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(10)
  @ValidateNested({ each: true })
  @Type(() => IngestClusterDto)
  clusters: IngestClusterDto[];
}
