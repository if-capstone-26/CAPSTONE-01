import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DPK_CATEGORIES, DPK_TOTAL_FILE } from '../data/dpk-breakdown.js';
import { applyDpk } from '../data/dpk-series.js';
import {
  DailyValue,
  readDailySeries,
  readOffices,
  resolveMlDataDir,
} from '../data/ml-csv.js';
import { ukoTemplate } from '../data/uko.dummy.js';
import { UkoRecord, UkoSummary } from '../uko.types.js';
import { UkoRepository } from './uko.repository.js';

const DATA_TIME = 'T06:00:00+07:00';

@Injectable()
export class CsvUkoRepository extends UkoRepository {
  private records?: Map<string, UkoRecord>;

  constructor(private readonly config: ConfigService) {
    super();
  }

  /** Returns a summary per UKO found in ml/data. */
  async findAll(): Promise<UkoSummary[]> {
    return [...this.load().values()].map(({ uko }) => uko);
  }

  /** Finds a UKO record by its ml/data office code. */
  async findByCode(code: string): Promise<UkoRecord | null> {
    return this.load().get(code.toUpperCase()) ?? null;
  }

  /** Reads the CSVs once and caches a record per office. */
  private load(): Map<string, UkoRecord> {
    if (this.records) return this.records;

    const dir = resolveMlDataDir(this.config.get<string>('ML_DATA_DIR'));
    const total = readDailySeries(dir, DPK_TOTAL_FILE);
    const categories = DPK_CATEGORIES.map((category) => ({
      ...category,
      series: readDailySeries(dir, category.file),
    }));

    const records = new Map<string, UkoRecord>();
    for (const office of readOffices(dir)) {
      const days = total.get(office.code);
      if (!days?.length) continue;
      const officeCategories = categories.map(({ id, label, series }) => ({
        id,
        label,
        days: series.get(office.code) ?? emptyLike(days),
      }));
      records.set(office.code, {
        ...ukoTemplate,
        uko: {
          code: office.code,
          name: office.name,
          area: office.area,
          region: office.region,
          dataAsOf: `${days[days.length - 1].date}${DATA_TIME}`,
        },
        periods: Object.fromEntries(
          Object.entries(ukoTemplate.periods).map(([id, slice]) => [
            id,
            applyDpk(slice, days, officeCategories),
          ]),
        ),
      });
    }
    this.records = records;
    return records;
  }
}

function emptyLike(days: DailyValue[]): DailyValue[] {
  return days.map(({ date }) => ({ date, value: 0 }));
}
