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
