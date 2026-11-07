import { CircleCheck, Lock } from "lucide-react";
import { ErrorRetry, SkeletonLines } from "../../components/common/AsyncState";
import Panel from "../../components/common/Panel";
import { formatDateTime } from "../../utils/format";

const LOCK_NOTE = "Mode lihat saja: pilihan rekomendasi hanya bisa diubah oleh Pimpinan UKO.";

export default function SelectedActions({ state, selection, onRetry }) {
  return (
    <Panel title="Tindakan yang dipilih Pimpinan UKO" aria-busy={state === "loading"}>
      {state === "loading" && <SkeletonLines widths={["40%", "80%", "72%"]} />}
      {state === "error" && <ErrorRetry message="Tindakan yang dipilih belum bisa dimuat." onRetry={onRetry} />}
      {state === "ready" && <SelectionBody selection={selection} />}
      <p className="mt-3 flex items-center gap-2 rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-600">
        <Lock size={14} className="shrink-0" aria-hidden="true" />
        {LOCK_NOTE}
      </p>
    </Panel>
  );
}

function SelectionBody({ selection }) {
  if (!selection) {
    return <p className="text-sm text-slate-600">Pimpinan UKO belum memilih rekomendasi tindakan.</p>;
  }
  return (
    <>
      <p className="-mt-2 mb-3 text-sm text-slate-600">
        Dipilih oleh {selection.selectedBy} · {formatDateTime(selection.selectedAt)}
      </p>
      <ul className="space-y-2">
        {selection.items.map((item) => (
          <li key={item.id} className="flex items-center gap-3 rounded-lg border border-bri-nusantara bg-bri-mentari px-4 py-3 text-sm text-bri-navy">
            <CircleCheck size={18} className="shrink-0 fill-bri-nusantara text-white" aria-hidden="true" />
            {item.text}
          </li>
        ))}
      </ul>
    </>
  );
}
