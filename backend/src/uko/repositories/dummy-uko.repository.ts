import { Injectable } from '@nestjs/common';
import { UkoRepository } from './uko.repository.js';
import { UkoRecord, UkoSummary } from '../uko.types.js';
import { ukoRecords } from '../data/uko.dummy.js';

@Injectable()
export class DummyUkoRepository extends UkoRepository {
  /** Returns summaries built from the in-memory dummy dataset. */
  async findAll(): Promise<UkoSummary[]> {
    return ukoRecords.map(({ uko }) => uko);
  }

  /** Finds a UKO record in the in-memory dummy dataset (case-insensitive). */
  async findByCode(code: string): Promise<UkoRecord | null> {
    const target = code.toUpperCase();
    return ukoRecords.find((record) => record.uko.code === target) ?? null;
  }
}
