import { CircleCheck, LayoutGrid, OctagonAlert, TriangleAlert } from "lucide-react";
import { filterLabel } from "./unitSelection";

const FILTERS = [
  { id: "semua", icon: LayoutGrid, iconWrap: "bg-bri-nusantara text-white" },
  { id: "kritis", icon: OctagonAlert, iconWrap: "bg-red-600 text-white" },
  { id: "peringatan", icon: TriangleAlert, iconWrap: "bg-amber-500 text-white" },
  { id: "normal", icon: CircleCheck, iconWrap: "bg-green-600 text-white" },
];

export default function StatusFilters({ counts, value, onChange, allLabel, label = "Filter status EWS" }) {
  return (
    <div role="group" aria-label={label} className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
      {FILTERS.map((filter) => {
        const active = filter.id === value;
        const Icon = filter.icon;
        return (
          <button
            key={filter.id}
            type="button"
            aria-pressed={active}
            onClick={() => onChange(filter.id)}
            className={`flex items-center gap-3 rounded-lg border bg-white px-4 py-3 text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-bri-nusantara ${
              active ? "border-bri-nusantara ring-1 ring-bri-nusantara" : "border-slate-200 hover:border-slate-300"
            }`}
          >
            <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full ${filter.iconWrap}`} aria-hidden="true">
              <Icon size={18} />
            </span>
            <span>
              <span className="block text-xl font-bold leading-tight text-bri-navy">{counts[filter.id] ?? 0}</span>
              <span className="block text-sm text-slate-700">{filter.id === "semua" && allLabel ? allLabel : filterLabel(filter.id)}</span>
            </span>
          </button>
        );
      })}
    </div>
  );
}
