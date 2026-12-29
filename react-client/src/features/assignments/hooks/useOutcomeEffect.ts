import { useEffect, useMemo, useState } from "react";
import type { Simulation } from "../../../shared/types/physlive";
import { openGeneratedSimulation, recomputeSimulation } from "../../simulation/api/simulationUnderstandingApi";
import { hasSolvedScene, solvedEnd } from "../model/measurableSeries";
import { sceneParameters } from "../model/personalVersions";

/**
 * Which quantities read something else at the end of the run once the parameter under study is moved, found by solving
 * the simulation once with the parameter at the far end of its range. Undefined while unknown.
 */
export function useOutcomeEffect(simulation: Simulation | null, parameterKey: string, wanted: boolean): ReadonlySet<string> | undefined {
  const question = wanted && simulation && hasSolvedScene(simulation) && parameterKey ? `${simulation.simulationId}|${parameterKey}` : "";
  const parameter = useMemo(() => sceneParameters(simulation).find(item => item.name === parameterKey), [simulation, parameterKey]);
  const [found, setFound] = useState<{ question: string; changed: ReadonlySet<string> }>();
  useEffect(() => {
    if (!question || !simulation || !parameter) return;
    const controller = new AbortController();
    const far = parameter.max - parameter.start >= parameter.start - parameter.min ? parameter.max : parameter.min;
    const look = async () => {
      const scene = await openGeneratedSimulation(simulation.simulationId);
      const values = { ...(scene.savedParameters ?? Object.fromEntries(scene.parameters.map(item => [item.name, item.value]))), [parameter.name]: far };
      const moved = (await recomputeSimulation(scene, values, controller.signal)).solverTimeline.frames.at(-1)?.values ?? {};
      if (controller.signal.aborted) return;
      const before = solvedEnd(simulation);
      setFound({ question, changed: new Set(Object.keys(moved).filter(key => Math.abs(moved[key] - (before[key] ?? 0)) > 1e-3 * Math.max(Math.abs(moved[key]), Math.abs(before[key] ?? 0), 1e-9))) });
    };
    // only advice depends on it: without an answer the form works as it does without this look
    look().catch((cause: unknown) => { if (!controller.signal.aborted) console.warn("The effect of the parameter could not be looked up", cause); });
    return () => controller.abort();
  }, [question, simulation, parameter]);
  return found && found.question === question ? found.changed : undefined;
}
