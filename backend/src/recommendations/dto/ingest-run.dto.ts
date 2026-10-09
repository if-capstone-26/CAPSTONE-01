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
  @Matches(/^\d+$/)
  userId: string;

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

  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(10)
  @ValidateNested({ each: true })
  @Type(() => IngestClusterDto)
  clusters: IngestClusterDto[];
}
