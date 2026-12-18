import type { Simulation } from "../../../shared/types/physlive";

type Field = { caption?: string; label?: string; object?: string; unit?: string };
type StoredScene = {
  presentation?: { scene?: { observables?: string[]; fields?: Record<string, Field> } };
  simulationSpec?: { solverTimeline?: { frames?: Array<{ t: number; values: Record<string, number> }> } };
};
export type MeasurableSeries = { source: string; label: string; unit: string };

const unitLabel = (unit: string) => unit.trim() === "1" ? "" : unit
  .replaceAll(/\bdegC\b/g, "°C").replaceAll(/\bdegF\b/g, "°F").replaceAll(/\bohm\b/g, "Ω")
  .replaceAll(/\^2|(?<=[a-zA-Z])2(?!\d)/g, "²").replaceAll(/\^3|(?<=[a-zA-Z])3(?!\d)/g, "³")
  .replaceAll("*", "·");
const withoutUnit = (label: string, unit: string) => unit && label.endsWith(` (${unit})`)
  ? label.slice(0, -(unit.length + 3)) : label;
const stored = (simulation: Simulation | null) => simulation?.result as StoredScene | undefined;

export function measurableSeries(simulation: Simulation | null): MeasurableSeries[] {
  const listed = simulation?.visualization?.series ?? [];
  if (listed.length) return listed.map(item => ({ source: item.source, label: item.label, unit: item.unit ?? "" }));
  const scene = stored(simulation)?.presentation?.scene;
  const frames = stored(simulation)?.simulationSpec?.solverTimeline?.frames ?? [];
  if (frames.length === 0) return [];
  const timelineKeys = [...new Set(frames.flatMap(frame => Object.entries(frame.values)
    .filter(([key, value]) => key !== "t" && !key.endsWith(".present") && Number.isFinite(value))
    .map(([key]) => key)))];
  const firstValue = (key: string) => frames.find(frame => Number.isFinite(frame.values[key]))?.values[key];
  const varies = (key: string) => {
    const initial = firstValue(key);
    return frames.some(item => Number.isFinite(item.values[key]) && item.values[key] !== initial);
  };
  const keys = [...new Set([...(scene?.observables ?? []), ...Object.keys(scene?.fields ?? {}), ...timelineKeys])]
    .filter(key => timelineKeys.includes(key))
    .sort((a, b) => Number(varies(b)) - Number(varies(a)));
  return keys.map(key => {
    const field = scene?.fields?.[key];
    const unit = unitLabel(field?.unit ?? "");
    const dot = key.indexOf(".");
    const object = dot > 0 ? key.slice(0, dot) : "";
    const rawQuantity = dot > 0 ? key.slice(dot + 1) : key;
    const readable = rawQuantity.replaceAll(/[_-]+/g, " ").replace(/\b\w/g, character => character.toLocaleUpperCase("vi"));
    const name = withoutUnit(field?.caption || field?.label || readable || key, unit).trim() || key;
    return { source: `timeline.${key}`, label: field?.object ? `${name} · ${field.object}` : object ? `${name} · ${object}` : name, unit };
  });
}

export function simulationEnd(simulation: Simulation | null) {
  const frames = stored(simulation)?.simulationSpec?.solverTimeline?.frames ?? [];
  const end = simulation?.time?.at(-1) ?? frames.at(-1)?.t ?? 0;
  return Math.round(end * 1000) / 1000;
}
