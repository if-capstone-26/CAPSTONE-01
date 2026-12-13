import { BadRequestException, PipeTransform } from '@nestjs/common';
import { parseInt64Id } from './int64.js';

export class ParseBigIntPipe implements PipeTransform<string, bigint> {
  /** Parses a numeric route param into a bigint, rejecting non-numeric or out-of-range ids with 400. */
  transform(value: string): bigint {
    const id = parseInt64Id(value);
    if (id === null) {
      throw new BadRequestException(
        'Expected a numeric id within the bigint range',
      );
    }
    return id;
  }
}
