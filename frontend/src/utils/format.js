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