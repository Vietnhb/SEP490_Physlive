import type { GeneratedSimulationResult, SimulationValidation } from "../api/simulationUnderstandingApi";
import type { SolverTimeline } from "./svgScene";
import type { TeacherPresentation } from "./teacherPresentation";

type SolvedScene = { solverTimeline: SolverTimeline; presentation: TeacherPresentation; validation: SimulationValidation };
/** A stored scene solved again, with the slider values it was solved for. */
export type SceneRun = SolvedScene & { parameters: Record<string, number> };
export type SolveScene = (values: Record<string, number>, signal: AbortSignal) => Promise<SolvedScene>;

/** The parts of a simulation its reviewer goes through before deciding. */
export type ReviewPart = "sliders" | "content" | "formulas" | "checks";
export const reviewParts = (scene: GeneratedSimulationResult): ReviewPart[] =>
  scene.parameters.length ? ["sliders", "content", "formulas", "checks"] : ["content", "formulas", "checks"];
export const reviewPartId = (part: ReviewPart) => `scene-review-${part}`;

/** The given values this scene has a slider for, within its reach; null when they are the stored ones. */
export function valuesOf(scene: GeneratedSimulationResult, given: Record<string, number>): Record<string, number> | null {
  const stored = scene.savedParameters ?? Object.fromEntries(scene.parameters.map(item => [item.name, item.value]));
  const known = scene.parameters.filter(item => Number.isFinite(given[item.name]) && given[item.name] !== stored[item.name]);
  if (!known.length) return null;
  return { ...stored, ...Object.fromEntries(known.map(item => [item.name, Math.min(item.max ?? Infinity, Math.max(item.min ?? -Infinity, given[item.name]))])) };
}
