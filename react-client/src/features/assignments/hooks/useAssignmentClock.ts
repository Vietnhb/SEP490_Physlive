import { useEffect, useState } from "react";
import { onClockCorrected, serverNow } from "../../../shared/lib/serverClock";

/** The server decides about a deadline; the page follows a moment later so it never closes work still accepted. */
const AFTER_DEADLINE_MS = 1_000;

/**
 * Now by the server's clock, kept current while an assignment page stays open.
 * The fallback tick also corrects the clock after sleep or browser throttling.
 */
export function useAssignmentClock(deadlines: readonly (string | null | undefined)[] = []) {
  const [now, setNow] = useState(serverNow);
  const deadlineKey = deadlines.filter((value): value is string => Boolean(value)).join("|");

  useEffect(() => {
    const current = serverNow();
    const nextDeadline = deadlineKey
      .split("|")
      .map(value => Date.parse(value))
      .filter(value => Number.isFinite(value) && value > current)
      .reduce<number | undefined>((nearest, value) => nearest == null || value < nearest ? value : nearest, undefined);
    const delay = nextDeadline == null
      ? 30_000
      : Math.min(30_000, Math.max(25, nextDeadline - current + AFTER_DEADLINE_MS));
    const timer = globalThis.setTimeout(() => setNow(serverNow()), delay);
    return () => globalThis.clearTimeout(timer);
  }, [deadlineKey, now]);

  useEffect(() => {
    const refresh = () => setNow(serverNow());
    const refreshWhenVisible = () => {
      if (document.visibilityState === "visible") refresh();
    };
    const stopListening = onClockCorrected(refresh);
    globalThis.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", refreshWhenVisible);
    return () => {
      stopListening();
      globalThis.removeEventListener("focus", refresh);
      document.removeEventListener("visibilitychange", refreshWhenVisible);
    };
  }, []);

  return now;
}
