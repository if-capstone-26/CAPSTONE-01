export default function EmptyState({ message, actionLabel, onAction }) {
  return (
    <div className="flex flex-col items-center gap-3 rounded-lg border border-dashed border-slate-300 bg-white px-4 py-10 text-center">
      <p className="text-sm text-slate-600">{message}</p>
      {actionLabel && (
        <button
          type="button"
          onClick={onAction}
          className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-bri-navy hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-bri-nusantara"
        >
          {actionLabel}
        </button>
      )}
    </div>
  );
}
