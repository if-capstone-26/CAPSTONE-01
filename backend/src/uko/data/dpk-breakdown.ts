export const DPK_TOTAL_FILE = 'dpk/dpk_dpk_iws_harian.csv';

export const DPK_CATEGORIES = [
  { id: 'tabungan', label: 'Tabungan', file: 'dpk/dpk_tabungan_harian.csv' },
  {
    id: 'deposito-iws',
    label: 'Deposito IWS',
    file: 'dpk/dpk_deposito_iws_harian.csv',
  },
  {
    id: 'deposito-nws',
    label: 'Deposito NWS',
    file: 'dpk/dpk_deposito_nws_harian.csv',
  },
  { id: 'giro-iws', label: 'Giro IWS', file: 'dpk/dpk_giro_iws_harian.csv' },
  { id: 'giro-nws', label: 'Giro NWS', file: 'dpk/dpk_giro_nws_harian.csv' },
  { id: 'casa-iws', label: 'CASA IWS', file: 'dpk/dpk_casa_iws_harian.csv' },
  { id: 'casa-nws', label: 'CASA NWS', file: 'dpk/dpk_casa_nws_harian.csv' },
] as const;
