import { useSyncExternalStore } from "react";

const query = "(max-width: 640px)";
const subscribe = (changed: () => void) => {
  const media = globalThis.matchMedia(query);
  media.addEventListener("change", changed);
  return () => media.removeEventListener("change", changed);
};

/** A phone in the hand: a chart is drawn narrower there, or its labels shrink with it until nobody can read them. */
export const useNarrowScreen = () => useSyncExternalStore(subscribe, () => globalThis.matchMedia(query).matches);
