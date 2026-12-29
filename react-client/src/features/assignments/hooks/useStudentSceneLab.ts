import { useCallback, useEffect, useMemo, useState } from "react";
import { computeAssignedSimulation } from "../api/assignmentApi";
import { apiMessage } from "../../../shared/lib/apiError";
import type { GeneratedSimulationResult, SimulationParameter, SimulationValidation } from "../../simulation/api/simulationUnderstandingApi";
import type { SolverTimeline } from "../../simulation/model/svgScene";
import type { TeacherPresentation } from "../../simulation/model/teacherPresentation";

type Run = { timeline: SolverTimeline; presentation: TeacherPresentation; validation: SimulationValidation };

/** The values a saved scene was stored with: its saved slider positions, else each parameter's own value. */
function storedValues(scene: GeneratedSimulationResult | null): Record<string, number> {
  if (!scene) return {};
  return scene.savedParameters ?? Object.fromEntries(scene.parameters.map(parameter => [parameter.name, parameter.value]));
}

/**
 * The sliders of an assigned simulation for the student, like the teacher's: each change solves the same stored
 * plan again on the server (debounced, the previous request cancelled) and the scene replays the new motion.
 * A measurement keeps the stored values, so the answer the teacher grades against still holds.
 */
export function useStudentSceneLab(assignmentId: string, scene: GeneratedSimulationResult | null, locked: boolean, personal?: Record<string, number>) {
  // the student's own version starts from their numbers and is solved once on opening, even when it is locked
  const personalKey = personal ? JSON.stringify(personal) : "";
  const own = Boolean(personalKey);
  const initial = useMemo(() => ({ ...storedValues(scene), ...(personalKey ? JSON.parse(personalKey) as Record<string, number> : {}) }), [scene, personalKey]);
  const [values, setValues] = useState(initial);
  const [run, setRun] = useState<Run | null>(null);
  /** The run of the student's own version before a slider moved: what later runs are compared with. */
  const [ownRun, setOwnRun] = useState<SolverTimeline | null>(null);
  const [recomputing, setRecomputing] = useState(own);
  const [error, setError] = useState("");
  const [adjusted, setAdjusted] = useState(own);
  const [shownScene, setShownScene] = useState(scene);
  // a newly opened assignment starts from its stored run, not the previous one's sliders
  const [shownKey, setShownKey] = useState(personalKey);
  if (shownScene !== scene || shownKey !== personalKey) {
    setShownScene(scene);
    setShownKey(personalKey);
    setValues(initial);
    setRun(null);
    setOwnRun(null);
    setError("");
    setRecomputing(own);
    setAdjusted(own);
  }

  useEffect(() => {
    if (!scene || !adjusted || (locked && !own)) return;
    const controller = new AbortController();
    const timeout = globalThis.setTimeout(() => {
      void computeAssignedSimulation(assignmentId, values, controller.signal).then(result => {
        if (controller.signal.aborted) return;
        setRun({ timeline: result.solverTimeline, presentation: result.presentation, validation: result.validation });
        if (own && values === initial) setOwnRun(result.solverTimeline);
        setError("");
        setRecomputing(false);
      }).catch((cause: unknown) => {
        if (controller.signal.aborted) return;
        setError(apiMessage(cause, "Không tính lại được mô phỏng với thông số này."));
        setRecomputing(false);
      });
    }, 100);
    return () => { globalThis.clearTimeout(timeout); controller.abort(); };
  }, [assignmentId, scene, values, locked, adjusted, own, initial]);

  const update = useCallback((parameter: SimulationParameter, value: number) => {
    if (locked || !Number.isFinite(value)) return;
    setAdjusted(true);
    setRecomputing(true);
    setValues(current => ({ ...current, [parameter.name]: value }));
  }, [locked]);

  const reset = useCallback(() => {
    // the student's own run is solved again only when the sliders moved away from it
    const moved = Object.keys(initial).some(key => initial[key] !== values[key]);
    setAdjusted(own);
    setValues(initial);
    if (!own) setRun(null);
    setError("");
    setRecomputing(own && moved);
  }, [initial, own, values]);

  const changed = Object.keys(initial).some(key => initial[key] !== values[key]);
  // undefined: compare with the stored run; null: nothing was moved, or the own run is not there yet
  const reference = changed ? (own ? ownRun : undefined) : null;
  return { values, run, recomputing, error, update, reset, changed, reference };
}
