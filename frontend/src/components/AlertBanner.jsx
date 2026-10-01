const severityClasses = {
  critical: {
    box: "border-orange-200 bg-orange-50",
    icon: "bg-red-600",
    title: "text-red-700",
    text: "text-orange-800",
  },
  warning: {
    box: "border-amber-200 bg-amber-50",
    icon: "bg-amber-500",
    title: "text-amber-800",
    text: "text-amber-800",
  },
  info: {
    box: "border-blue-200 bg-blue-50",
    icon: "bg-blue-600",
    title: "text-blue-800",
    text: "text-blue-800",
  },
};

export default function AlertBanner({ alerts }) {
  if (!alerts.length) return null;

  return (
    <div className="space-y-2">
      {alerts.map((alert) => {
        const tone = severityClasses[alert.severity] ?? severityClasses.warning;
        return (
          <div
            key={alert.id}
            className={`flex items-start gap-3 rounded-lg border px-4 py-3 ${tone.box}`}
          >
            <span
              aria-hidden="true"
              className={`mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-sm font-bold text-white ${tone.icon}`}
            >
              !
            </span>
            <div>
              <p className={`text-sm font-semibold ${tone.title}`}>{alert.title}</p>
              <p className={`text-sm ${tone.text}`}>{alert.description}</p>
            </div>
          </div>
        );
      })}
    </div>
  );
}