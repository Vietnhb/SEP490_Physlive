import axiosClient from "../../../shared/api/client";
import type { JobHeaders } from "../../../shared/api/longJob";
import type { SolverTimeline, PixiVisualProgram } from "../model/svgScene";
import type { TeacherPresentation } from "../model/teacherPresentation";
import type { SolveScene } from "../model/sceneReview";
import type { LibraryItem } from "../../../shared/types/physlive";

export type SimulationSourceMode = "TEXT" | "LATEX" | "IMAGE";
export type RecognitionResult = {
  sessionId: string; stage: "RECOGNITION" | "RECOGNITION_FAILED";
  recognizedText: string; displayText: string; sourceMode: SimulationSourceMode;
  confidence: number | null; message?: string;
};
export type SimulationParameter = {
  name: string; label?: string; value: number; unit?: string; min?: number; max?: number; step?: number;
};
/** Which value feeds each input of the law (built by the backend from the signed plan). */
export type SimulationFormulaBinding = {
  quantity: string; label: string; unit: string; source: "PARAMETER" | "FIXED" | "DEFAULT" | "OUTPUT";
  parameter?: string; parameterLabel?: string; value?: number | null;
  /** source OUTPUT: the result of another participant's law feeds this input. */
  participant?: string; participantLabel?: string; output?: string; outputLabel?: string;
};
type SimulationFormula = {
  modelId: string; label?: string; capabilityId: string; canonical: string[]; derived?: string[]; assumptions?: string[];
  bindings?: SimulationFormulaBinding[];
};
type SimulationSpec = {
  durationSeconds: number; durationParameter?: string; parameters: SimulationParameter[];
  physicsCoverage: "COMPLETE" | "PARTIAL" | "NONE";
  /** The physics written for this description: its objects and the quantities the backend computes and checks. */
  objects?: Array<{ id: string; label?: string; count?: number }>;
  model?: { constants?: unknown[]; quantities: Array<{ id: string; label?: string; unit?: string; role?: string; of?: string }>;
    until?: unknown; duration?: unknown; assumptions?: string[] };
  /** Derived by the backend from the model for the page (one entry per object); plans saved earlier bind library laws here. */
  physicsModels: Array<{ id: string; label?: string; capabilityId: string; inputs: Record<string, string | number>;
    /** Stages: the participant whose end starts this one, and the condition that ends this one. */
    after?: string; until?: { field: string; direction: "rising" | "falling"; value: number | string } }>;
  /** Further topics whose laws the signed plan uses (set by the backend). */
  relatedSchemas?: Array<{ schemaId: string; schemaVersion: string; topic?: string }>;
  requiredObjects?: Array<{ count?: number; label?: string; shape?: string }>;
  /** The values the learner watches: a participant output, the object it belongs to and its name in the user's words. */
  observables?: Array<{ field: string; object?: string; label?: string }>;
  runtimeKind?: string; visualProgram?: PixiVisualProgram; solverTimeline?: SolverTimeline;
  [key: string]: unknown;
};
export type IntentResult = {
  sessionId: string; stage: "CLARIFY" | "EXPLAIN" | "UNSUPPORTED";
  description: string; schemaId: string; schemaVersion: string; planSignature?: string;
  question?: string; choices?: string[]; explanation?: string; defaults?: string[]; message?: string;
  simulationSpec?: SimulationSpec; formulas?: SimulationFormula[]; validation?: SimulationValidation;
};
export type SimulationValidation = {
  status: "PENDING" | "FLAGGED" | "PAUSED" | "UNVERIFIED" | "UNDERSTOOD"
    | "NEEDS_CLARIFICATION" | "VERIFIED_BY_LAWS" | "VERIFIED_PARTLY" | "ILLUSTRATIVE"
    | "VERIFIED_ANALYTICAL" | "VERIFIED_NUMERICAL" | "ASSUMPTION_REVIEW" | "VISUAL_ONLY_UNVERIFIED" | "UNSUPPORTED";
  flags: string[]; metrics?: Record<string, number>;
  /** Every curriculum law that applied to the run, and whether it held. */
  lawChecks?: Array<{
    law: string; title: string; curriculum?: string; status: "PASSED" | "FAILED" | "AMBIGUOUS"; scope?: Record<string, string>;
    /** The relation tested ("equal": both sides agree, "atMost": the left never exceeds the right), as an expression tree. */
    relationKind?: "equal" | "atMost"; relation?: import("../model/lawFormula").LawNode[];
    /** What each letter of the relation stood for in this run. */
    symbols?: Record<string, import("../model/lawFormula").LawSymbol[]>;
    /** Instants at which both sides were computed, the worst gap between them (share of their size), and the gap allowed. */
    samples?: number; relativeDeviation?: number; tolerance?: number; message?: string;
  }>;
  /** Ids of the model's quantities that no law checked. */
  uncheckedQuantities?: string[];
  /** Quantities no law speaks of that the run itself confirms (another name, a sum, an instant, a value reached), each with how. */
  derivedQuantities?: Array<{ id: string; how: string }>;
  executionMethod?: string; solverMethod?: string; verificationMethod?: string; verificationScope?: string;
  formulaSource?: string; capabilityId?: string; topicVersion?: string; solverVersion?: string;
  referenceSolverVersion?: string; absoluteError?: number | null; relativeError?: number | null;
  convergenceEvidence?: string[]; invariantResults?: Record<string, boolean>; assumptions?: string[];
  benchmarkSummary?: string | null;
};
export type GeneratedSimulationResult = {
  presentation?: TeacherPresentation;
  savedParameters?: Record<string, number>;
  formulas?: SimulationFormula[];
  explanation?: string;
  sessionId: string; stage: "SIMULATION"; code?: string; schemaId: string; schemaVersion: string;
  description: string; planSignature: string;
  parameters: SimulationParameter[]; validation: SimulationValidation; simulationSpec: SimulationSpec;
};
/** True when a stored run carries the scene its author built (illustration and solver timeline). */
export function hasSavedScene(value: unknown): value is GeneratedSimulationResult {
  const spec = (value as GeneratedSimulationResult | null | undefined)?.simulationSpec;
  return Boolean(spec?.visualProgram && spec.solverTimeline);
}
export const saveGeneratedSimulation = (simulation: GeneratedSimulationResult, parameters: Record<string, number>,
  title: string, folderId: string, lessonId: string) =>
  axiosClient.post<LibraryItem>("/simulation/saved", { simulation: withoutRun(simulation), parameters, title, folderId, lessonId }).then(r => r.data);

export const openGeneratedSimulation = (id: string) =>
  axiosClient.get<GeneratedSimulationResult>(`/simulation/saved/${id}`).then(r => r.data);
/** A shared simulation as its author built it; rejects for older saves that have no stored scene. */
export const openSharedGeneratedSimulation = (id: string) =>
  axiosClient.get<GeneratedSimulationResult>(`/simulations/shared/${id}`, { params: { view: "generated" } }).then(r => r.data);
/** The sliders of a shared simulation: solved on the server from the stored plan, never saved. Signed-in readers only. */
export const solveSharedSimulation = (id: string): SolveScene => (values, signal) =>
  axiosClient.post<Awaited<ReturnType<SolveScene>>>(`/simulations/shared/${id}/compute`, values, { signal, timeout: 30_000 }).then(r => r.data);
export const updateSavedSimulationVisual = (id: string, simulation: GeneratedSimulationResult) =>
  axiosClient.patch<void>(`/simulation/saved/${id}/visual`, withoutRun(simulation));
export const reportSimulationRenderFailure = (simulation: GeneratedSimulationResult, message: string,
  parameters?: Record<string, number>, timeline?: SolverTimeline) =>
  axiosClient.post<void>("/simulation/render-diagnostics", { simulation, message, ...(parameters ? { runtime: { parameters, timeline } } : {}) });
// The four below ask the AI, which takes longer than a page may stay open: `job` names the work (see longJob.ts).
export const understandSimulationText = (description: string) => (job: JobHeaders) =>
  axiosClient.post<IntentResult>("/simulation/understand", { description }, { headers: job });

export const recognizeSimulationImage = (file: File, text?: string) => (job: JobHeaders) => {
  const body = new FormData(); body.append("file", file);
  if (text?.trim()) body.append("text", text.trim());
  return axiosClient.post<RecognitionResult>("/simulation/understand", body, { headers: job });
};
export const confirmSimulationInput = (sessionId: string, recognizedText: string, correctedText?: string) => (job: JobHeaders) =>
  axiosClient.post<RecognitionResult | IntentResult>("/simulation/understand", {
    sessionId, recognizedText, ...(correctedText === undefined ? {} : { correctedText }),
  }, { headers: job });

export const reviseSimulationIntent = (intent: IntentResult, text: string) => (job: JobHeaders) =>
  axiosClient.post<IntentResult>("/simulation/revise", { intent, text }, { headers: job });

export const confirmSimulationExplanation = (intent: IntentResult, renderDiagnostics?: { code: string; message: string }) => (job: JobHeaders) =>
  axiosClient.post<GeneratedSimulationResult>("/simulation/generate", {
    ...intent, ...(renderDiagnostics ? { renderDiagnostics } : {}),
  }, { headers: job });

/** A simulation without its run, most of its size: the server solves the plan again and never reads the run it is sent. */
function withoutRun(simulation: GeneratedSimulationResult) {
  const spec = { ...simulation.simulationSpec };
  delete spec.solverTimeline;
  return { ...simulation, simulationSpec: spec };
}
/** What a new run depends on: the plan, without its drawing either. */
function planOf(simulation: GeneratedSimulationResult) {
  const spec = { ...withoutRun(simulation).simulationSpec };
  delete spec.visualProgram;
  return spec;
}
type SolvedRun = { solverTimeline: SolverTimeline; validation: SimulationValidation; presentation: TeacherPresentation };
/** The signed plan as the server takes it to solve, without the run and the drawing it does not read. */
const solvable = (simulation: GeneratedSimulationResult) => ({
  schemaId: simulation.schemaId, schemaVersion: simulation.schemaVersion,
  description: simulation.description, planSignature: simulation.planSignature, simulationSpec: planOf(simulation),
});
export const recomputeSimulation = (simulation: GeneratedSimulationResult, parameters: Record<string, number>, signal: AbortSignal) =>
  axiosClient.post<SolvedRun>("/simulation/compute", { ...solvable(simulation), parameters }, { signal }).then(response => response.data);
/** The first of the wanted runs, as many as the server solves in a few seconds; null where the plan has no answer for the values. */
export const computeSimulationRuns = (simulation: GeneratedSimulationResult, runs: Array<Record<string, number>>, signal: AbortSignal) =>
  axiosClient.post<{ runs: Array<SolvedRun | null> }>("/simulation/compute/runs", { ...solvable(simulation), runs }, { signal, timeout: 90_000 }).then(response => response.data.runs);
