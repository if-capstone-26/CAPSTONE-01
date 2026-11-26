export function toComparisonEntries(units) {
  return units.map((unit) => ({
    code: unit.code,
    name: unit.name,
    totals: {
      dpkIws: unit.dpkIws,
      dpkNws: unit.dpkNws,
      totalOs: unit.totalOs,
      kol2: unit.kol2,
      npl: unit.npl,
      ckpn: unit.ckpn,
    },
  }));
}

export function describeExcludedUnits(count) {
  return `${count} Kantor Kas tidak ditampilkan karena tidak menyalurkan pinjaman.`;
}
