import { useState } from "react";
import { Check, Info } from "lucide-react";
import Panel from "../../components/common/Panel";
import RecommendationDetails from "./RecommendationDetails";
import { ErrorRetry, SkeletonLines } from "../../components/common/AsyncState";
import { formatShortDate } from "../../utils/format";

const MAX_SELECTION = 3;
const HINT = "Pilih 1–3 rekomendasi yang akan dijalankan.";

export default function RecommendationPanel({ state, recommendations, onSave, onRetry }) {
  const meta =
    state === "ready"
      ? `dihasilkan sistem · ${formatShortDate(recommendations.generatedAt)}`
      : state === "error"
        ? "gagal dimuat"
        : "sedang diproses";

  return (
    <Panel title="Rekomendasi tindakan" meta={meta} aria-busy={state === "loading"}>
      {state === "loading" && (
        <>
          <p className="mb-4 text-sm text-slate-600">{HINT}</p>
          <div className="space-y-2" aria-hidden="true">
            {["70%", "55%", "62%", "48%", "58%"].map((width) => (
              <div key={width} className="rounded-lg border border-slate-200 px-4 py-3">
                <SkeletonLines widths={[width]} />
              </div>
            ))}
          </div>
          <p className="mt-3 text-xs text-slate-500">Sedang menyusun rekomendasi…</p>
        </>
      )}
      {state === "error" && (
        <>
          <p className="mb-3 text-sm text-slate-600">{HINT}</p>
          <ErrorRetry message="Rekomendasi belum bisa dibuat. Coba muat ulang beberapa saat lagi." onRetry={onRetry} />
        </>
      )}
      {state === "ready" && (
        <RecommendationList key={recommendations.runId} recommendations={recommendations} onSave={onSave} />
      )}
    </Panel>
  );
}

function RecommendationList({ recommendations, onSave }) {
  const [selectedIds, setSelectedIds] = useState(recommendations.selectedIds);
  const [isSaved, setIsSaved] = useState(recommendations.selectedIds.length > 0);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState(null);
  const [openId, setOpenId] = useState(null);

  function toggleDetails(id) {
    setOpenId((current) => (current === id ? null : id));
  }

  const isFull = selectedIds.length >= MAX_SELECTION;
  const isLocked = isSaved || isSaving;

  function toggle(id) {
    setSelectedIds((current) =>
      current.includes(id) ? current.filter((selectedId) => selectedId !== id) : [...current, id]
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
    <>
      <p className="mb-4 text-sm text-slate-600">{isSaved ? "Pilihan rekomendasi sudah disimpan." : HINT}</p>
      <ul className="grid gap-2">
        {recommendations.items.map((item) => {
          const isChecked = selectedIds.includes(item.id);
          const isDisabled = isLocked || (!isChecked && isFull);
          return (
            <li key={item.id} className="relative">
              <label
                className={`flex items-start gap-3 rounded-lg border py-3 pl-4 pr-12 text-sm transition-colors ${
                  isChecked ? "border-bri-nusantara bg-bri-mentari text-bri-navy" : "border-slate-200 text-slate-700"
                } ${isDisabled ? "cursor-not-allowed" : "cursor-pointer hover:border-slate-300"} ${
                  !isChecked && isDisabled ? "opacity-50" : ""
                }`}
              >
                <input
                  type="checkbox"
                  className="mt-0.5 h-4 w-4 accent-bri-nusantara"
                  checked={isChecked}
                  disabled={isDisabled}
                  onChange={() => toggle(item.id)}
                />
                <span>{item.text}</span>
              </label>
              <button
                type="button"
                onClick={() => toggleDetails(item.id)}
                aria-expanded={openId === item.id}
                aria-controls={`rekomendasi-detail-${item.id}`}
                aria-label={`Detail rekomendasi: ${item.text}`}
                className={`absolute right-3 top-3 rounded-full p-0.5 hover:bg-slate-100 hover:text-bri-nusantara focus-visible:outline-2 focus-visible:outline-bri-nusantara ${
                  openId === item.id ? "text-bri-nusantara" : "text-slate-400"
                }`}
              >
                <Info size={16} aria-hidden="true" />
              </button>
              {openId === item.id && <RecommendationDetails id={`rekomendasi-detail-${item.id}`} item={item} />}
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
            className="rounded-lg bg-bri-nusantara px-4 py-2 text-sm font-medium text-white hover:bg-bri-navy focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-bri-nusantara disabled:cursor-not-allowed disabled:bg-slate-300"
          >
            {isSaving ? "Menyimpan..." : "Simpan pilihan"}
          </button>
        )}
      </div>
      {error && (
        <p className="mt-2 text-sm text-red-700" role="alert">
          {error}
        </p>
      )}
    </>
  );
}
