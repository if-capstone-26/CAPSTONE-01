import { CircleCheck, OctagonAlert, TriangleAlert } from "lucide-react";

export const STATUS = {
  kritis: {
    rank: 3,
    label: "Kritis",
    icon: OctagonAlert,
    text: "text-red-700",
    badge: "bg-red-100 text-red-700",
    banner: "border-red-200 bg-red-50",
    bannerTitle: "text-red-800",
    bannerText: "text-red-700",
    iconWrap: "bg-red-600 text-white",
    bar: "bg-red-600",
  },
  peringatan: {
    rank: 2,
    label: "Peringatan",
    icon: TriangleAlert,
    text: "text-amber-700",
    badge: "bg-amber-100 text-amber-800",
    banner: "border-amber-200 bg-amber-50",
    bannerTitle: "text-amber-900",
    bannerText: "text-amber-800",
    iconWrap: "bg-amber-500 text-white",
    bar: "bg-amber-500",
  },
  normal: {
    rank: 1,
    label: "Normal",
    icon: CircleCheck,
    text: "text-slate-500",
    badge: "bg-green-100 text-green-700",
    banner: "border-slate-200 bg-white",
    bannerTitle: "text-slate-800",
    bannerText: "text-slate-600",
    iconWrap: "bg-green-600 text-white",
    bar: "bg-green-600",
  },
};

export function getStatus(level) {
  return STATUS[level] ?? STATUS.normal;
}

export function isActionable(level) {
  return level === "kritis" || level === "peringatan";
}

export function sortByStatus(items, getLevel = (item) => item.level) {
  return [...items].sort((a, b) => getStatus(getLevel(b)).rank - getStatus(getLevel(a)).rank);
}
