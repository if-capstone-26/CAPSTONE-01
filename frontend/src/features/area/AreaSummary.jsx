import { Banknote, Coins, Percent, ShieldAlert, Wallet } from "lucide-react";
import ChangeText from "../../components/common/ChangeText";
import IconTile from "../../components/common/IconTile";
import { formatPercent, formatPercentFlexible, formatRupiah, getAchievement } from "../../utils/format";

export default function AreaSummary({ totals, dataDate }) {
  const { unitCount, loanUnitCount, noLoanUnitCount } = totals;
  return (
    <section aria-labelledby="kinerja-gabungan">
      <h2 id="kinerja-gabungan" className="text-sm font-semibold text-slate-800">
        Kinerja gabungan
      </h2>
      {noLoanUnitCount > 0 && (
        <p className="mt-1 text-xs text-slate-500">
          Total OS, kualitas pinjaman, dan CKPN hanya menghitung {loanUnitCount} unit yang memiliki pinjaman. {noLoanUnitCount} Kantor Kas
          hanya menghimpun dana.
        </p>
      )}
      <div className="mt-3 grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
        <AmountCard icon={Wallet} title="Total DPK IWS" item={totals.dpkIws} unitCount={unitCount} />
        <AmountCard icon={Banknote} title="Total DPK NWS" item={totals.dpkNws} unitCount={unitCount} />
        <AmountCard icon={Coins} title="Total OS" item={totals.totalOs} unitCount={loanUnitCount} />
        <LoanQualityCard kol2={totals.kol2} npl={totals.npl} />
        <CkpnCard ckpn={totals.ckpn} year={dataDate?.slice(0, 4)} />
      </div>
    </section>
  );
}

function SummaryCard({ icon, title, children }) {
  return (
    <div className="rounded-lg border border-slate-200 bg-white p-4">
      <div className="flex items-center gap-2">
        <IconTile icon={icon} />
        <span className="text-sm font-medium text-slate-800">{title}</span>
      </div>
      {children}
    </div>
  );
}

function AmountCard({ icon, title, item, unitCount }) {
  return (
    <SummaryCard icon={icon} title={title}>
      <p className="mt-3 text-3xl font-bold text-bri-navy">{formatRupiah(item.value)}</p>
      {item.target ? (
        <p className="mt-1 text-xs text-amber-700">
          {formatPercent(getAchievement(item.value, item.target))} dari target RKAP {formatRupiah(item.target)}
        </p>
      ) : (
        <p className="mt-1 text-xs text-slate-500">Target belum tersedia</p>
      )}
      <p className="mt-0.5 text-xs text-slate-500">Jumlah dari {unitCount} unit kerja</p>
    </SummaryCard>
  );
}

function LoanQualityCard({ kol2, npl }) {
  return (
    <SummaryCard icon={Percent} title="Kualitas pinjaman">
      <div className="mt-3 grid grid-cols-2 divide-x divide-slate-200">
        <RiskValue label="KOL2" item={kol2} />
        <RiskValue label="NPL" item={npl} className="pl-4" />
      </div>
      <p className="mt-1 text-xs text-slate-500">
        {kol2.value == null ? "Menunggu data" : "Rasio terhadap Total OS gabungan"}
      </p>
    </SummaryCard>
  );
}

function RiskValue({ label, item, className = "" }) {
  return (
    <div className={className}>
      <p className="text-xs text-slate-500">
        {label} · maks {formatPercentFlexible(item.max)}
      </p>
      <p className={`text-3xl font-bold ${item.value == null ? "text-slate-400" : "text-bri-navy"}`}>
        {item.value == null ? "—" : formatPercent(item.value)}
      </p>
    </div>
  );
}

function CkpnCard({ ckpn, year }) {
  return (
    <SummaryCard icon={ShieldAlert} title="CKPN">
      <p className="mt-3 text-3xl font-bold text-bri-navy">{formatRupiah(ckpn.value, { jtDigits: 1 })}</p>
      <ChangeText
        change={ckpn.change}
        label={formatRupiah(Math.abs(ckpn.change), { jtDigits: 1 })}
        suffix="vs periode sama tahun lalu"
        higherIsBetter={false}
        className="text-sm"
      />
      {year && <p className="mt-1 text-xs text-slate-500">Total sejak 1 Jan {year}</p>}
    </SummaryCard>
  );
}
