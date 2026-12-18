import type { SolverTimeline } from "../model/svgScene";
import { prettyUnit, quantityName, type FieldNames } from "../model/sceneModel";
import { saveFile } from "../../../shared/lib/saveFile";

/** Every value the run recorded, with the name and unit the screen gives it; a key tells two equal names apart. */
export function exportFields(timeline: SolverTimeline, names: FieldNames = {}) {
  const fields = [...new Set(timeline.frames.flatMap(frame => Object.keys(frame.values)))]
    .map(key => ({ key, name: quantityName(names[key]?.label || key, names[key]?.participantLabel), unit: prettyUnit(names[key]?.unit ?? "") }));
  return fields.map(field => fields.some(other => other !== field && other.name === field.name) ? { ...field, name: `${field.name} [${field.key}]` } : field);
}

/** One row per solved instant: the time, then every recorded value under its name and unit. */
export function timelineCsv(timeline: SolverTimeline, names?: FieldNames): string {
  const fields = exportFields(timeline, names);
  const cell = (value: string | number) => `"${String(value).replaceAll('"', '""')}"`;
  const head = ["Thời gian (s)", ...fields.map(field => field.name + (field.unit ? ` (${field.unit})` : ""))];
  // the mark at the start lets Excel read the Vietnamese letters of a CSV
  return "\uFEFF" + [head, ...timeline.frames.map(frame => [frame.t, ...fields.map(field => frame.values[field.key] ?? "")])]
    .map(row => row.map(cell).join(",")).join("\r\n");
}

export function scriptJson(value: unknown): string {
  return JSON.stringify(value).replaceAll("<", String.raw`\u003c`).replaceAll("\u2028", String.raw`\u2028`).replaceAll("\u2029", String.raw`\u2029`);
}

export function downloadFile(name: string, content: string, type: string) {
  saveFile(name, new Blob([content], { type }));
}
