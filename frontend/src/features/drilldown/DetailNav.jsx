import { ArrowLeft, Eye } from "lucide-react";

export default function DetailNav({ areaName, unitName, onBack }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <nav aria-label="Navigasi" className="flex items-center gap-2 text-sm">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 font-medium text-bri-nusantara hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-bri-nusantara"
        >
          <ArrowLeft size={16} aria-hidden="true" />
          {areaName}
        </button>
        <span className="text-slate-400" aria-hidden="true">
          /
        </span>
        <span className="text-slate-700" aria-current="page">
          {unitName}
        </span>
      </nav>
      <span className="inline-flex items-center gap-1.5 rounded-full bg-sky-100 px-3 py-1 text-sm font-medium text-bri-navy">
        <Eye size={16} aria-hidden="true" />
        Mode lihat saja
      </span>
    </div>
  );
}
