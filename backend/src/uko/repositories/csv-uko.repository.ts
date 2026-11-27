import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DPK_CATEGORIES, DPK_TOTAL_FILE } from '../data/dpk-breakdown.js';
import { applyDpk } from '../data/dpk-series.js';
import {
  DailyValue,
  readDailySeries,
  readIndicatorSeries,
  readOffices,
  resolveMlDataDir,
} from '../data/ml-csv.js';
import {
  CKPN_FILE,
  LOAN_SEGMENTS,
  RATIO_FILE,
  RATIO_INDICATOR_COLUMN,
  RATIOS,
  RISK_METRICS,
} from '../data/portfolio-files.js';
import {
  OfficePortfolio,
  applyPortfolio,
  hasLending,
  shareSeries,
} from '../data/portfolio-series.js';
import { DEFAULT_PERIOD, PERIOD_OPTIONS, emptySlice } from '../data/periods.js';
import { sumSeries, toPeriodPositions } from '../data/period-positions.js';
import { RKAP_UKO_FILE, RkapPlan, readRkapTable } from '../data/rkap-csv.js';
import {
  PeriodPositions,
  UkoPeriodSlice,
  UkoRecord,
  UkoSummary,
  UkoTargets,
} from '../uko.types.js';
import { UkoRepository } from './uko.repository.js';

const DATA_TIME = 'T06:00:00+07:00';
const KPI_TARGETS = { dpk: 'dpkIws', kredit: 'totalOs' } as const;
const NWS_CATEGORIES = new Set(['tabungan', 'giro-nws', 'deposito-nws']);

type SeriesByOffice = Map<string, DailyValue[]>;

interface PortfolioSources {
  segments: { id: string; label: string; series: SeriesByOffice }[];
  risks: { id: string; label: string; max: number; series: SeriesByOffice }[];
  ckpn: SeriesByOffice;
  ratios: Map<string, Map<string, DailyValue[]>>;
}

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
    const sources = readPortfolioSources(dir);
    const plans = readRkapTable(dir, RKAP_UKO_FILE, 'Kode uker');

    const records = new Map<string, UkoRecord>();
    for (const office of readOffices(dir)) {
      const days = total.get(office.code);
      if (!days?.length) continue;
      const officeCategories = categories.map(({ id, label, series }) => ({
        id,
        label,
        days: series.get(office.code) ?? emptyLike(days),
      }));
      const portfolio = officePortfolio(sources, office.code, days);
      const targets = monthTargets(
        plans.get(office.code),
        days[days.length - 1].date,
      );
      records.set(office.code, {
        defaultPeriod: DEFAULT_PERIOD,
        targets,
        positions: officePositions(days, officeCategories, portfolio),
        uko: {
          code: office.code,
          name: office.name,
          area: office.area,
          region: office.region,
          dataAsOf: `${days[days.length - 1].date}${DATA_TIME}`,
        },
        periods: Object.fromEntries(
          PERIOD_OPTIONS.map(({ id }) => [
            id,
            withTargets(
              applyPortfolio(
                applyDpk(emptySlice(id), days, officeCategories),
                portfolio,
              ),
              targets,
            ),
          ]),
        ),
      });
    }
    this.records = records;
    return records;
  }
}

/** Reads every loan, CKPN and ratio table once. */
function readPortfolioSources(dir: string): PortfolioSources {
  return {
    segments: LOAN_SEGMENTS.map(({ id, label, file }) => ({
      id,
      label,
      series: readDailySeries(dir, file),
    })),
    risks: RISK_METRICS.map(({ id, label, file, max }) => ({
      id,
      label,
      max,
      series: readDailySeries(dir, file),
    })),
    ckpn: readDailySeries(dir, CKPN_FILE),
    ratios: readIndicatorSeries(dir, RATIO_FILE, RATIO_INDICATOR_COLUMN),
  };
}

/** Picks one office's portfolio series; KOL2 and NPL become shares of total OS. */
function officePortfolio(
  sources: PortfolioSources,
  code: string,
  reference: DailyValue[],
): OfficePortfolio {
  const officeRatios = sources.ratios.get(code);
  const ratios = RATIOS.map(({ id, label, indicator }) => ({
    id,
    label,
    days: officeRatios?.get(indicator) ?? missingLike(reference),
  }));
  const total = sources.segments.find((segment) => segment.id === 'total');
  const totalDays = total?.series.get(code);
  if (!totalDays || !hasLending(totalDays)) return { ratios };

  return {
    ratios,
    loans: {
      segments: sources.segments.map(({ id, label, series }) => ({
        id,
        label,
        days: series.get(code) ?? emptyLike(totalDays),
      })),
      risks: sources.risks.map(({ id, label, max, series }) => ({
        id,
        label,
        max,
        days: shareSeries(series.get(code) ?? emptyLike(totalDays), totalDays),
      })),
      ckpn: sources.ckpn.get(code) ?? emptyLike(totalDays),
    },
  };
}

/** Period-end and comparison-point figures behind the comparison growth lines. */
function officePositions(
  dpkIws: DailyValue[],
  categories: { id: string; days: DailyValue[] }[],
  portfolio: OfficePortfolio,
): PeriodPositions {
  const loans = portfolio.loans;
  const risk = (id: string) =>
    loans?.risks.find((item) => item.id === id)?.days;
  return toPeriodPositions({
    dpkIws,
    dpkNws: sumSeries(
      categories
        .filter((category) => NWS_CATEGORIES.has(category.id))
        .map((category) => category.days),
    ),
    totalOs: loans?.segments.find((segment) => segment.id === 'total')?.days,
    kol2: risk('kol2'),
    npl: risk('npl'),
  });
}

/** The office's RKAP targets for the month of its latest data. */
function monthTargets(plan: RkapPlan | undefined, latest: string): UkoTargets {
  const month = plan?.get(latest.slice(0, 7)) ?? {};
  return {
    dpkIws: month.dpkIws ?? null,
    dpkNws: month.dpkNws ?? null,
    totalOs: month.totalOs ?? null,
  };
}

/** Puts the RKAP target on the DPK and Total OS KPIs of one period slice. */
function withTargets(
  slice: UkoPeriodSlice,
  targets: UkoTargets,
): UkoPeriodSlice {
  return {
    ...slice,
    kpis: slice.kpis.map((kpi) => {
      const metric = KPI_TARGETS[kpi.id as keyof typeof KPI_TARGETS];
      const target = metric ? targets[metric] : null;
      return target == null ? kpi : { ...kpi, target };
    }),
  };
}

function emptyLike(days: DailyValue[]): DailyValue[] {
  return days.map(({ date }) => ({ date, value: 0 }));
}

function missingLike(days: DailyValue[]): DailyValue[] {
  return days.map(({ date }) => ({ date, value: Number.NaN }));
}
