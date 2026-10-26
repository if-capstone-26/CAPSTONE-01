import { getSeverity, sortAlerts } from "../utils/severity";

export default function AlertBanner({ alerts, highlighted = false }) {
  if (!alerts.length) return null;

  return (
    <section
      id="ews-alerts"
      tabIndex={-1}
      aria-label="Peringatan dini (EWS)"
      className={`space-y-2 rounded-lg outline-none transition-shadow duration-500 ${
        highlighted ? "ring-4 ring-blue-400/60 ring-offset-4" : ""
      }`}
    >
      {sortAlerts(alerts).map((alert) => {
        const tone = getSeverity(alert.severity);
        const Icon = tone.icon;
        return (
          <div
            key={alert.id}
            className={`flex items-start gap-3 rounded-lg border px-4 py-3 ${tone.box}`}
          >
            <span
              aria-hidden="true"
              className={`mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full ${tone.iconWrap}`}
            >
              <Icon size={16} />
            </span>
            <div className="min-w-0 flex-1">
              <p className={`flex flex-wrap items-center gap-2 text-sm font-semibold ${tone.title}`}>
                <span className={`rounded px-1.5 py-0.5 text-xs font-medium ${tone.badge}`}>
                  {tone.label}
                </span>
                {alert.title}
              </p>
              <p className={`mt-0.5 text-sm ${tone.text}`}>{alert.description}</p>
            </div>
          </div>
        );
      })}
    </section>
  );
}
