import type { Assignment, InvestigationTrial, Simulation } from "../../../shared/types/physlive";

type StoredInvestigationScene = {
  presentation?: { scene?: { fields?: Record<string, { unit?: string }> } };
  simulationSpec?: { solverTimeline?: { frames?: Array<{ values?: Record<string, number> }> } };
};

function finalTimelineValue(stored: StoredInvestigationScene | undefined, key: string): { value?: number; unit?: string } {
  const frames = stored?.simulationSpec?.solverTimeline?.frames ?? [];
  for (let index = frames.length - 1; index >= 0; index -= 1) {
    const value = frames[index]?.values?.[key];
    if (Number.isFinite(value)) return { value, unit: stored?.presentation?.scene?.fields?.[key]?.unit };
  }
  return {};
}

function finalObservedValue(simulation: Simulation, source: string): { value?: number; unit?: string } {
  // Timeline keys can be entity-qualified, for example
  // `timeline.car.braking_distance`. Keep everything after the first dot.
  const separator = source.indexOf(".");
  if (separator <= 0 || separator === source.length - 1) return {};
  const group = source.slice(0, separator);
  const key = source.slice(separator + 1);
  if (group === "scalarOutputs") {
    const value = simulation.scalarOutputs?.[key];
    return Number.isFinite(value) ? { value } : {};
  }
  const stored = simulation.result as StoredInvestigationScene | undefined;
  if (group === "timeline") {
    return finalTimelineValue(stored, key);
  }
  const raw = (simulation as unknown as Record<string, Record<string, number | number[]>>)[group]?.[key];
  if (typeof raw === "number") return Number.isFinite(raw) ? { value: raw } : {};
  for (let index = (raw?.length ?? 0) - 1; index >= 0; index -= 1) {
    if (Number.isFinite(raw?.[index])) return { value: raw?.[index] };
  }
  // New stored-scene runs keep sampled quantities in solverTimeline, while
  // assignments created by older clients may still call the same source
  // `values.*`, `positions.*`, etc. The player already uses this timeline;
  // use it for trial capture as well.
  return finalTimelineValue(stored, key);
}

export function investigationTrial(simulation: Simulation, assignment: Assignment, parameters: Record<string, number>): InvestigationTrial | null {
  if (typeof assignment.questions !== "object" || assignment.questions?.activityType !== "PARAMETER_INVESTIGATION") return null;
  const investigation = assignment.questions.investigation;
  if (!investigation?.parameterKey || !investigation.outcomeSource) return null;
  const parameterValue = parameters[investigation.parameterKey];
  const observed = finalObservedValue(simulation, investigation.outcomeSource);
  const outcomeValue = observed.value;
  if (!Number.isFinite(parameterValue) || typeof outcomeValue !== "number" || !Number.isFinite(outcomeValue)) return null;
  const control = simulation.visualization?.controls?.find(item => item.key === investigation.parameterKey);
  const series = simulation.visualization?.series?.find(item => item.source === investigation.outcomeSource);
  return {
    parameterValue: Number(parameterValue.toPrecision(8)),
    parameterLabel: investigation.parameterLabel || control?.label || investigation.parameterKey,
    parameterUnit: control?.unit,
    outcomeValue: Number(outcomeValue.toPrecision(8)),
    outcomeLabel: investigation.outcomeLabel || series?.label || investigation.outcomeSource,
    outcomeUnit: series?.unit || observed.unit,
  };
}
