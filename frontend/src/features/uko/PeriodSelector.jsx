export default function PeriodSelector({ periods, activeId, onChange }) {
  return (
    <div className="flex flex-wrap items-center gap-3 rounded-lg border border-slate-200 bg-white px-4 py-2">
      <div className="flex flex-wrap items-center gap-4">
        <span className="text-sm font-semibold text-bri-navy">Periode</span>
        <div role="group" aria-label="Periode" className="flex flex-wrap gap-1">
          {periods.map((period) => {
            const isActive = period.id === activeId;
            return (
              <button
                key={period.id}
                type="button"
                aria-pressed={isActive}
                onClick={() => onChange(period.id)}
                className={`rounded-full px-4 py-1.5 text-sm transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-bri-nusantara ${
                  isActive ? "bg-bri-nusantara font-medium text-white" : "text-slate-700 hover:bg-slate-100"
                }`}
              >
                {period.label}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
