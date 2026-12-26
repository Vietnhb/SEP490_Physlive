/** How far this computer's clock is from the server's, read from the answers it gets anyway. */
let ahead = 0;
const listeners = new Set<() => void>();

/** `date` is the answer's own "Date" header; it counts whole seconds, so a gap of a few seconds is only delay. */
export function noteServerDate(date: unknown) {
  const at = typeof date === "string" ? Date.parse(date) : Number.NaN;
  if (!Number.isFinite(at)) return;
  const gap = Date.now() - (at + 500);
  const next = Math.abs(gap) < 5_000 ? 0 : gap;
  const moved = Math.abs(next - ahead) > 5_000;
  ahead = next;
  if (moved) listeners.forEach(listener => listener());
}

/** Now by the server's clock: the one that decides whether a deadline has passed. */
export const serverNow = () => Date.now() - ahead;

/** Told when this computer's clock turns out to be wrong, or right again. */
export function onClockCorrected(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}
