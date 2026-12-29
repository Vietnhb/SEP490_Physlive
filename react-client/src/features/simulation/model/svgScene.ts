/** LLM-authored PixiJS lifecycle. `scene` is retained only to diagnose older saved programs. */
export type PixiVisualProgram = { code: string; description?: string; playbackRate?: number; scene?: Record<string, unknown> | null };
export type SolverTimeline = { durationSeconds: number; frames: Array<{ t: number; values: Record<string, number> }>;
  /** For a plan made of stages: when each participant ran, in seconds (null when it did not start or did not end). */
  phases?: Record<string, { start: number | null; end: number | null }>;
  /** Values that change by steps only (a count, a switch): each stays what it is until the next instant. */
  held?: string[] };

export function sampleTimeline(timeline: SolverTimeline, time: number): Record<string, number> {
  const frames = timeline.frames;
  if (!frames.length) throw new Error("Dữ liệu diễn tiến mô phỏng đang trống.");
  const t = Math.max(0, Math.min(timeline.durationSeconds, time));
  let lo = 0, hi = frames.length - 1;
  while (lo + 1 < hi) {
    const mid = (lo + hi) >>> 1;
    if (frames[mid].t <= t) lo = mid; else hi = mid;
  }
  const a = frames[lo], b = frames[hi];
  const ratio = b.t === a.t ? 0 : Math.max(0, Math.min(1, (t - a.t) / (b.t - a.t)));
  const result: Record<string, number> = { t };
  for (const [key, value] of Object.entries(a.values)) {
    if (!Number.isFinite(value) || !Number.isFinite(b.values[key])) throw new Error("Dữ liệu mẫu của bộ giải không hợp lệ.");
    if (key !== "t") result[key] = value + (b.values[key] - value) * ratio;
  }
  if (ratio < 1) for (const key of timeline.held ?? []) result[key] = a.values[key];
  return result;
}

/** The time a run may take on screen: what the drawing's author is asked for, with some room. */
const LONGEST_ON_SCREEN = 21;
const SHORTEST_ON_SCREEN = 1.5;

/**
 * How many seconds of the run pass in one second on screen. The author chose it for the run as first drawn; a slider
 * that makes the run far longer or shorter (10 hours to 100) would have it take minutes, or be over at once.
 */
export function playRate(authored: number | undefined, duration: number) {
  const rate = authored !== undefined && Number.isFinite(authored) && authored > 0 ? authored : 1;
  if (duration / rate > LONGEST_ON_SCREEN) return duration / 12;
  if (duration > 0 && duration / rate < SHORTEST_ON_SCREEN) return duration / 5;
  return rate;
}

/** The least and the greatest value of every field over a run. */
export function rangesOf(timeline: SolverTimeline) {
  const ranges: Record<string, { min: number; max: number }> = {};
  for (const frame of timeline.frames) for (const [key, value] of Object.entries(frame.values)) {
    const range = ranges[key];
    if (range) { range.min = Math.min(range.min, value); range.max = Math.max(range.max, value); }
    else ranges[key] = { min: value, max: value };
  }
  return ranges;
}

/**
 * The fields that read something else at the same instants of two runs, by more than a reading shows. A tenth of the
 * instants has to: a sign or a step caught just as it turns is not a change.
 */
export function changedFields(first: SolverTimeline, second: SolverTimeline, instants = 40): ReadonlySet<string> {
  const end = Math.min(first.durationSeconds, second.durationSeconds);
  const largest = new Map<string, number>(), apart = new Map<string, number[]>();
  for (let index = 0; index <= instants; index++) {
    const before = sampleTimeline(first, end * index / instants), after = sampleTimeline(second, end * index / instants);
    for (const key of Object.keys(after)) {
      const was = before[key] ?? 0;
      largest.set(key, Math.max(largest.get(key) ?? 0, Math.abs(after[key]), Math.abs(was)));
      apart.set(key, [...(apart.get(key) ?? []), Math.abs(after[key] - was)]);
    }
  }
  return new Set([...apart].filter(([key, distances]) => distances.filter(distance => distance > 2e-3 * largest.get(key)!).length > instants / 10).map(([key]) => key));
}
