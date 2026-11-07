import { useMemo, useState } from "react";
import { Search } from "lucide-react";
import SortMenu from "./SortMenu";
import StatusFilters from "./StatusFilters";
import UnitCard from "./UnitCard";
import UnitTable from "./UnitTable";
import ViewToggle from "./ViewToggle";
import { countByStatus, filterLabel, getSortOptions, selectUnits } from "./unitSelection";

export default function UnitList({ units, onSelectUnit }) {
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("semua");
  const [sortId, setSortId] = useState("status");
  const [view, setView] = useState("kartu");

  const sortOptions = useMemo(() => getSortOptions(units), [units]);
  const { found, visible } = selectUnits(units, { query, filter, sortId, sortOptions });
  const counts = countByStatus(found);
  const searchText = query.trim();

  return (
    <section aria-labelledby="status-unit-kerja" className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 id="status-unit-kerja" className="text-lg font-semibold text-bri-navy">
            Status unit kerja
          </h2>
          <p className="text-sm text-slate-600">Warna garis menunjukkan status EWS tertinggi di unit kerja tersebut.</p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <label className="relative">
            <span className="sr-only">Cari nama atau kode unit</span>
            <Search size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" aria-hidden="true" />
            <input
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Cari nama atau kode unit"
              className="w-64 rounded-lg border border-slate-300 bg-white py-2 pl-9 pr-3 text-sm text-slate-800 placeholder:text-slate-400 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-bri-nusantara"
            />
          </label>
          <SortMenu options={sortOptions} value={sortId} onChange={setSortId} />
          <ViewToggle value={view} onChange={setView} />
        </div>
      </div>

      <StatusFilters counts={counts} value={filter} onChange={setFilter} />

      <p className="text-sm text-slate-600" aria-live="polite">
        {shownText({ shown: visible.length, total: found.length, searchText })}
      </p>

      {visible.length === 0 ? (
        <EmptyState
          searchText={searchText}
          filter={filter}
          foundCount={found.length}
          onClearSearch={() => setQuery("")}
          onShowAll={() => setFilter("semua")}
        />
      ) : view === "kartu" ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {visible.map((unit) => (
            <UnitCard key={unit.code} unit={unit} onSelect={onSelectUnit} />
          ))}
        </div>
      ) : (
        <UnitTable units={visible} onSelect={onSelectUnit} />
      )}
    </section>
  );
}

function shownText({ shown, total, searchText }) {
  if (searchText) {
    return shown === total
      ? `Menampilkan ${shown} unit hasil pencarian "${searchText}"`
      : `Menampilkan ${shown} dari ${total} unit hasil pencarian "${searchText}"`;
  }
  return `Menampilkan ${shown} dari ${total} unit`;
}

function EmptyState({ searchText, filter, foundCount, onClearSearch, onShowAll }) {
  const status = filterLabel(filter);
  let message;
  let action;
  if (searchText && foundCount === 0) {
    message = `Tidak ada unit dengan nama atau kode "${searchText}".`;
    action = { label: "Hapus pencarian", onClick: onClearSearch };
  } else if (searchText) {
    message = `Tidak ada unit berstatus ${status} di hasil pencarian "${searchText}".`;
    action = { label: "Tampilkan semua hasil pencarian", onClick: onShowAll };
  } else {
    message = `Tidak ada unit berstatus ${status}.`;
    action = { label: "Tampilkan semua unit", onClick: onShowAll };
  }
  return (
    <div className="flex flex-col items-center gap-3 rounded-lg border border-dashed border-slate-300 bg-white px-4 py-10 text-center">
      <p className="text-sm text-slate-600">{message}</p>
      <button
        type="button"
        onClick={action.onClick}
        className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-bri-navy hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-bri-nusantara"
      >
        {action.label}
      </button>
    </div>
  );
}
