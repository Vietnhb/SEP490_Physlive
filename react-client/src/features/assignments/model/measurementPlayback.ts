export type MeasurementPlaybackRange = { start: number; target: number };

/** Clamp a teacher-selected measurement time to the simulation's playable range. */
export function measurementPlaybackRange(times: readonly number[], requestedTime: number): MeasurementPlaybackRange | null {
  const start = times[0];
  const end = times.at(-1);
  if (typeof start !== "number" || typeof end !== "number"
      || !Number.isFinite(start) || !Number.isFinite(end) || !Number.isFinite(requestedTime)) return null;
  return { start, target: Math.min(end, Math.max(start, requestedTime)) };
}

/** Stop an active replay exactly at the requested measurement time. */
export function measurementPlaybackStep(nextTime: number, target: number) {
  const completed = nextTime >= target;
  return { time: completed ? target : nextTime, completed };
}
