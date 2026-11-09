import { Alert, UkoStatus } from '../uko/uko.types.js';

export interface AreaSummary {
  code: string;
  name: string;
  region: { code: string; name: string };
}

export interface AmountValue {
  value: number;
  target: number | null;
}

export interface RiskValue {
  value: number | null;
  max: number;
}

/** One unit's latest figures as shown on the area grid; loan fields are null without lending. */
export interface AreaUnit {
  code: string;
  name: string;
  status: UkoStatus;
  alerts: Alert[];
  dataAsOf: string;
  hasLoans: boolean;
  dpkIws: AmountValue;
  dpkNws: AmountValue;
  totalOs: AmountValue | null;
  kol2: RiskValue | null;
  npl: RiskValue | null;
  ckpn: { value: number; change: number } | null;
}

/** Area-wide aggregates; KOL2 and NPL are weighted by each unit's Total OS. */
export interface AreaTotals {
  unitCount: number;
  loanUnitCount: number;
  noLoanUnitCount: number;
  dpkIws: AmountValue;
  dpkNws: AmountValue;
  totalOs: AmountValue;
  kol2: RiskValue;
  npl: RiskValue;
  ckpn: { value: number; change: number };
}

export interface AreaDashboard {
  area: AreaSummary & { dataAsOf: string | null };
  totals: AreaTotals;
  units: AreaUnit[];
}
