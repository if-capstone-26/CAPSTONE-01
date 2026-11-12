import { ArrowLeft, Info } from "lucide-react";

const MESSAGES = {
  forbidden: (areaName) => ({
    title: "Anda tidak memiliki akses ke unit kerja ini",
    body: `Unit kerja ini berada di luar ${areaName}. Pimpinan Area hanya dapat melihat unit kerja di wilayahnya sendiri.`,
  }),
  missing: () => ({
    title: "Data dashboard unit ini belum tersedia",
    body: "Data unit kerja ini belum dapat ditampilkan. Coba lagi setelah data diperbarui.",
  }),
};

export default function UnitUnavailable({ reason, areaName, onBack }) {
  const message = MESSAGES[reason](areaName);
  return (
    <div className="flex flex-col items-center gap-2 rounded-lg border border-dashed border-slate-300 bg-white px-4 py-10 text-center">
      <Info size={22} className="text-slate-500" aria-hidden="true" />
      <h1 className="text-base font-semibold text-bri-navy">{message.title}</h1>
      <p className="text-sm text-slate-600">{message.body}</p>
      <button
        type="button"
        onClick={onBack}
        className="mt-2 inline-flex items-center gap-1.5 rounded-lg bg-bri-nusantara px-4 py-2 text-sm font-medium text-white hover:bg-bri-navy focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-bri-nusantara"
      >
        <ArrowLeft size={16} aria-hidden="true" />
        Kembali ke {areaName}
      </button>
    </div>
  );
}
