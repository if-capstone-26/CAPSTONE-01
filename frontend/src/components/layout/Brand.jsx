import logoBri from "../../assets/logo-bri.png";

export default function Brand() {
  return (
    <div className="flex items-center gap-4">
      <img src={logoBri} alt="BRI" className="h-8 w-auto brightness-0 invert" />
      <span className="h-5 w-px bg-white/40" aria-hidden="true" />
      <span className="text-sm font-medium">Monitoring Kinerja UKO</span>
    </div>
  );
}
