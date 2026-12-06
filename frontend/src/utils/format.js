const formatters = new Map();

function numberFormat(minDigits, maxDigits = minDigits) {
  const key = `${minDigits}-${maxDigits}`;
  if (!formatters.has(key)) {
    formatters.set(
      key,
      new Intl.NumberFormat("id-ID", {
        minimumFractionDigits: minDigits,
        maximumFractionDigits: maxDigits,
      })
    );
  }
  return formatters.get(key);
}

function roundTo(value, digits) {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}

const TRILLION = 1_000_000_000_000;
const BILLION = 1_000_000_000;
const MILLION = 1_000_000;

export function formatRupiah(value, { mDigits = 2, jtDigits = 0 } = {}) {
  if (value == null) return "—";
  const abs = Math.abs(value);
  if (abs >= TRILLION) {
    return `${numberFormat(mDigits).format(roundTo(value / TRILLION, mDigits))} T`;
  }
  if (abs >= BILLION) {
    return `${numberFormat(mDigits).format(roundTo(value / BILLION, mDigits))} M`;
  }
  return `${numberFormat(jtDigits).format(roundTo(value / MILLION, jtDigits))} jt`;
}

export function formatPercent(value, digits = 1) {
  if (value == null) return "—";
  return `${numberFormat(digits).format(roundTo(value, digits))}%`;
}

export function formatPercentFlexible(value, maxDigits = 1) {
  if (value == null) return "—";
  return `${numberFormat(0, maxDigits).format(roundTo(value, maxDigits))}%`;
}

const POIN_DIGITS = 1;
const SMALL_POIN_DIGITS = 2;

export function formatPoin(value) {
  const abs = Math.abs(value);
  const rounded = roundTo(abs, POIN_DIGITS);
  if (abs === 0 || rounded > 0) return `${numberFormat(POIN_DIGITS).format(rounded)} poin`;
  const small = roundTo(abs, SMALL_POIN_DIGITS);
  if (small === 0) return `< ${numberFormat(SMALL_POIN_DIGITS).format(10 ** -SMALL_POIN_DIGITS)} poin`;
  return `${numberFormat(SMALL_POIN_DIGITS).format(small)} poin`;
}

/** Signed change with its unit: "+0,4%" for percent, "−0,12 pp" for percentage points. */
export function formatSignedChange(value, unit = "percent") {
  if (value == null) return "—";
  const digits = unit === "pp" ? 2 : 1;
  const rounded = roundTo(Math.abs(value), digits);
  const sign = rounded === 0 ? "" : value > 0 ? "+" : "−";
  const text = `${sign}${numberFormat(0, digits).format(rounded)}`;
  return unit === "pp" ? `${text} pp` : `${text}%`;
}

export function getAchievement(actual, target) {
  if (actual == null || !target) return null;
  return (actual / target) * 100;
}

const MONTH_SHORT = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"];

export function formatPointLabel(date) {
  const [, month, day] = date.split("-");
  const monthLabel = MONTH_SHORT[Number(month) - 1];
  return day ? `${Number(day)} ${monthLabel}` : monthLabel;
}

const MONTH_LONG = [
  "Januari",
  "Februari",
  "Maret",
  "April",
  "Mei",
  "Juni",
  "Juli",
  "Agustus",
  "September",
  "Oktober",
  "November",
  "Desember",
];

export function formatMonthName(date) {
  return MONTH_LONG[Number(date.slice(5, 7)) - 1];
}

/** "Desember 2026" from a YYYY-MM or YYYY-MM-DD date; empty when there is no date. */
export function formatMonthYear(date) {
  return date ? `${formatMonthName(date)} ${date.slice(0, 4)}` : "";
}

export function formatDateRange(start, end) {
  const [startYear, startMonth, startDay] = start.split("-");
  const [endYear, endMonth] = end.split("-");
  if (!startDay && startYear !== endYear) {
    return `${MONTH_SHORT[Number(startMonth) - 1]} ${startYear} – ${MONTH_SHORT[Number(endMonth) - 1]} ${endYear}`;
  }
  if (!startDay) return `${MONTH_SHORT[Number(startMonth) - 1]} – ${MONTH_SHORT[Number(endMonth) - 1]} ${endYear}`;
  if (startYear !== endYear) return `${formatPointLabel(start)} ${startYear} – ${formatPointLabel(end)} ${endYear}`;
  if (startYear === endYear && startMonth === endMonth) return `${Number(startDay)} – ${formatPointLabel(end)}`;
  return `${formatPointLabel(start)} – ${formatPointLabel(end)}`;
}

export function formatDate(date) {
  const [year, month, day] = date.slice(0, 10).split("-");
  return `${Number(day)} ${MONTH_SHORT[Number(month) - 1]} ${year}`;
}

export function formatShortDate(date) {
  const [, month, day] = date.slice(0, 10).split("-");
  return `${Number(day)} ${MONTH_SHORT[Number(month) - 1]}`;
}

export function formatDateTime(iso) {
  const parts = new Intl.DateTimeFormat("en-GB", {
    year: "numeric",
    month: "numeric",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
    timeZone: "Asia/Jakarta",
  }).formatToParts(new Date(iso));
  const get = (type) => parts.find((part) => part.type === type)?.value;
  return `${Number(get("day"))} ${MONTH_SHORT[Number(get("month")) - 1]} ${get("year")}, ${get("hour")}:${get("minute")} WIB`;
}
