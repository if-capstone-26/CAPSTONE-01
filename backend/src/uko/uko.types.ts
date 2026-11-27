export type Unit = 'percent' | 'rupiah';
export type ChangeUnit = 'pp' | 'percent' | 'rupiah';
export type Severity = 'info' | 'warning' | 'critical';

export interface UkoSummary {
  code: string;
  name: string;
  area: string;
  region: string;
  dataAsOf: string;
}

export interface PeriodOption {
  id: string;
  label: string;
}

export interface Period {
  active: string;
  options: PeriodOption[];
  rangeLabel: string;
  compareLabel: string;
}

export interface UkoStatus {
  level: Severity;
  label: string;
  activeAlerts: number;
}

export interface Alert {
  id: string;
  severity: Severity;
  title: string;
  description: string;
}

export interface Kpi {
  id: string;
  label: string;
  value: number;
  unit: Unit;
  change: number;
  changeUnit: ChangeUnit;
  higherIsBetter: boolean;
  actual?: number;
  target?: number;
  targetMax?: number;
}

export interface TrendPoint {
  date: string;
  value: number;
  anomaly: boolean;
}

/** A t+1 forecast: the median and its 10–90% range, with the model that made it. */
export interface ForecastPoint {
  date: string;
  value: number;
  lower: number;
  upper: number;
  model: string;
}

export interface Trend {
  title: string;
  unit: Unit;
  target: number | null;
  points: TrendPoint[];
}

/** The office's RKAP targets for the month of its latest data; null where it has none. */
export interface UkoTargets {
  dpkIws: number | null;
  dpkNws: number | null;
  totalOs: number | null;
}

export interface UkoDetail {
  uko: UkoSummary;
  period: Period;
  status: UkoStatus;
  alerts: Alert[];
  kpis: Kpi[];
  trends: Record<string, Trend>;
  dpkBreakdown: Record<string, Trend>;
  loanBreakdown: Record<string, Trend>;
  ratios: Ratio[];
  forecasts: Record<string, ForecastPoint>;
  targets: UkoTargets;
  positions: PeriodPositions;
}

/** Balances (rupiah) and KOL2/NPL shares of Total OS (percent); loan fields are null without lending. */
export interface Positions {
  dpkIws: number | null;
  dpkNws: number | null;
  totalOs: number | null;
  kol2: number | null;
  npl: number | null;
}

/** An office's figures at the end of a period and at that period's comparison point. */
export interface PeriodPosition {
  current: Positions;
  baseline: Positions;
}

/** One position pair per period id (dtd, mtd, mom, ytd, yoy). */
export type PeriodPositions = Record<string, PeriodPosition>;

/** A financial ratio in percent with its change in percentage points; null when not applicable. */
export interface Ratio {
  id: string;
  label: string;
  value: number | null;
  change: number | null;
}

/** The slice of a UKO's data that changes with the selected period. */
export interface UkoPeriodSlice {
  period: Period;
  kpis: Kpi[];
  trends: Record<string, Trend>;
  dpkBreakdown?: Record<string, Trend>;
  loanBreakdown?: Record<string, Trend>;
  ratios?: Ratio[];
}

/** Full stored record for one UKO: its summary plus a slice per period id. */
export interface UkoRecord {
  uko: UkoSummary;
  defaultPeriod: string;
  targets?: UkoTargets;
  positions?: PeriodPositions;
  periods: Record<string, UkoPeriodSlice>;
}
