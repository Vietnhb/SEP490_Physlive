/** Unfinished text kept in this browser, so a reload, a closed tab or a lost connection does not take it away. */
const KEEP_MS = 30 * 86_400_000;

export function readLocal<T>(key: string): T | null {
  try {
    const kept = JSON.parse(localStorage.getItem(key) ?? "null") as { at: number; value: T } | null;
    return kept && Date.now() - kept.at < KEEP_MS ? kept.value : null;
  } catch { return null; }
}

export function writeLocal(key: string, value: unknown) {
  try { localStorage.setItem(key, JSON.stringify({ at: Date.now(), value })); } catch { /* storage is off or full: the text lives for this page only */ }
}

export function clearLocal(key: string) {
  try { localStorage.removeItem(key); } catch { /* nothing was kept */ }
}
