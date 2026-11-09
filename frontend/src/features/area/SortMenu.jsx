import { useRef, useState } from "react";
import { Check, ChevronDown } from "lucide-react";
import useDismiss from "../../hooks/useDismiss";

export default function SortMenu({ options, value, onChange }) {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  useDismiss(ref, open, () => setOpen(false));
  const active = options.find((option) => option.id === value) ?? options[0];

  function choose(id) {
    onChange(id);
    setOpen(false);
  }

  return (
    <div ref={ref} className="relative flex items-center gap-2">
      <span id="sort-label" className="text-sm text-slate-700">
        Urutkan
      </span>
      <button
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-labelledby="sort-label sort-value"
        onClick={() => setOpen((current) => !current)}
        className="flex min-w-48 items-center justify-between gap-3 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-800 hover:border-slate-400 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-bri-nusantara"
      >
        <span id="sort-value">{active.label}</span>
        <ChevronDown size={16} aria-hidden="true" />
      </button>
      {open && (
        <ul
          role="listbox"
          aria-labelledby="sort-label"
          className="absolute right-0 top-full z-20 mt-1 w-72 rounded-lg border border-slate-200 bg-white py-1 shadow-lg"
        >
          {options.map((option) => {
            const selected = option.id === active.id;
            return (
              <li key={option.id} role="option" aria-selected={selected}>
                <button
                  type="button"
                  onClick={() => choose(option.id)}
                  className={`flex w-full items-start justify-between gap-2 px-3 py-2 text-left hover:bg-slate-50 focus-visible:bg-slate-50 focus-visible:outline-none ${
                    selected ? "bg-blue-50" : ""
                  }`}
                >
                  <span>
                    <span className="block text-sm text-slate-800">{option.label}</span>
                    <span className="block text-xs text-slate-500">{option.hint}</span>
                  </span>
                  {selected && <Check size={16} className="mt-0.5 shrink-0 text-bri-nusantara" aria-hidden="true" />}
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
