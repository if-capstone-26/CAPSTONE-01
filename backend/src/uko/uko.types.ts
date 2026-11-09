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

export interface Trend {
  title: string;
  unit: Unit;
  target: number | null;
  points: TrendPoint[];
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
}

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
  periods: Record<string, UkoPeriodSlice>;
}
