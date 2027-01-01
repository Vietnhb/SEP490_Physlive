import { useCallback, useSyncExternalStore } from "react";

/** Whether the window matches a CSS media query now; it follows the window as it changes. */
export function useMediaQuery(query: string) {
  const subscribe = useCallback((changed: () => void) => {
    const list = globalThis.matchMedia?.(query);
    list?.addEventListener("change", changed);
    return () => list?.removeEventListener("change", changed);
  }, [query]);
  return useSyncExternalStore(subscribe, () => globalThis.matchMedia?.(query).matches ?? false, () => false);
}
