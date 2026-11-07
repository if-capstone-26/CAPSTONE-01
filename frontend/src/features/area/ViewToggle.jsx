import { LayoutGrid, Table2 } from "lucide-react";

const VIEWS = [
  { id: "kartu", label: "Kartu", icon: LayoutGrid },
  { id: "tabel", label: "Tabel", icon: Table2 },
];

export default function ViewToggle({ value, onChange }) {
  return (
    <div role="group" aria-label="Tampilan" className="inline-flex overflow-hidden rounded-lg border border-slate-300">
      {VIEWS.map((view) => {
        const active = view.id === value;
        const Icon = view.icon;
        return (
          <button
            key={view.id}
            type="button"
            aria-pressed={active}
            onClick={() => onChange(view.id)}
            className={`inline-flex items-center gap-1.5 px-3 py-2 text-sm font-medium focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-bri-navy ${
              active ? "bg-bri-nusantara text-white" : "bg-white text-slate-700 hover:bg-slate-50"
            }`}
          >
            <Icon size={16} aria-hidden="true" />
            {view.label}
          </button>
        );
      })}
    </div>
  );
}
