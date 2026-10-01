import { useState } from "react";
import { Check } from "lucide-react";
import { formatShortDate } from "../utils/format";

const MAX_SELECTION = 3;

export default function RecommendationPanel({ recommendations, onSave }) {
  const [selectedIds, setSelectedIds] = useState(recommendations.selectedIds);
  const [isSaved, setIsSaved] = useState(recommendations.selectedIds.length > 0);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState(null);

  const isFull = selectedIds.length >= MAX_SELECTION;
  const isLocked = isSaved || isSaving;

  function toggle(id) {
    setSelectedIds((current) =>
      current.includes(id)
        ? current.filter((selectedId) => selectedId !== id)
        : [...current, id]
    );
  }

  async function handleSave() {
    setIsSaving(true);
    setError(null);
    try {
      await onSave(selectedIds);
      setIsSaved(true);
    } catch {
      setError("Gagal menyimpan pilihan. Coba lagi.");
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <section className="rounded-lg border border-slate-200 bg-white p-4">
      <div className="mb-1 flex items-baseline justify-between gap-4">
        <h2 className="text-lg font-semibold text-blue-900">Rekomendasi tindakan</h2>
        <span className="text-xs text-slate-500">
          dihasilkan sistem · {formatShortDate(recommendations.generatedAt)}
        </span>
      </div>
      <p className="mb-4 text-sm text-slate-600">
        {isSaved
          ? "Pilihan rekomendasi sudah disimpan."
          : `Pilih maksimal ${MAX_SELECTION} rekomendasi yang akan dijalankan.`}
      </p>

      <ul className="grid gap-2">
        {recommendations.items.map((item) => {
          const isChecked = selectedIds.includes(item.id);
          const isDisabled = isLocked || (!isChecked && isFull);
          return (
            <li key={item.id}>
              <label
                className={`flex items-start gap-3 rounded-lg border px-4 py-3 text-sm transition-colors ${
                  isChecked
                    ? "border-blue-600 bg-blue-50 text-blue-900"
                    : "border-slate-200 text-slate-700"
                } ${isDisabled ? "cursor-not-allowed" : "cursor-pointer hover:border-slate-300"} ${
                  !isChecked && isDisabled ? "opacity-50" : ""
                }`}
              >
                <input
                  type="checkbox"
                  className="mt-0.5 h-4 w-4 accent-blue-700"
                  checked={isChecked}
                  disabled={isDisabled}
                  onChange={() => toggle(item.id)}
                />
                <span>{item.text}</span>
              </label>
            </li>
          );
        })}
      </ul>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
        <span className="text-sm text-slate-600" aria-live="polite">
          {selectedIds.length} dari {MAX_SELECTION} dipilih
        </span>
        {isSaved ? (
          <span className="flex items-center gap-1.5 text-sm font-medium text-green-700">
            <Check size={16} aria-hidden="true" />
            Tersimpan
          </span>
        ) : (
          <button
            type="button"
            onClick={handleSave}
            disabled={selectedIds.length === 0 || isSaving}
            className="rounded-lg bg-blue-700 px-4 py-2 text-sm font-medium text-white hover:bg-blue-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 disabled:cursor-not-allowed disabled:bg-slate-300"
          >
            {isSaving ? "Menyimpan..." : "Simpan pilihan"}
          </button>
        )}
      </div>

      {error && (
        <p className="mt-2 text-sm text-red-600" role="alert">
          {error}
        </p>
      )}
    </section>
  );
}