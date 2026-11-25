import { formatPercent, formatPercentFlexible, formatRupiah, getAchievement } from "../../utils/format";
import { getStatus, isActionable } from "../../utils/status";

export const PENDING_TEXT = "menunggu data";
export const NO_TARGET_TEXT = "target belum tersedia";

export function valueTone(level) {
  return isActionable(level) ? getStatus(level).text : "text-slate-900";
}

export function achievementTone(achievement) {
  if (achievement >= 100) return "text-green-700";
  if (achievement >= 85) return getStatus("peringatan").text;
  return getStatus("kritis").text;
}

export function describeAmount(item, { emptyNote, inlineEmpty = false }) {
  if (!item && inlineEmpty) return { value: emptyNote, muted: true, inline: true };
  if (!item) return { value: "—", note: emptyNote, muted: true };
  if (item.target) {
    const achievement = getAchievement(item.value, item.target);
    return {
      value: formatPercent(achievement),
      note: `dari ${formatRupiah(item.target)}`,
      amount: formatRupiah(item.value),
      achievementNote: `${formatPercent(achievement)} dari target`,
      tone: achievementTone(achievement),
    };
  }
  return { value: formatRupiah(item.value), note: NO_TARGET_TEXT, amount: formatRupiah(item.value), tone: valueTone(item.level) };
}

export function describeRisk(item, { emptyNote }) {
  if (!item) return { value: "—", note: emptyNote, muted: true };
  if (item.value == null) return { value: "—", note: PENDING_TEXT, muted: true };
  return {
    value: formatPercent(item.value),
    note: `maks ${formatPercentFlexible(item.max)}`,
    tone: item.value > item.max ? getStatus("kritis").text : "text-slate-900",
  };
}

export function alertHeadline(unit) {
  const [top, ...rest] = unit.alerts;
  if (!top) return { title: "Tidak ada peringatan aktif", more: 0 };
  return { title: top.title, more: rest.length };
}
