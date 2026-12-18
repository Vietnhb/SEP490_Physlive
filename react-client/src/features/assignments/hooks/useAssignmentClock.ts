import { useEffect, useState } from "react";

/**
 * Keep deadline-derived UI current while an assignment page stays open.
 * The fallback tick also corrects the clock after sleep or browser throttling.
 */
export function useAssignmentClock(deadlines: readonly (string | null | undefined)[] = []) {
  const [now, setNow] = useState(() => Date.now());
  const deadlineKey = deadlines.filter((value): value is string => Boolean(value)).join("|");

  useEffect(() => {
    const current = Date.now();
    const nextDeadline = deadlineKey
      .split("|")
      .map(value => Date.parse(value))
      .filter(value => Number.isFinite(value) && value > current)
      .reduce<number | undefined>((nearest, value) => nearest == null || value < nearest ? value : nearest, undefined);
    const delay = nextDeadline == null
      ? 30_000
      : Math.min(30_000, Math.max(25, nextDeadline - current + 25));
    const timer = globalThis.setTimeout(() => setNow(Date.now()), delay);
    return () => globalThis.clearTimeout(timer);
  }, [deadlineKey, now]);

  useEffect(() => {
    const refresh = () => setNow(Date.now());
    const refreshWhenVisible = () => {
      if (document.visibilityState === "visible") refresh();
    };
    globalThis.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", refreshWhenVisible);
    return () => {
      globalThis.removeEventListener("focus", refresh);
      document.removeEventListener("visibilitychange", refreshWhenVisible);
    };
  }, []);

  // If another state change caused a render, expose the freshest time immediately.
  return Math.max(now, Date.now());
}
