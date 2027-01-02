import type { SimulationParameter, SimulationValidation } from "../api/simulationUnderstandingApi";
import type { SolverTimeline } from "./svgScene";
import type { TeacherPresentation } from "./teacherPresentation";

/**
 * The runs a page needs to keep its sliders without a connection. The physics is only ever solved on the server, so
 * every stop of every slider is solved before the page is made, and the page looks the run up.
 */
export type OfflineRun = { solverTimeline: SolverTimeline; validation: SimulationValidation; presentation: TeacherPresentation };
type Values = Record<string, number>;
/** `levels`: where each slider stops. `together`: two sliders may both be away from the start; otherwise one at a time. */
export type OfflinePlan = { start: Values; levels: Record<string, number[]>; together: boolean };

/** How many runs one page carries at most: enough stops to see a trend. */
export const MOST_RUNS = 90;
const MOST_STOPS = 31;

/** Evenly spread stops from min to max on the slider's own step, with the value it starts from among them. */
function stopsOf({ min, max, step }: SimulationParameter, start: number, count: number): number[] {
  if (min === undefined || max === undefined || !(max > min) || start < min || start > max) return [start];
  const onStep = (value: number) => step && step > 0 ? Number((min + Math.round((value - min) / step) * step).toPrecision(12)) : Number(value.toPrecision(12));
  const stops = Array.from({ length: count }, (_, index) => index === count - 1 ? max : onStep(min + (max - min) * index / (count - 1)));
  const nearest = stops.reduce((best, value, index) => Math.abs(value - start) < Math.abs(stops[best] - start) ? index : best, 0);
  // the ends of the slider stay reachable: a start beside one is added, not put in its place
  if (nearest === 0 || nearest === count - 1) stops.push(start); else stops[nearest] = start;
  return [...new Set(stops)].sort((a, b) => a - b);
}

export function offlinePlan(parameters: readonly SimulationParameter[], start: Values, budget = MOST_RUNS): OfflinePlan {
  const moving = parameters.filter(item => item.min !== undefined && item.max !== undefined && item.max > item.min).length;
  const together = moving <= 2;
  const count = Math.min(MOST_STOPS, Math.max(3, Math.floor(moving === 2 ? Math.sqrt(budget) : budget / Math.max(1, moving))));
  return { start, together, levels: Object.fromEntries(parameters.map(item => [item.name, stopsOf(item, start[item.name] ?? item.value, count)])) };
}

/** Every set of slider values the page can be brought to, apart from the one it opens with. */
export function offlineValues({ start, levels, together }: OfflinePlan): Values[] {
  const names = Object.keys(levels);
  const sets = together
    ? names.reduce<Values[]>((all, name) => all.flatMap(values => levels[name].map(value => ({ ...values, [name]: value }))), [{}])
    : names.flatMap(name => levels[name].map(value => ({ ...start, [name]: value })));
  const seen = new Set([offlineKey(levels, start)]);
  return sets.filter(values => { const key = offlineKey(levels, values); return !seen.has(key) && seen.add(key); });
}

export const offlineKey = (levels: OfflinePlan["levels"], values: Values) => Object.keys(levels).map(name => values[name]).join("|");

/** The values a page moves to when one slider is set: that slider's nearest stop, the others where they may stay. */
export function offlineMove({ start, levels, together }: OfflinePlan, now: Values, name: string, wanted: number): Values {
  const value = levels[name].reduce((best, stop) => Math.abs(stop - wanted) < Math.abs(best - wanted) ? stop : best, levels[name][0]);
  return { ...(together ? now : start), [name]: value };
}

/* ---- A run in little room: only the instants a straight line between their neighbours would miss ---- */
const MOST_FRAMES = 1200;
const MISS = 2e-3;
/** One run as columns of numbers: what compresses well and reads back exactly as it was kept. */
type PackedTimeline = Omit<SolverTimeline, "frames"> & { t: number[]; columns: Record<string, number[]> };
export type PackedRun = Omit<OfflineRun, "solverTimeline"> & { solverTimeline: PackedTimeline };

const short = (value: number) => Number(value.toPrecision(7));

/** The instants to keep: both ends, every step of a value that jumps, and wherever a line would be off by more than the eye can tell. */
function keptFrames({ frames, held = [] }: SolverTimeline): number[] {
  const last = frames.length - 1;
  if (last < 2) return frames.map((_, index) => index);
  const keys = Object.keys(frames[0].values);
  const range = keys.map(key => {
    let min = Infinity, max = -Infinity;
    for (const frame of frames) { min = Math.min(min, frame.values[key]); max = Math.max(max, frame.values[key]); }
    return max - min || 1;
  });
  const keep = new Set([0, last]);
  for (let index = 1; index <= last; index++) if (held.some(key => frames[index].values[key] !== frames[index - 1].values[key])) { keep.add(index - 1); keep.add(index); }
  const every = Math.max(1, Math.floor(frames.length / MOST_FRAMES));
  const marks = [...keep].sort((a, b) => a - b);
  const open = marks.slice(1).map((end, index) => [marks[index], end]);
  for (let span = open.pop(); span; span = open.pop()) {
    const [from, to] = span, a = frames[from], b = frames[to], length = b.t - a.t || 1;
    let worst = 0, at = -1;
    for (let index = from + 1; index < to; index += every) {
      const share = (frames[index].t - a.t) / length;
      for (let key = 0; key < keys.length; key++) {
        const name = keys[key], line = a.values[name] + (b.values[name] - a.values[name]) * share;
        const miss = Math.abs(frames[index].values[name] - line) / range[key];
        if (miss > worst) { worst = miss; at = index; }
      }
    }
    if (worst > MISS) { keep.add(at); open.push([from, at], [at, to]); }
  }
  return [...keep].sort((a, b) => a - b);
}

export function packRun({ solverTimeline, validation, presentation }: OfflineRun): PackedRun {
  const { frames, ...rest } = solverTimeline;
  const kept = keptFrames(solverTimeline).map(index => frames[index]);
  const keys = Object.keys(frames[0]?.values ?? {});
  return { validation, presentation, solverTimeline: { ...rest, t: kept.map(frame => frame.t),
    columns: Object.fromEntries(keys.map(key => [key, kept.map(frame => short(frame.values[key]))])) } };
}

/** How many even steps a run is opened in: the clock and the readings then stop where the slider is put. */
const OPENED = 400;

/** The run with its left-out instants back on the lines between the kept ones; a value that jumps keeps its last one. */
export function unpackRun({ solverTimeline, validation, presentation }: PackedRun): OfflineRun {
  const { t, columns, ...rest } = solverTimeline, keys = Object.keys(columns), last = t.length - 1;
  const even = last < 1 ? [] : Array.from({ length: OPENED - 1 }, (_, index) => t[0] + (t[last] - t[0]) * (index + 1) / OPENED);
  const held = new Set(rest.held);
  let from = 0;
  const frames = [...new Set([...t, ...even])].sort((a, b) => a - b).map(instant => {
    while (from < last && t[from + 1] <= instant) from++;
    const share = from < last ? (instant - t[from]) / (t[from + 1] - t[from]) : 0;
    return { t: instant, values: Object.fromEntries(keys.map(key => {
      const value = columns[key][from];
      return [key, share > 0 && !held.has(key) ? value + (columns[key][from + 1] - value) * share : value];
    })) };
  });
  return { validation, presentation, solverTimeline: { ...rest, frames } };
}
