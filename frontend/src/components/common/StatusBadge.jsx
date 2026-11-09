import { getStatus } from "../../utils/status";

export default function StatusBadge({ level, size = "md", withIcon = true }) {
  const status = getStatus(level);
  const Icon = status.icon;
  const sizes = size === "sm" ? "gap-1 px-2 py-0.5 text-xs" : "gap-1.5 px-3 py-1 text-sm";
  return (
    <span className={`inline-flex items-center rounded-full font-medium ${sizes} ${status.badge}`}>
      {withIcon && <Icon size={size === "sm" ? 12 : 16} aria-hidden="true" />}
      {status.label}
    </span>
  );
}
