export const LOAN_SEGMENTS = [
  { id: 'total', label: 'Total', file: 'loan/loan_os_total_harian.csv' },
  { id: 'mikro', label: 'Mikro', file: 'loan/loan_os_mikro_harian.csv' },
  { id: 'small', label: 'Small', file: 'loan/loan_os_small_harian.csv' },
  { id: 'medium', label: 'Medium', file: 'loan/loan_os_medium_harian.csv' },
  {
    id: 'konsumer',
    label: 'Konsumer',
    file: 'loan/loan_os_konsumer_harian.csv',
  },
] as const;

export const RISK_METRICS = [
  {
    id: 'kol2',
    label: 'KOL2',
    file: 'loan/loan_kol2_total_harian.csv',
    max: 5,
  },
  { id: 'npl', label: 'NPL', file: 'loan/loan_npl_total_harian.csv', max: 3 },
] as const;

export const CKPN_FILE = 'finance/finance_beban_ckpn_harian.csv';

export const RATIO_FILE = 'ratio/rasio_keuangan_harian.csv';
export const RATIO_INDICATOR_COLUMN = 'INDIKATOR_RASIO';

export const RATIOS = [
  { id: 'cof', label: 'COF', indicator: 'COF (%)' },
  { id: 'coc', label: 'COC', indicator: 'COC (%)' },
  { id: 'cir', label: 'CIR', indicator: 'CIR (%)' },
  { id: 'bopo', label: 'BOPO', indicator: 'BOPO (%)' },
] as const;
