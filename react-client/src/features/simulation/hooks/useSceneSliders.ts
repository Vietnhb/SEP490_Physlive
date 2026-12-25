import { useEffect, useMemo, useState } from "react";
import { apiMessage } from "../../../shared/lib/apiError";
import type { GeneratedSimulationResult, SimulationParameter } from "../api/simulationUnderstandingApi";
import type { SceneRun, SolveScene } from "../model/sceneReview";

/** The sliders of a stored scene for someone trying it: every change is solved on the server, the stored scene stays as it is. */
export function useSceneSliders(scene: GeneratedSimulationResult, solve: SolveScene) {
  const stored = useMemo(() => scene.savedParameters ?? Object.fromEntries(scene.parameters.map(item => [item.name, item.value])), [scene]);
  // null: untouched, the stored run is shown
  const [moved, setMoved] = useState<Record<string, number> | null>(null);
  const [run, setRun] = useState<SceneRun | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!moved) return;
    const controller = new AbortController();
    const timeout = globalThis.setTimeout(() => {
      void solve(moved, controller.signal).then(result => {
        if (controller.signal.aborted) return;
        setRun({ ...result, parameters: moved }); setError(""); setBusy(false);
      }).catch((cause: unknown) => {
        if (controller.signal.aborted) return;
        setError(apiMessage(cause, "Không tính lại được mô phỏng với thông số này.")); setBusy(false);
      });
    }, 180);
    return () => { globalThis.clearTimeout(timeout); controller.abort(); };
  }, [moved, solve]);

  const update = (parameter: SimulationParameter, value: number) => {
    if (!Number.isFinite(value)) return;
    setBusy(true);
    setMoved(current => ({ ...(current ?? stored), [parameter.name]: value }));
  };
  const reset = () => { setMoved(null); setRun(null); setError(""); setBusy(false); };
  return { values: moved ?? stored, run, busy, error, changed: moved !== null, update, reset };
}
