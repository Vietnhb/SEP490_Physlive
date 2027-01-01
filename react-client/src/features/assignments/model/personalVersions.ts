import type { PersonalizationRequest, PersonalTemplate, PersonalVersion, Simulation } from "../../../shared/types/physlive";
import type { GeneratedSimulationResult, SimulationParameter } from "../../simulation/api/simulationUnderstandingApi";
import { formatNumber, prettyUnit } from "../../simulation/model/sceneModel";

/** A slider of a saved scene that has bounds, with the value the scene was stored with. */
export type BoundedParameter = { name: string; label: string; unit: string; min: number; max: number; step: number; start: number };
export type Range = { min: number; max: number; step: number };

/** The sliders of a scene built by the new pipeline that can be given per-student values. */
export function sceneParameters(simulation: Simulation | null): BoundedParameter[] {
  const result = simulation?.result as Partial<GeneratedSimulationResult> | undefined;
  const parameters: SimulationParameter[] = Array.isArray(result?.parameters) ? result.parameters : [];
  const saved = result?.savedParameters ?? {};
  return parameters.flatMap(parameter => {
    const { min, max } = parameter;
    if (typeof min !== "number" || typeof max !== "number" || !Number.isFinite(min) || !Number.isFinite(max) || min >= max) return [];
    const step = parameter.step && parameter.step > 0 ? parameter.step : (max - min) / 100;
    return [{ name: parameter.name, label: capitalise(parameter.label || parameter.name), unit: prettyUnit(parameter.unit ?? ""), min, max, step, start: saved[parameter.name] ?? parameter.value }];
  });
}

const capitalise = (text: string) => text.charAt(0).toLocaleUpperCase("vi") + text.slice(1);

/** 1, 2 or 5 times a power of ten: a step teachers read without thinking. */
function niceStep(raw: number) {
  const power = 10 ** Math.floor(Math.log10(raw));
  const scaled = raw / power;
  if (scaled <= 1) return power;
  if (scaled <= 2) return 2 * power;
  if (scaled <= 5) return 5 * power;
  return 10 * power;
}

/** The largest 1, 2 or 5 times a power of ten not above `raw`. */
function niceStepBelow(raw: number) {
  const power = 10 ** Math.floor(Math.log10(raw));
  const scaled = raw / power;
  if (scaled >= 5) return 5 * power;
  if (scaled >= 2) return 2 * power;
  return power;
}

/** Rounds away floating dust (0.30000000000000004) so values print as typed. */
export const clean = (value: number) => Number(value.toPrecision(10));

const snap = (value: number, min: number, step: number) => clean(min + Math.round((value - min) / step) * step);

/**
 * A range around the stored value (half to `spread` times it), inside the slider's bounds, on a step that gives a
 * couple of dozen distinct values; a stored zero takes the middle half of the bounds instead.
 */
export function defaultRange(parameter: BoundedParameter, spread = 1.5, minOptions = 0): Range {
  const { start, min: low, max: high } = parameter;
  let min = start === 0 ? low + (high - low) / 4 : Math.min(start * 0.5, start * spread);
  let max = start === 0 ? high - (high - low) / 4 : Math.max(start * 0.5, start * spread);
  min = Math.max(low, min);
  max = Math.min(high, max);
  if (max - min < parameter.step * 4) { min = low; max = high; }
  let step = Math.max(parameter.step, niceStep((max - min) / 24));
  // a class needs room: at least half as many values again as students, so few versions repeat
  if (minOptions > 0 && (max - min) / step + 1 < minOptions * 1.5) step = Math.max(parameter.step, niceStepBelow((max - min) / (minOptions * 1.5)));
  min = clean(Math.ceil(min / step) * step);
  max = clean(Math.floor(max / step) * step);
  if (min >= max) return { min: parameter.min, max: parameter.max, step: parameter.step };
  return { min, max, step };
}

/** Half-width of the locked zone around a mystery value (the server uses the same rule). */
export const mysteryWindow = (range: Range) => Math.max(range.step, (range.max - range.min) * 0.04);

const pick = (range: Range, random: () => number) => {
  const steps = Math.floor((range.max - range.min) / range.step + 1e-9);
  return snap(range.min + Math.floor(random() * (steps + 1)) * range.step, range.min, range.step);
};

/**
 * Draws a version for each student: values inside the ranges and, for an investigation, a mystery value away from
 * the value the run opens on. Repeats are avoided while the ranges have room, so neighbours do not share a version.
 */
export function drawVersions(studentIds: number[], draft: PersonalizationRequest, focusStart: number | undefined, keep: PersonalizationRequest["students"] = {},
  random: () => number = Math.random): PersonalizationRequest["students"] {
  const taken = new Set(Object.values(keep).map(entry => fingerprint(entry)));
  const result: PersonalizationRequest["students"] = {};
  for (const id of studentIds) {
    const kept = keep[String(id)];
    if (kept) { result[String(id)] = kept; continue; }
    let entry = drawOne(draft, focusStart, random);
    for (let attempt = 0; attempt < 25 && taken.has(fingerprint(entry)); attempt++) entry = drawOne(draft, focusStart, random);
    taken.add(fingerprint(entry));
    result[String(id)] = entry;
  }
  return result;
}

function drawOne(draft: PersonalizationRequest, focusStart: number | undefined, random: () => number) {
  const values = Object.fromEntries(draft.varied.map(range => [range.name, pick(range, random)]));
  if (!draft.challenge) return { values };
  let mystery = pick(draft.challenge, random);
  const window = mysteryWindow(draft.challenge);
  for (let attempt = 0; attempt < 30 && focusStart !== undefined && Math.abs(mystery - focusStart) < window; attempt++) mystery = pick(draft.challenge, random);
  return { values, challenge: mystery };
}

const fingerprint = (entry: { values: Record<string, number>; challenge?: number }) =>
  JSON.stringify([Object.entries(entry.values).sort(([a], [b]) => a.localeCompare(b)), entry.challenge ?? null]);

/** How many students share their version with someone else. */
export function sharedVersions(students: PersonalizationRequest["students"]) {
  const counts = new Map<string, number>();
  Object.values(students).forEach(entry => counts.set(fingerprint(entry), (counts.get(fingerprint(entry)) ?? 0) + 1));
  return [...counts.values()].filter(count => count > 1).reduce((sum, count) => sum + count, 0);
}

/** A number the way a Vietnamese classroom writes it (3,5), without float dust; very small ones are not rounded away. */
export const viNumber = (value: number | undefined, digits = 4) => typeof value === "number" ? formatNumber(value, digits) : "—";

/** The student's own version, as the assignment sends it to a student (never with an answer). */
export function studentVersion(personal: unknown): PersonalVersion | null {
  if (!personal || typeof personal !== "object") return null;
  const version = personal as Partial<PersonalVersion>;
  return typeof version.code === "number" && version.values ? version as PersonalVersion : null;
}

/** Every version of an assignment, as its teacher gets them. */
export function teacherTemplate(personal: unknown): PersonalTemplate | null {
  if (!personal || typeof personal !== "object") return null;
  const template = personal as Partial<PersonalTemplate>;
  return template.students && typeof template.students === "object" ? template as PersonalTemplate : null;
}

/** Whether the teacher has entered usable percentages: a tolerance above 0 and up to 50, a near band from it to 100. */
export function gradingProblem(grading: { tolerancePercent?: number; nearPercent?: number } | undefined) {
  const tolerance = grading?.tolerancePercent;
  const near = grading?.nearPercent;
  if (tolerance === undefined || near === undefined) return "Nhập sai số chấp nhận và mức gần đúng (%) cho đáp số (số dương, ví dụ 2,5).";
  if (!(tolerance > 0 && tolerance <= 50)) return "Sai số chấp nhận phải lớn hơn 0% và không quá 50%.";
  if (!(near >= tolerance && near <= 100)) return `Mức gần đúng phải từ ${viNumber(tolerance, 3)}% (sai số chấp nhận) đến 100%.`;
  return "";
}

/** How close a student's number is to the answer, in words and a tone for the badge. */
export function answerVerdict(answer: number | undefined, expected: number | undefined,
  tolerance: { absolute?: number; percent?: number; nearPercent?: number; reference?: number }) {
  if (typeof answer !== "number" || typeof expected !== "number" || !Number.isFinite(answer) || !Number.isFinite(expected)) return null;
  const gap = Math.abs(answer - expected);
  const percent = tolerance.percent ?? 5;
  // a percentage of an answer that is zero, or tiny next to the class's answers, means nothing: the gap is then
  // measured against the teacher's percentage of the typical answer size the server kept (reference)
  const floor = tolerance.reference && tolerance.reference > 0 ? percent / 100 * tolerance.reference : 0;
  const base = Math.max(Math.abs(expected), floor);
  const floored = floor > Math.abs(expected);
  let relative = base === 0 ? (gap === 0 ? 0 : Infinity) : gap / base * 100;
  if (!Number.isFinite(relative) && gap === 0) relative = 0;
  const allowed = tolerance.absolute !== undefined ? gap <= tolerance.absolute + 1e-12 : relative <= percent + 1e-9;
  // "near" only hints the teacher at a slip (rounding, a unit prefix) worth a look; it never sets a score
  // the teacher's own band; versions made before it was asked for keep the rule they were made with
  const nearLimit = tolerance.nearPercent ?? Math.max(15, percent * 3);
  const near = !allowed && relative <= nearLimit;
  let label = "Chưa đúng";
  if (allowed) label = "Đúng trong sai số";
  else if (near) label = "Gần đúng";
  const allowedRule = tolerance.absolute !== undefined ? `lệch không quá ±${viNumber(tolerance.absolute, 4)}` : `lệch không quá ${viNumber(percent, 3)}%`;
  const floorRule = floored && tolerance.absolute === undefined
    ? ` Đáp án đề này gần 0 nên % tính trên ${viNumber(base, 3)} (= ${viNumber(percent, 3)}% độ lớn điển hình ${viNumber(tolerance.reference, 4)} của đáp án cả lớp).`
    : "";
  // a band no wider than the tolerance can never apply, so it is not explained
  const nearRule = tolerance.absolute === undefined && nearLimit <= percent ? "" : ` Gần đúng: lệch không quá ${viNumber(nearLimit, 3)}% — chỉ để giáo viên xem lại, không tự cho điểm.`;
  const rule = `Đúng: ${allowedRule}.${nearRule}${floorRule}`;
  return { allowed, near, relative, label, rule };
}
