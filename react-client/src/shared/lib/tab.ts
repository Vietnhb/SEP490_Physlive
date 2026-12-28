import { newId } from "../api/client";

/** A reload may start before the page it replaces has let its names go; a name still held after this is another tab's. */
const PATIENCE_MS = 500;
const claims = new Map<string, Promise<string>>();

/** Holds a name for as long as this page is open; false when another tab of this browser holds it. */
export function holdName(name: string): Promise<boolean> {
  if (!navigator.locks) return Promise.resolve(true);
  return new Promise(resolve => {
    navigator.locks.request(name, { signal: AbortSignal.timeout(PATIENCE_MS) }, () => { resolve(true); return new Promise<void>(() => undefined); })
      .catch(() => resolve(false));
  });
}

/** The names open tabs of this browser hold; empty where the browser cannot tell. */
export async function heldNames(): Promise<Set<string>> {
  const held = navigator.locks ? (await navigator.locks.query()).held : undefined;
  return new Set(held?.map(lock => lock.name ?? ""));
}

const kept = (key: string) => { try { return sessionStorage.getItem(key); } catch { return null; } };

async function claim(key: string) {
  const known = kept(key);
  // a duplicated tab starts with a copy of the first one's storage: the name is still the first one's
  if (known && await holdName(known)) return known;
  const name = `${key}.${newId()}`;
  await holdName(name);
  try { sessionStorage.setItem(key, name); } catch { /* storage is off: the name lasts until a reload */ }
  return name;
}

/** This tab's own name under `key`: it stays through reloads, and no other open tab has it. */
export function tabName(key: string): Promise<string> {
  const known = claims.get(key) ?? claim(key);
  claims.set(key, known);
  return known;
}
/** Whether this tab was given its name before. */
export const isNamed = (key: string) => claims.has(key) || kept(key) !== null;
