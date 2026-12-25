import type { ComponentProps } from "react";
import SvgPixiScene from "./SvgPixiScene";
import "../styles/simulation.css";
import { reportSimulationRenderFailure, type GeneratedSimulationResult } from "../api/simulationUnderstandingApi";
import type { SceneRun } from "../model/sceneReview";
import type { BackendFieldMeta } from "../model/sceneModel";

/** A saved simulation exactly as stored (its illustration, timeline, parameters and watched values), or as solved again with other slider values. */
export default function SavedScene({ scene, run, ...player }: Readonly<{ scene: GeneratedSimulationResult; run?: SceneRun | null }
  & Pick<ComponentProps<typeof SvgPixiScene>, "cover" | "coverPlaying" | "onCoverFailed" | "playToTime" | "readoutsTarget" | "chartsTarget">>) {
  const spec = scene.simulationSpec;
  if (!spec.solverTimeline) return null;
  return <SvgPixiScene {...player} program={spec.visualProgram ?? { code: "" }} timeline={run?.solverTimeline ?? spec.solverTimeline} presentation={run?.presentation}
    parameters={run?.parameters ?? scene.savedParameters ?? Object.fromEntries(scene.parameters.map(parameter => [parameter.name, parameter.value]))}
    parameterInfo={scene.parameters} models={spec.physicsModels}
    fieldMeta={spec.solverFieldMeta as BackendFieldMeta | undefined} observables={spec.observables}
    verificationStatus={(run?.validation ?? scene.validation)?.status ?? "UNKNOWN"}
    onRenderError={message => { void reportSimulationRenderFailure(scene, message, run?.parameters, run?.solverTimeline).catch(error => console.error("Render diagnostics delivery failed", error)); }} />;
}
