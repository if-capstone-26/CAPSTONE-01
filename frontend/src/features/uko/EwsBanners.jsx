import { forwardRef } from "react";
import { isActionable, sortByStatus } from "../../utils/status";
import AlertItem from "./AlertItem";

const EwsBanners = forwardRef(function EwsBanners({ alerts, highlighted }, ref) {
  const active = sortByStatus(alerts.filter((alert) => isActionable(alert.level)));
  if (!active.length) return null;
  return (
    <section
      ref={ref}
      id="ews-alerts"
      tabIndex={-1}
      aria-label="Peringatan EWS aktif"
      className={`space-y-2 rounded-xl outline-none transition-shadow duration-300 ${
        highlighted ? "ring-4 ring-bri-cakrawala/60 ring-offset-4 ring-offset-slate-50" : ""
      }`}
    >
      {active.map((alert) => (
        <AlertItem key={alert.id} alert={alert} />
      ))}
    </section>
  );
});

export default EwsBanners;
