export const MOVE = {
  better: "better",
  worse: "worse",
  same: "same",
};

export function getMove(previous, current, higherIsBetter = true) {
  if (current === previous) return MOVE.same;
  const isUp = current > previous;
  return isUp === higherIsBetter ? MOVE.better : MOVE.worse;
}

export function getChangeMove(change, higherIsBetter = true) {
  if (!change) return MOVE.same;
  return change > 0 === higherIsBetter ? MOVE.better : MOVE.worse;
}

export const MOVE_TEXT = {
  better: "text-green-700",
  worse: "text-red-700",
  same: "text-slate-500",
};

export const MOVE_STROKE = {
  better: "#00a63e",
  worse: "#e7000b",
  same: "#90a1b9",
};
