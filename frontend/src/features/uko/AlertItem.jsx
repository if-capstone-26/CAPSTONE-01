import { getStatus } from "../../utils/status";

export default function AlertItem({ alert, variant = "banner", as: Tag = "div" }) {
  const status = getStatus(alert.level);
  const Icon = status.icon;

  if (variant === "compact") {
    return (
      <Tag className={`flex items-start gap-3 rounded-lg border px-3 py-2.5 ${status.banner}`}>
        <Icon size={18} className={`mt-0.5 shrink-0 ${status.bannerTitle}`} aria-hidden="true" />
        <div className="min-w-0">
          <p className={`text-sm font-semibold ${status.bannerTitle}`}>
            <span className="sr-only">{status.label}: </span>
            {alert.title}
          </p>
          <p className={`text-sm ${status.bannerText}`}>{alert.description}</p>
        </div>
        <span className={`ml-auto shrink-0 rounded px-1.5 py-0.5 text-xs font-medium ${status.badge}`} aria-hidden="true">
          {status.label}
        </span>
      </Tag>
    );
  }

  return (
    <Tag className={`flex items-start gap-3 rounded-lg border px-4 py-3 ${status.banner}`}>
      <span className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full ${status.iconWrap}`} aria-hidden="true">
        <Icon size={16} />
      </span>
      <div className="min-w-0">
        <p className={`flex flex-wrap items-center gap-2 text-sm font-semibold ${status.bannerTitle}`}>
          <span className={`rounded px-1.5 py-0.5 text-xs font-medium ${status.badge}`}>{status.label}</span>
          {alert.title}
        </p>
        <p className={`text-sm ${status.bannerText}`}>{alert.description}</p>
      </div>
    </Tag>
  );
}
