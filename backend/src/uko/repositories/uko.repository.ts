import { UkoRecord, UkoSummary } from '../uko.types.js';

/** Data-access contract for UKO data; swap the implementation for a database-backed one later. */
export abstract class UkoRepository {
  abstract findAll(): Promise<UkoSummary[]>;
  abstract findByCode(code: string): Promise<UkoRecord | null>;
}
