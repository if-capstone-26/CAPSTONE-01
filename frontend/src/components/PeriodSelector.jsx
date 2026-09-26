export default function PeriodSelector({ period, activeId, onChange }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 bg-white px-4 py-2">
      <div className="flex items-center gap-4">
        <span className="text-sm font-semibold text-blue-900">Periode</span>
        <div className="flex gap-1" role="group" aria-label="Pilih periode">
          {period.options.map((option) => {
            const isActive = option.id === activeId;
            return (
              <button
                key={option.id}
                type="button"
                aria-pressed={isActive}
                onClick={() => onChange(option.id)}
                className={`rounded-full px-5 py-1.5 text-sm transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 ${
                  isActive
                    ? "bg-blue-700 text-white"
                    : "text-slate-700 hover:bg-slate-100"
                }`}
              >
                {option.label}
              </button>
            );
          })}
        </div>
      </div>

      <p className="text-sm text-slate-600">
        {period.rangeLabel} · {period.compareLabel}
      </p>
    </div>
  );
}