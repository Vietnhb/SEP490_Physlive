import type { ComponentProps } from "react";
import SvgPixiScene from "./SvgPixiScene";
import "../styles/simulation.css";
import { reportSimulationRenderFailure, type GeneratedSimulationResult } from "../api/simulationUnderstandingApi";
import type { SceneRun } from "../model/sceneReview";
import type { SolverTimeline } from "../model/svgScene";
import type { BackendFieldMeta } from "../model/sceneModel";

/** A saved simulation exactly as stored (its illustration, timeline, parameters and watched values), or as solved again with other slider values. */
export default function SavedScene({ scene, run, reference, ...player }: Readonly<{ scene: GeneratedSimulationResult; run?: SceneRun | null; /** What the run is compared with; the stored run otherwise, null for no comparison. */ reference?: SolverTimeline | null }
  & Pick<ComponentProps<typeof SvgPixiScene>, "cover" | "coverPlaying" | "onCoverFailed" | "onStill" | "playToTime" | "readoutsTarget" | "chartsTarget">>) {
  const spec = scene.simulationSpec;
  if (!spec.solverTimeline) return null;
  return <SvgPixiScene {...player} program={spec.visualProgram ?? { code: "" }} timeline={run?.solverTimeline ?? spec.solverTimeline} presentation={run?.presentation} reference={run && reference !== null ? reference ?? spec.solverTimeline : undefined}
    parameters={run?.parameters ?? scene.savedParameters ?? Object.fromEntries(scene.parameters.map(parameter => [parameter.name, parameter.value]))}
    parameterInfo={scene.parameters} models={spec.physicsModels}
    fieldMeta={spec.solverFieldMeta as BackendFieldMeta | undefined} observables={spec.observables}
    verificationStatus={(run?.validation ?? scene.validation)?.status ?? "UNKNOWN"}
    onRenderError={message => { void reportSimulationRenderFailure(scene, message, run?.parameters, run?.solverTimeline).catch(error => console.error("Render diagnostics delivery failed", error)); }} />;
}
