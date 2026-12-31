import { apiKey, queryClient, sessionScope } from "../../../shared/api/queryClient";
import { useEffect, useRef, useState } from "react";
import { openSharedGeneratedSimulation, type GeneratedSimulationResult } from "../../simulation/api/simulationUnderstandingApi";
import SavedScene from "../../simulation/components/SavedScene";
import { physicsKind } from "../model/physicsTopic";
import { PhysicsPoster } from "./PhysicsPoster";
import "../styles/simulation-thumb.css";

type Preview = { scene: GeneratedSimulationResult | null };

const MAX_PARALLEL = 2;
/** Each live scene draws in a graphics context of its own and a browser keeps 16 at most; a phone has memory for fewer. */
const maxLive = () => globalThis.matchMedia?.("(min-width: 900px)").matches ? 12 : 6;

let running = 0;
const waiting: (() => void)[] = [];
const slot = () => new Promise<void>(resolve => { if (running < MAX_PARALLEL) { running += 1; resolve(); } else waiting.push(resolve); });
const release = () => { const next = waiting.shift(); if (next) next(); else running -= 1; };

let live = 0;
/** Cards on screen that found every scene taken; the first gets the next one given up. */
const queued = new Set<() => void>();
/** Takes a scene now or when one is free; the answer gives it back, or leaves the queue. */
function takeScene(onTaken: () => void) {
  let held = false;
  const take = () => { queued.delete(take); held = true; live += 1; onTaken(); };
  if (live < maxLive()) take(); else queued.add(take);
  return () => {
    queued.delete(take);
    if (!held) return;
    held = false; live -= 1;
    const [next] = queued;
    next?.();
  };
}

function load(simulationId: string) {
  const previews = queryClient.getQueryCache().findAll({ predicate: query => String(query.queryKey[2]).endsWith("/preview") });
  if (previews.length > 60) previews.filter(query => query.getObserversCount() === 0)
    .sort((a, b) => a.state.dataUpdatedAt - b.state.dataUpdatedAt).slice(0, previews.length - 60)
    .forEach(query => queryClient.removeQueries({ queryKey: query.queryKey, exact: true }));
  const scope = sessionScope();
  return queryClient.query({ queryKey: apiKey(`/simulations/${simulationId}/preview`), staleTime: 60_000,
    queryFn: async ({ signal }): Promise<Preview> => { await slot(); try {
      if (signal.aborted || scope !== sessionScope()) return { scene: null };
      const scene = await openSharedGeneratedSimulation(simulationId).catch(() => null);
      return { scene: scene?.simulationSpec?.solverTimeline ? scene : null };
    } finally { release(); } } });
}

/**
 * Card cover showing the shared simulation itself. While the card is on screen it mounts the author's real scene
 * (resting on the first frame, playing on hover); a card that scrolls away gives its scene up to the next one. A card
 * without a scene shows a drawing of its phenomenon, so every cover is a picture.
 */
export default function SimulationThumb({ simulationId, about }: Readonly<{ simulationId: string; /** Title, lesson, chapter…: what tells the phenomenon. */ about: readonly (string | undefined)[] }>) {
  const host = useRef<HTMLDivElement>(null);
  const [state, setState] = useState<{ id: string; preview: Preview } | null>(null);
  /* without an IntersectionObserver every card counts as on screen */
  const [visible, setVisible] = useState(() => typeof IntersectionObserver === "undefined");
  const [hover, setHover] = useState(false);
  const [hasScene, setHasScene] = useState(false);
  /** The live scene could not be drawn (for example the tab was in the background). */
  const [failedId, setFailedId] = useState("");

  useEffect(() => {
    const element = host.current;
    if (!element) return;
    if (typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(entries => setVisible(entries.some(entry => entry.isIntersecting)), { rootMargin: "120px" });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!visible) return;
    let active = true;
    void load(simulationId).then(preview => { if (active) setState({ id: simulationId, preview }); });
    return () => { active = false; };
  }, [visible, simulationId]);

  const preview = state?.id === simulationId ? state.preview : null;
  const scene = preview?.scene ?? null;
  useEffect(() => {
    if (!visible || !scene || failedId === simulationId) return;
    let active = true;
    // announced once it is taken, not while the effect is still running
    const giveBack = takeScene(() => queueMicrotask(() => { if (active) setHasScene(true); }));
    return () => { active = false; giveBack(); setHasScene(false); };
  }, [visible, scene, failedId, simulationId]);

  const renderCover = () => {
    if (!preview) return <span className="simulation-thumb__skeleton" aria-hidden="true" />;
    if (hasScene && scene) return <SavedScene scene={scene} cover coverPlaying={hover} onCoverFailed={() => setFailedId(simulationId)} />;
    return <PhysicsPoster kind={physicsKind(...about)} />;
  };
  return <div ref={host} className="simulation-thumb" onPointerEnter={() => setHover(true)} onPointerLeave={() => setHover(false)}>
    {renderCover()}
  </div>;
}
