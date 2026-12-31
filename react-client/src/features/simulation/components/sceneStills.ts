import { createElement } from "react";
import { createRoot } from "react-dom/client";
import { sessionScope } from "../../../shared/api/queryClient";
import type { GeneratedSimulationResult } from "../api/simulationUnderstandingApi";
import type { SceneRun } from "../model/sceneReview";
import SavedScene from "./SavedScene";

/** A simulation to be pictured: the same key is the same picture. */
export type StillSource = Readonly<{ key: string; load: () => Promise<{ scene: GeneratedSimulationResult; run?: SceneRun | null } | null> }>;

/** The studio's size on the page; the scene inside is laid out at two and a half times this. */
const SIZE = { width: 384, height: 216 };
const MAX_AT_ONCE = 2;
const TIMEOUT_MS = 20_000;

let drawing = 0;
const waiting: (() => void)[] = [];
const turn = () => new Promise<void>(resolve => { if (drawing < MAX_AT_ONCE) { drawing += 1; resolve(); } else waiting.push(resolve); });
const done = () => { const next = waiting.shift(); if (next) next(); else drawing -= 1; };

/** Draws the scene once, out of sight, and keeps only its picture: a page can show any number of them. */
function picture(scene: GeneratedSimulationResult, run?: SceneRun | null) {
  return new Promise<Blob | null>(resolve => {
    const studio = document.createElement("div");
    studio.setAttribute("aria-hidden", "true");
    // inside the window, for a browser stops drawing what is outside it
    studio.style.cssText = `position:fixed;left:0;bottom:0;width:${SIZE.width}px;height:${SIZE.height}px;opacity:0;pointer-events:none;z-index:-1`;
    document.body.append(studio);
    const root = createRoot(studio);
    const finish = (blob: Blob | null) => {
      clearTimeout(timer);
      resolve(blob);
      setTimeout(() => { root.unmount(); studio.remove(); });
    };
    const timer = setTimeout(finish, TIMEOUT_MS, null);
    root.render(createElement(SavedScene, { scene, run, cover: true, onStill: finish, onCoverFailed: () => finish(null) }));
  });
}

const stills = new Map<string, Promise<string | null>>();
globalThis.addEventListener?.("physlive:session-reset", () => {
  for (const still of stills.values()) void still.then(url => { if (url) URL.revokeObjectURL(url); });
  stills.clear();
});

/** The address of the simulation's picture, or null when it cannot be opened or drawn (asked for again next time). */
export function stillOf(source: StillSource, theme: string) {
  const key = `${sessionScope()}|${theme}|${source.key}`;
  const known = stills.get(key);
  if (known) return known;
  const still = (async () => {
    await turn();
    try {
      const loaded = await source.load();
      const blob = loaded && await picture(loaded.scene, loaded.run);
      return blob && URL.createObjectURL(blob);
    } catch { return null; } finally { done(); }
  })();
  stills.set(key, still);
  void still.then(url => { if (!url && stills.get(key) === still) stills.delete(key); });
  return still;
}
