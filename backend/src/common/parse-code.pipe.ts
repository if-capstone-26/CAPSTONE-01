import { NotFoundException, PipeTransform } from '@nestjs/common';

const CODE_PATTERN = /^[A-Za-z0-9_-]{1,32}$/;

export class ParseCodePipe implements PipeTransform<string, string> {
  /** Accepts a region, area or UKO code; anything that cannot be a stored code is 404 before it reaches the database. */
  transform(value: string): string {
    if (!CODE_PATTERN.test(value)) {
      throw new NotFoundException(
        `No resource with code "${value.slice(0, 32)}"`,
      );
    }
    return value;
  }
}
