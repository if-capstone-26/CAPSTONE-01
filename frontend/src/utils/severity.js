import { Info, OctagonAlert, TriangleAlert } from "lucide-react";

export const SEVERITY = {
  critical: {
    rank: 3,
    label: "Kritis",
    icon: OctagonAlert,
    badge: "bg-red-100 text-red-800",
    box: "border-red-200 bg-red-50",
    iconWrap: "bg-red-600 text-white",
    title: "text-red-800",
    text: "text-red-700",
    dot: "bg-red-600",
  },
  warning: {
    rank: 2,
    label: "Peringatan",
    icon: TriangleAlert,
    badge: "bg-amber-100 text-amber-800",
    box: "border-amber-200 bg-amber-50",
    iconWrap: "bg-amber-500 text-white",
    title: "text-amber-900",
    text: "text-amber-800",
    dot: "bg-amber-500",
  },
  info: {
    rank: 1,
    label: "Info",
    icon: Info,
    badge: "bg-blue-100 text-blue-800",
    box: "border-blue-200 bg-blue-50",
    iconWrap: "bg-blue-600 text-white",
    title: "text-blue-900",
    text: "text-blue-800",
    dot: "bg-blue-600",
  },
};

export function getSeverity(severity) {
  return SEVERITY[severity] ?? SEVERITY.warning;
}

export function isActionable(alert) {
  return alert.severity === "critical" || alert.severity === "warning";
}

export function sortAlerts(alerts) {
  return [...alerts].sort(
    (a, b) => getSeverity(b.severity).rank - getSeverity(a.severity).rank
  );
}

export function getWorstSeverity(alerts) {
  const actionable = alerts.filter(isActionable);
  if (!actionable.length) return null;
  return sortAlerts(actionable)[0].severity;
}
