import { RotateCw } from "lucide-react";

export function SkeletonLines({ widths = ["100%", "92%", "60%"], lineClassName = "h-3" }) {
  return (
    <div className="space-y-3" aria-hidden="true">
      {widths.map((width, index) => (
        <div key={index} className={`animate-pulse rounded bg-slate-200 ${lineClassName}`} style={{ width }} />
      ))}
    </div>
  );
}

export function ErrorRetry({ message, onRetry }) {
  return (
    <div className="flex flex-wrap items-center gap-3" role="alert">
      <p className="text-sm text-slate-600">{message}</p>
      <button
        type="button"
        onClick={onRetry}
        className="inline-flex items-center gap-1.5 rounded-lg border border-bri-nusantara px-3 py-1.5 text-sm font-medium text-bri-nusantara hover:bg-bri-nusantara/5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-bri-nusantara"
      >
        <RotateCw size={14} aria-hidden="true" />
        Coba lagi
      </button>
    </div>
  );
}
