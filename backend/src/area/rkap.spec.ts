import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { RKAP_FILE, readRkapPlans } from './rkap.js';

function dataDir(csv?: string): string {
  const dir = mkdtempSync(join(tmpdir(), 'rkap-'));
  if (csv != null) {
    mkdirSync(dirname(join(dir, RKAP_FILE)), { recursive: true });
    writeFileSync(join(dir, RKAP_FILE), csv);
  }
  return dir;
}

describe('readRkapPlans', () => {
  it('groups the monthly targets by area and month', () => {
    const plans = readRkapPlans(
      dataDir(
        [
          'NAMA AREA,INDIKATOR,BULAN,TARGET',
          'Area Medan 1,DPK IWS,2026-10,300',
          'Area Medan 1,DPK NWS,2026-10,200',
          'Area Medan 1,TOTAL OS,2026-10,100',
          'Area Medan 1,DPK IWS,2026-11,310',
          'Area Deli,DPK IWS,2026-10,50',
        ].join('\n'),
      ),
    );
    expect(plans.get('Area Medan 1')?.get('2026-10')).toEqual({
      dpkIws: 300,
      dpkNws: 200,
      totalOs: 100,
    });
    expect(plans.get('Area Medan 1')?.get('2026-11')).toEqual({ dpkIws: 310 });
    expect(plans.get('Area Deli')?.get('2026-10')).toEqual({ dpkIws: 50 });
  });

  it('skips unknown indicators', () => {
    const plans = readRkapPlans(
      dataDir('NAMA AREA,INDIKATOR,BULAN,TARGET\nArea Deli,LABA,2026-10,9'),
    );
    expect(plans.get('Area Deli')).toBeUndefined();
  });

  it('is empty when ml/data has no RKAP table', () => {
    expect(readRkapPlans(dataDir()).size).toBe(0);
  });
});
