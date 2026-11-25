import { useMemo, useState } from "react";
import { Search } from "lucide-react";
import EmptyState from "../../components/common/EmptyState";
import SortMenu from "../area/SortMenu";
import StatusFilters from "../area/StatusFilters";
import ViewToggle from "../area/ViewToggle";
import { filterLabel } from "../area/unitSelection";
import AreaCard from "./AreaCard";
import AreaTable from "./AreaTable";
import { getAreaSortOptions, selectAreas } from "./areaSelection";

export default function AreaList({ areas, onSelectArea }) {
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("semua");
  const [sortId, setSortId] = useState("status");
  const [view, setView] = useState("kartu");

  const sortOptions = useMemo(() => getAreaSortOptions(areas), [areas]);
  const { found, visible, counts } = selectAreas(areas, { query, filter, sortId, sortOptions });
  const searchText = query.trim();

  return (
    <section aria-labelledby="performa-antar-area" className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 id="performa-antar-area" className="text-lg font-semibold text-bri-navy">
            Performa antar-area
          </h2>
          <p className="text-sm text-slate-600">Kritis: kinerja gabungan melewati batas. Peringatan: ada unit atau metrik bermasalah.</p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <label className="relative">
            <span className="sr-only">Cari nama area</span>
            <Search size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" aria-hidden="true" />
            <input
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Cari nama area"
              className="w-64 rounded-lg border border-slate-300 bg-white py-2 pl-9 pr-3 text-sm text-slate-800 placeholder:text-slate-400 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-bri-nusantara"
            />
          </label>
          <SortMenu options={sortOptions} value={sortId} onChange={setSortId} />
          <ViewToggle value={view} onChange={setView} />
        </div>
      </div>

      <StatusFilters counts={counts} value={filter} onChange={setFilter} allLabel="Semua area" label="Filter status area" />

      <p className="text-sm text-slate-600" aria-live="polite">
        {shownText({ shown: visible.length, total: found.length, searchText })}
      </p>

      {visible.length === 0 ? (
        <EmptyAreaState
          searchText={searchText}
          filter={filter}
          foundCount={found.length}
          onClearSearch={() => setQuery("")}
          onShowAll={() => setFilter("semua")}
        />
      ) : view === "kartu" ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {visible.map((area) => (
            <AreaCard key={area.code} area={area} onSelect={onSelectArea} />
          ))}
        </div>
      ) : (
        <AreaTable areas={visible} onSelect={onSelectArea} />
      )}
    </section>
  );
}

function shownText({ shown, total, searchText }) {
  if (searchText) {
    return shown === total
      ? `Menampilkan ${shown} area hasil pencarian "${searchText}"`
      : `Menampilkan ${shown} dari ${total} area hasil pencarian "${searchText}"`;
  }
  return `Menampilkan ${shown} dari ${total} area`;
}

function EmptyAreaState({ searchText, filter, foundCount, onClearSearch, onShowAll }) {
  const status = filterLabel(filter);
  if (searchText && foundCount === 0) {
    return <EmptyState message={`Tidak ada area dengan nama "${searchText}".`} actionLabel="Hapus pencarian" onAction={onClearSearch} />;
  }
  if (searchText) {
    return (
      <EmptyState
        message={`Tidak ada area berstatus ${status} di hasil pencarian "${searchText}".`}
        actionLabel="Tampilkan semua hasil pencarian"
        onAction={onShowAll}
      />
    );
  }
  return <EmptyState message={`Tidak ada area berstatus ${status}.`} actionLabel="Tampilkan semua area" onAction={onShowAll} />;
}
