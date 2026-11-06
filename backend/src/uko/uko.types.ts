export type Unit = 'percent' | 'rupiah';
export type ChangeUnit = 'pp' | 'percent';
export type Severity = 'info' | 'warning' | 'critical';

export interface UkoSummary {
  code: string;
  name: string;
  area: string;
  region: string;
  dataAsOf: string;
}

export interface UkoUser {
  name: string;
  role: string;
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

export interface ProductItem {
  id: string;
  name: string;
  actual: number;
  target: number;
}

export interface ProductGroup {
  id: string;
  label: string;
  subtotalLabel: string;
  items: ProductItem[];
}

export interface Analysis {
  generatedAt: string;
  rootCause: string;
  attention: string;
  actions: string[];
}

export interface UkoDetail {
  uko: UkoSummary;
  user: UkoUser;
  period: Period;
  status: UkoStatus;
  alerts: Alert[];
  kpis: Kpi[];
  defaultTrend: string;
  trends: Record<string, Trend>;
  dpkBreakdown: Record<string, Trend>;
  productGroups: ProductGroup[];
  analysis: Analysis;
}

/** The slice of a UKO's data that changes with the selected period. */
export interface UkoPeriodSlice {
  period: Period;
  kpis: Kpi[];
  defaultTrend: string;
  trends: Record<string, Trend>;
  dpkBreakdown?: Record<string, Trend>;
}

/** Full stored record for one UKO: fields shared across periods plus a slice per period id. */
export interface UkoRecord {
  uko: UkoSummary;
  user: UkoUser;
  status: UkoStatus;
  alerts: Alert[];
  productGroups: ProductGroup[];
  analysis: Analysis;
  defaultPeriod: string;
  periods: Record<string, UkoPeriodSlice>;
}
