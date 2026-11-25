const STYLES = {
  solid: "border-bri-nusantara bg-bri-nusantara text-white",
  soft: "border-bri-nusantara bg-blue-50 text-bri-nusantara",
};

export default function Chip({ active, onClick, variant = "solid", children }) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={`rounded-full border px-3 py-1 text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-bri-nusantara ${
        active ? STYLES[variant] ?? STYLES.solid : "border-slate-300 bg-white text-slate-700 hover:border-slate-400"
      }`}
    >
      {children}
    </button>
  );
}

export function ChipDivider() {
  return <span className="mx-1 h-5 w-px self-center bg-slate-300" aria-hidden="true" />;
}
