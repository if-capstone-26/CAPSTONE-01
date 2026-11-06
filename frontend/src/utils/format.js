const numberFormat = (digits) =>
  new Intl.NumberFormat("id-ID", {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });

// unit: "jt" (selalu juta), "M" (selalu miliar), "auto" (pilih otomatis)
export function formatRupiah(value, unit = "auto") {
  const useBillion =
    unit === "M" || (unit === "auto" && Math.abs(value) >= 1_000_000_000);

  if (useBillion) return `${numberFormat(2).format(value / 1_000_000_000)} M`;
  return `${numberFormat(0).format(value / 1_000_000)} jt`;
}

// Persen capaian dibulatkan
export function getAchievement(actual, target) {
  if (!target) return 0;
  return Math.round((actual / target) * 100);
}

// Batas warna masih placeholder
export const ACHIEVEMENT_THRESHOLDS = { good: 85, warning: 70 };

// "good" = hijau, "warning" = kuning, "danger" = merah
export function getAchievementTone(percent) {
  if (percent >= ACHIEVEMENT_THRESHOLDS.good) return "good";
  if (percent >= ACHIEVEMENT_THRESHOLDS.warning) return "warning";
  return "danger";
}

export function formatDateTime(iso) {
  const date = new Date(iso);
  const day = new Intl.DateTimeFormat("id-ID", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "Asia/Jakarta",
  }).format(date);
  const time = new Intl.DateTimeFormat("id-ID", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
    timeZone: "Asia/Jakarta",
  })
    .format(date)
    .replace(".", ":");
  return `${day}, ${time} WIB`;
}

const flexibleNumber = new Intl.NumberFormat("id-ID", {
  maximumFractionDigits: 1,
});

export function formatKpiValue(value, unit) {
  if (unit === "percent") return `${flexibleNumber.format(value)}%`;
  return formatRupiah(value);
}

export function formatChange(change, changeUnit) {
  const amount = flexibleNumber.format(Math.abs(change));
  return changeUnit === "pp" ? `${amount} poin` : `${amount}%`;
}

export function formatKpiNote(kpi) {
  if (kpi.targetMax != null) {
    return `target maks ${formatKpiValue(kpi.targetMax, kpi.unit)}`;
  }
  if (kpi.target == null) return "Target belum tersedia";
  if (kpi.unit === "percent") {
    return `${formatRupiah(kpi.actual, "M")} dari ${formatRupiah(kpi.target, "M")}`;
  }
  return `${getAchievement(kpi.actual, kpi.target)}% dari ${formatRupiah(kpi.target, "M")}`;
}

export function formatShortDate(iso) {
  const isMonth = iso.length === 7;
  return new Intl.DateTimeFormat("id-ID", {
    ...(isMonth ? { year: "2-digit" } : { day: "numeric" }),
    month: "short",
    timeZone: "Asia/Jakarta",
  }).format(new Date(iso));
}