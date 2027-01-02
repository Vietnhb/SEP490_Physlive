
import type { ExplorationTrial, ExplorationTrialValue } from "../../../shared/types/physlive";
import { dayTimeText } from "../../../shared/lib/dateText";

const trialValues = (value: unknown): ExplorationTrialValue[] => Array.isArray(value)
  ? value.filter((entry): entry is ExplorationTrialValue => {
      if (typeof entry !== "object" || entry === null) return false;
      const item = entry as Partial<ExplorationTrialValue>;
      return typeof item.key === "string" && typeof item.label === "string"
        && typeof item.value === "number" && Number.isFinite(item.value);
    })
  : [];

export function formatDateTime(value: string) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "—" : dayTimeText(date);
}

export function predictionDetails(predictions: unknown) {
  if (typeof predictions === "string")
    return { answer: predictions, reasoning: "", conclusion: "", estimatedValue: undefined as number | undefined, explorationTrials: [] as ExplorationTrial[] };
  if (predictions === null || typeof predictions !== "object")
    return { answer: "Chưa có câu trả lời", reasoning: "", conclusion: "", estimatedValue: undefined as number | undefined, explorationTrials: [] as ExplorationTrial[] };
  const value = predictions as Record<string, unknown>;
  const explorationTrials = Array.isArray(value.explorationTrials)
    ? value.explorationTrials.flatMap(entry => {
        if (typeof entry !== "object" || entry === null) return [];
        const item = entry as { settings?: unknown; observations?: unknown };
        const settings = trialValues(item.settings);
        return settings.length ? [{ settings, observations: trialValues(item.observations) }] : [];
      })
    : [];
  return {
    answer: typeof value.answerText === "string" && value.answerText.trim() ? value.answerText : "Chưa có câu trả lời",
    reasoning: typeof value.reasoning === "string" ? value.reasoning : "",
    conclusion: typeof value.conclusion === "string" ? value.conclusion : "",
    estimatedValue: typeof value.estimatedValue === "number" ? value.estimatedValue : undefined,
    explorationTrials,
  };
}
