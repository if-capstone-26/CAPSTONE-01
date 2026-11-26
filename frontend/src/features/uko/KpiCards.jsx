import { Coins, ShieldAlert, Wallet } from "lucide-react";
import ChangeText from "../../components/common/ChangeText";
import IconTile from "../../components/common/IconTile";
import { formatPercent, formatPercentFlexible, formatRupiah, getAchievement } from "../../utils/format";
import { getStatus, isActionable, sortByStatus } from "../../utils/status";

export default function KpiCards({ kpis, period, hasLoans, selectedMetric, onSelect }) {
  return (
    <div>
      <div className="grid gap-4 md:grid-cols-3">
        <DpkCard kpi={kpis.dpk} period={period} selected={selectedMetric === "dpk"} onSelect={() => onSelect("dpk")} />
        {hasLoans ? (
          <TotalOsCard
            kpi={kpis.totalOs}
            period={period}
            selected={selectedMetric === "loan"}
            onSelect={() => onSelect("loan", "Total")}
            onSelectRisk={(riskId) => onSelect("loan", riskId)}
          />
        ) : (
          <NoLoanCard icon={Coins} title="Total OS" lines={["Tidak ada pinjaman", "Kantor Kas hanya menghimpun dana, jadi tidak ada KOL2 dan NPL."]} />
        )}
        {hasLoans ? (
          <CkpnCard kpi={kpis.ckpn} selected={selectedMetric === "ckpn"} onSelect={() => onSelect("ckpn")} />
        ) : (
          <NoLoanCard icon={ShieldAlert} title="CKPN" lines={["Tidak ada pinjaman, jadi tidak ada cadangan kerugian."]} />
        )}
      </div>
      <p className="mt-2 text-xs text-slate-500">
        {hasLoans
          ? "Klik kartu untuk mengganti metrik pada grafik di bawah"
          : "Kantor Kas tidak menyalurkan pinjaman, jadi grafik hanya menampilkan DPK."}
      </p>
    </div>
  );
}

function SelectableCard({ selected, onSelect, label, children }) {
  return (
    <div
      className={`relative rounded-lg border bg-white p-4 transition-colors ${
        selected ? "border-bri-nusantara ring-1 ring-bri-nusantara" : "border-slate-200 hover:border-slate-300"
      }`}
    >
      <button
        type="button"
        aria-pressed={selected}
        aria-label={`Tampilkan grafik ${label}`}
        onClick={onSelect}
        className="absolute inset-0 rounded-lg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-bri-nusantara"
      />
      <div className="pointer-events-none relative">{children}</div>
    </div>
  );
}

function CardTitle({ icon, title }) {
  return (
    <div className="flex items-center gap-2">
      <IconTile icon={icon} />
      <span className="text-sm font-medium text-slate-800">{title}</span>
    </div>
  );
}

function CardValue({ children, muted = false }) {
  return <p className={`mt-3 text-3xl font-bold ${muted ? "text-slate-400" : "text-bri-navy"}`}>{children}</p>;
}

function AchievementNote({ value, target, status }) {
  if (!target) return <p className="mt-1 text-xs text-slate-500">Target belum tersedia</p>;
  return (
    <p className={`mt-1 text-xs ${getStatus(status).text}`}>
      {formatPercent(getAchievement(value, target))} dari target RKAP {formatRupiah(target)}
    </p>
  );
}

function PeriodChange({ value, change, period }) {
  return (
    <>
      <CardValue>{formatRupiah(value)}</CardValue>
      {period.positionLabel && <p className="text-xs text-slate-500">{period.positionLabel}</p>}
      <ChangeText change={change} label={formatPercentFlexible(Math.abs(change))} suffix={period.compareLabel} className="text-sm" />
    </>
  );
}

function DpkCard({ kpi, period, selected, onSelect }) {
  const value = kpi.value[period.id];
  return (
    <SelectableCard selected={selected} onSelect={onSelect} label="DPK">
      <CardTitle icon={Wallet} title="DPK" />
      <PeriodChange value={value} change={kpi.change[period.id]} period={period} />
      <AchievementNote value={value} target={kpi.target} status={kpi.status} />
    </SelectableCard>
  );
}

function TotalOsCard({ kpi, period, selected, onSelect, onSelectRisk }) {
  const value = kpi.value[period.id];
  const risks = sortByStatus(kpi.risks, (risk) => risk.status);
  return (
    <SelectableCard selected={selected} onSelect={onSelect} label="Total OS">
      <CardTitle icon={Coins} title="Total OS" />
      <PeriodChange value={value} change={kpi.change[period.id]} period={period} />
      <AchievementNote value={value} target={kpi.target} status={kpi.status} />
      <p className="mt-2 flex flex-wrap items-center gap-x-1 text-xs">
        {risks.map((risk, index) => (
          <RiskText key={risk.id} risk={risk} separator={index > 0} />
        ))}
        <button
          type="button"
          onClick={() => onSelectRisk(risks[0].id)}
          className="pointer-events-auto relative z-10 ml-1 font-medium text-bri-nusantara hover:underline focus-visible:outline-2 focus-visible:outline-bri-nusantara"
        >
          Lihat grafik
        </button>
      </p>
    </SelectableCard>
  );
}

function RiskText({ risk, separator }) {
  const status = getStatus(risk.status);
  const problem = isActionable(risk.status);
  const Icon = status.icon;
  return (
    <span className={`inline-flex items-center gap-1 ${status.text} ${problem ? "font-medium" : ""}`}>
      {separator && <span className="text-slate-400">·</span>}
      {problem && <Icon size={12} aria-hidden="true" />}
      {risk.id} {risk.value == null ? "menunggu data" : formatPercentFlexible(risk.value)} (maks {formatPercentFlexible(risk.max)})
    </span>
  );
}

function CkpnCard({ kpi, selected, onSelect }) {
  return (
    <SelectableCard selected={selected} onSelect={onSelect} label="CKPN">
      <CardTitle icon={ShieldAlert} title="CKPN" />
      <CardValue>{formatRupiah(kpi.value, { jtDigits: 1 })}</CardValue>
      <ChangeText
        change={kpi.change}
        label={formatRupiah(Math.abs(kpi.change), { jtDigits: 1 })}
        suffix={kpi.compareLabel}
        higherIsBetter={false}
        className="text-sm"
      />
      <p className="mt-1 text-xs text-slate-500">{kpi.sinceLabel}</p>
    </SelectableCard>
  );
}

function NoLoanCard({ icon, title, lines }) {
  return (
    <div className="rounded-lg border border-slate-200 bg-white p-4">
      <CardTitle icon={icon} title={title} />
      <CardValue muted>—</CardValue>
      {lines.map((line) => (
        <p key={line} className="mt-1 text-xs text-slate-500">
          {line}
        </p>
      ))}
    </div>
  );
}
