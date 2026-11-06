import { useCallback, useEffect, useEffectEvent, useState } from "react";

export default function useAsync(loader, key) {
  const [result, setResult] = useState({ state: loader ? "loading" : "idle", data: null, error: null });
  const [attempt, setAttempt] = useState(0);
  const enabled = Boolean(loader);
  const runLoader = useEffectEvent(() => loader());

  useEffect(() => {
    if (!enabled) return undefined;
    let cancelled = false;
    runLoader()
      .then((data) => !cancelled && setResult({ state: "ready", data, error: null }))
      .catch((error) => !cancelled && setResult({ state: "error", data: null, error }));
    return () => {
      cancelled = true;
    };
  }, [enabled, key, attempt]);

  const reload = useCallback(() => {
    setResult((current) => ({ ...current, state: "loading", error: null }));
    setAttempt((count) => count + 1);
  }, []);

  return { ...result, reload };
}
