import type { ExplorationTrial } from "../../../shared/types/physlive";
import type { SimulationParameter } from "../../simulation/api/simulationUnderstandingApi";
import { namedFields, prettyUnit, quantityName, sentenceCase, taskName, type FieldNames, type SceneObservable } from "../../simulation/model/sceneModel";

export type LabFieldMeta = FieldNames;

/**
 * One run the student recorded in the notebook: the value of the parameter under study, what the watched quantity did
 * over the run, every slider value and what each solved quantity read at the end.
 */
export type LabTrial = {
  id: number; field?: string; value: number; end: number; min: number; max: number;
  settings?: Record<string, number>; observations?: Record<string, number>;
};

/** The server keeps at most 50 runs of one hand-in; a run lists at most eight readings. */
const MAX_TRIALS = 50, MAX_OBSERVATIONS = 8;

const rounded = (value: number) => Number(value.toPrecision(8));

/** The solved quantities as the player names them, with the teacher's own name for the quantity of the task. */
export function labFields(meta: LabFieldMeta, observables: readonly SceneObservable[] = [], task?: { key: string; label?: string }): LabFieldMeta {
  const fields = namedFields(meta, observables);
  return task?.label && fields[task.key] ? { ...fields, [task.key]: { ...fields[task.key], label: taskName(task.label), participantLabel: undefined } } : fields;
}

export function fieldName(meta: LabFieldMeta, key: string) {
  return quantityName(meta[key]?.label || key, meta[key]?.participantLabel);
}

/** Two runs with the same slider values are one configuration, whatever order the sliders are listed in. */
export const settingsKey = (settings: Record<string, number>) =>
  Object.keys(settings).sort((a, b) => a.localeCompare(b)).map(key => `${key}=${rounded(settings[key])}`).join("|");

/** The last run of each key, in the order the keys were first recorded. */
const lastOfEach = (trials: readonly LabTrial[], key: (trial: LabTrial) => string | number) =>
  [...new Map(trials.map(trial => [key(trial), trial])).values()].slice(-MAX_TRIALS);

/** Whether two runs of an investigation tried the same value; the notebook keeps the later one. */
export const sameValue = (a: Pick<LabTrial, "value">, b: Pick<LabTrial, "value">) => rounded(a.value) === rounded(b.value);

/** The runs of an investigation as the notebook lists them: one per value of the parameter under study. */
export const oneOfEachValue = (trials: readonly LabTrial[]) => lastOfEach(trials, trial => rounded(trial.value));

/** The runs of a free exploration as they are handed in: one per different set of slider values. */
export function explorationTrials(trials: readonly LabTrial[], parameters: readonly SimulationParameter[], meta: LabFieldMeta): ExplorationTrial[] {
  return lastOfEach(trials.filter(trial => trial.settings), trial => settingsKey(trial.settings!)).map(trial => ({
    settings: parameters.filter(parameter => Number.isFinite(trial.settings![parameter.name]))
      .map(parameter => ({ key: parameter.name, label: sentenceCase(parameter.label || parameter.name), value: rounded(trial.settings![parameter.name]), unit: prettyUnit(parameter.unit ?? "") || undefined })),
    observations: Object.entries(trial.observations ?? {}).slice(0, MAX_OBSERVATIONS)
      .map(([key, value]) => ({ key, label: fieldName(meta, key), value: rounded(value), unit: meta[key]?.unit || undefined })),
  })).filter(trial => trial.settings.length > 0);
}
