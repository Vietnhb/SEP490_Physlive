import type { ExplorationTrial, InvestigationTrial } from "../../../shared/types/physlive";
import type { SimulationParameter } from "../../simulation/api/simulationUnderstandingApi";

export type LabFieldMeta = Record<string, { label?: string; unit?: string; participantLabel?: string }>;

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

/** "Động lượng · Xe 1": a quantity named with its object, so the car's momentum and the wall's are told apart. */
export function fieldName(meta: LabFieldMeta, key: string) {
  const entry = meta[key] ?? {};
  const label = entry.label ? entry.label.charAt(0).toLocaleUpperCase("vi") + entry.label.slice(1) : key;
  return entry.participantLabel ? `${label} · ${entry.participantLabel}` : label;
}

/** Two runs with the same slider values are one configuration, whatever order the sliders are listed in. */
export const settingsKey = (settings: Record<string, number>) =>
  Object.keys(settings).sort((a, b) => a.localeCompare(b)).map(key => `${key}=${rounded(settings[key])}`).join("|");

/** The last run of each key, in the order the keys were first recorded. */
const lastOfEach = (trials: readonly LabTrial[], key: (trial: LabTrial) => string | number) =>
  [...new Map(trials.map(trial => [key(trial), trial])).values()].slice(-MAX_TRIALS);

/** The runs of an investigation as they are handed in: one per value of the parameter under study. */
export function investigationTrials(trials: readonly LabTrial[], parameter: SimulationParameter, outcome: string, meta: LabFieldMeta): InvestigationTrial[] {
  return lastOfEach(trials.filter(trial => (trial.field ?? outcome) === outcome && Number.isFinite(trial.end)), trial => rounded(trial.value)).map(trial => ({
    parameterValue: rounded(trial.value), parameterLabel: parameter.label || parameter.name, parameterUnit: parameter.unit || undefined,
    outcomeValue: rounded(trial.end), outcomeLabel: fieldName(meta, outcome), outcomeUnit: meta[outcome]?.unit || undefined,
  }));
}

/** The runs of a free exploration as they are handed in: one per different set of slider values. */
export function explorationTrials(trials: readonly LabTrial[], parameters: readonly SimulationParameter[], meta: LabFieldMeta): ExplorationTrial[] {
  return lastOfEach(trials.filter(trial => trial.settings), trial => settingsKey(trial.settings!)).map(trial => ({
    settings: parameters.filter(parameter => Number.isFinite(trial.settings![parameter.name]))
      .map(parameter => ({ key: parameter.name, label: parameter.label || parameter.name, value: rounded(trial.settings![parameter.name]), unit: parameter.unit || undefined })),
    observations: Object.entries(trial.observations ?? {}).slice(0, MAX_OBSERVATIONS)
      .map(([key, value]) => ({ key, label: fieldName(meta, key), value: rounded(value), unit: meta[key]?.unit || undefined })),
  })).filter(trial => trial.settings.length > 0);
}
