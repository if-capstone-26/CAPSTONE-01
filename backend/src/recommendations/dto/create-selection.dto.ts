import {
  ArrayMaxSize,
  ArrayMinSize,
  ArrayUnique,
  IsArray,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
} from 'class-validator';
import { MAX_SELECTIONS_PER_RUN } from '../recommendations.constants.js';

export class CreateSelectionDto {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(MAX_SELECTIONS_PER_RUN)
  @ArrayUnique()
  @Matches(/^\d+$/, { each: true })
  itemIds: string[];

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  note?: string;
}
