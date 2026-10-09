import { BadRequestException, PipeTransform } from '@nestjs/common';

export class ParseBigIntPipe implements PipeTransform<string, bigint> {
  /** Parses a numeric route param into a bigint, rejecting anything else with 400. */
  transform(value: string): bigint {
    if (!/^\d+$/.test(value)) {
      throw new BadRequestException('Expected a numeric id');
    }
    return BigInt(value);
  }
}
