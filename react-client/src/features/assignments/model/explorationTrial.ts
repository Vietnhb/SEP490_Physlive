import type { ExplorationTrial, ExplorationTrialValue, Simulation } from "../../../shared/types/physlive";

type StoredScene = {
  presentation?: { scene?: { observables?: string[]; fields?: Record<string, { label?: string; caption?: string; object?: string; unit?: string }> } };
  simulationSpec?: { solverTimeline?: { frames?: Array<{ values?: Record<string, number> }> } };
};

const rounded = (value: number) => Number(value.toPrecision(8));

export function explorationTrial(simulation: Simulation, parameters: Record<string, number>): ExplorationTrial | null {
  const controls = simulation.visualization?.controls ?? [];
  const settings: ExplorationTrialValue[] = controls.flatMap(control => {
    const value = parameters[control.key];
    return Number.isFinite(value) ? [{ key: control.key, label: control.label || control.key, value: rounded(value), unit: control.unit }] : [];
  });
  if (settings.length === 0) return null;

  const stored = simulation.result as StoredScene | undefined;
  const scene = stored?.presentation?.scene;
  const frames = stored?.simulationSpec?.solverTimeline?.frames ?? [];
  const finalValues = [...frames].reverse().find(frame => frame?.values)?.values ?? {};
  const preferred = scene?.observables?.length ? scene.observables : Object.keys(scene?.fields ?? {});
  const observations: ExplorationTrialValue[] = preferred.flatMap(key => {
    const value = finalValues[key];
    if (!Number.isFinite(value)) return [];
    const field = scene?.fields?.[key];
    const baseLabel = field?.caption || field?.label || key;
    return [{ key, label: field?.object ? `${baseLabel} · ${field.object}` : baseLabel, value: rounded(value), unit: field?.unit }];
  }).slice(0, 8);

  return { settings, observations };
}

export function explorationSignature(trial: ExplorationTrial) {
  return trial.settings.map(item => `${item.key}=${item.value}`).sort().join("|");
}
