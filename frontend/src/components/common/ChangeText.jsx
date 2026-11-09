import { ArrowDown, ArrowUp } from "lucide-react";
import { MOVE, MOVE_TEXT, getChangeMove } from "../../utils/trend";

export default function ChangeText({ change, label, suffix, higherIsBetter = true, className = "" }) {
  const move = getChangeMove(change, higherIsBetter);
  const Icon = change > 0 ? ArrowUp : ArrowDown;
  return (
    <span className={`inline-flex flex-wrap items-center gap-x-1 ${className}`}>
      <span className={`inline-flex items-center gap-1 font-medium ${MOVE_TEXT[move]}`}>
        {move !== MOVE.same && <Icon size={14} aria-hidden="true" />}
        <span className="sr-only">{change > 0 ? "Naik" : change < 0 ? "Turun" : "Tetap"}</span>
        {label}
      </span>
      {suffix && <span className="text-slate-500">{suffix}</span>}
    </span>
  );
}
