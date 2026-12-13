import { BadRequestException, NotFoundException } from '@nestjs/common';
import { parseInt64Id } from './int64.js';
import { ParseBigIntPipe } from './parse-bigint.pipe.js';
import { ParseCodePipe } from './parse-code.pipe.js';

const INT64_MAX = '9223372036854775807';
const INT64_OVERFLOW = '9223372036854775808';

describe('parseInt64Id', () => {
  it.each([
    ['0', 0n],
    ['42', 42n],
    ['00042', 42n],
    [INT64_MAX, 9223372036854775807n],
  ])('parses %j', (value, expected) => {
    expect(parseInt64Id(value)).toBe(expected);
  });

  it.each([
    INT64_OVERFLOW,
    '9'.repeat(1000),
    '',
    '-1',
    '1.5',
    '0x4',
    ' 4',
    '4 2',
    '١٢',
  ])('rejects %j', (value) => {
    expect(parseInt64Id(value)).toBeNull();
  });
});

describe('ParseBigIntPipe', () => {
  const pipe = new ParseBigIntPipe();

  it('returns the id as a bigint', () => {
    expect(pipe.transform('7')).toBe(7n);
  });

  it.each([INT64_OVERFLOW, 'abc'])('answers 400 for %j', (value) => {
    expect(() => pipe.transform(value)).toThrow(BadRequestException);
  });
});

describe('ParseCodePipe', () => {
  const pipe = new ParseCodePipe();

  it.each(['1005', 'MEDAN-1', 'medan-1', 'REGION_1', 'a'.repeat(32)])(
    'accepts %j unchanged',
    (value) => {
      expect(pipe.transform(value)).toBe(value);
    },
  );

  it.each([
    '1074\u0000',
    '',
    ' 1005',
    '../1074',
    '1074;1005',
    'a'.repeat(33),
    '1005\n',
    'ü',
  ])('answers 404 for %j', (value) => {
    expect(() => pipe.transform(value)).toThrow(NotFoundException);
  });
});
