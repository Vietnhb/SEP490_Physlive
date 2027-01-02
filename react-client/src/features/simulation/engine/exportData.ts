import type { SimulationValidation } from "../api/simulationUnderstandingApi";
import { rangesOf, type SolverTimeline } from "../model/svgScene";
import { formatNumber, prettyUnit, quantityName, type FieldNames } from "../model/sceneModel";
import { gapText, LAW_VERDICT, lawResults, readVerification } from "../model/verification";
import { saveFile } from "../../../shared/lib/saveFile";
import { csvRows, type Sheet } from "../../../shared/lib/spreadsheet";

/** Every value the run recorded, with the name and unit the screen gives it; a key tells two equal names apart. */
export function exportFields(timeline: SolverTimeline, names: FieldNames = {}) {
  const keys = [...new Set(timeline.frames.flatMap(frame => Object.keys(frame.values)))];
  // a run of one thing needs no "· Vật được ném" after every name
  const alone = new Set(keys.map(key => names[key]?.participantLabel).filter(Boolean)).size < 2;
  const fields = keys.map(key => ({ key, name: quantityName(names[key]?.label || key, alone ? undefined : names[key]?.participantLabel), unit: prettyUnit(names[key]?.unit ?? "") }));
  return fields.map(field => fields.some(other => other !== field && other.name === field.name) ? { ...field, name: `${field.name} [${field.key}]` } : field);
}

/** Six digits that count: finer than any instrument of a class, without the tail a computer leaves. */
const tidy = (value: number | undefined) => value == null || !Number.isFinite(value) ? "" : String(Number(value.toPrecision(6)));

/** One row per solved instant: the time, then every recorded value under its name and unit. */
export function timelineCsv(timeline: SolverTimeline, names?: FieldNames): string {
  const fields = exportFields(timeline, names);
  const cell = (value: string) => `"${value.replaceAll('"', '""')}"`;
  const head = ["Thời gian (s)", ...fields.map(field => field.name + (field.unit ? ` (${field.unit})` : ""))];
  // the mark at the start lets Excel read the Vietnamese letters of a CSV
  return "\uFEFF" + [head, ...timeline.frames.map(frame => [tidy(frame.t), ...fields.map(field => tidy(frame.values[field.key]))])]
    .map(row => row.map(cell).join(",")).join("\r\n");
}

export type ExportedRun = {
  description: string; timeline: SolverTimeline; names: FieldNames; validation?: SimulationValidation | null;
  parameters: ReadonlyArray<{ name: string; label?: string; unit?: string }>; values: Record<string, number>;
};

/** The workbook of a run: what was simulated, with which values, what came out and which laws it meets; then the numbers over time. */
export function runWorkbook({ description, timeline, names, validation, parameters, values }: ExportedRun): Sheet[] {
  const ranges = rangesOf(timeline), first = timeline.frames[0]?.values ?? {}, last = timeline.frames.at(-1)?.values ?? {};
  const laws = lawResults((validation?.lawChecks ?? []).filter(check => check.status !== "AMBIGUOUS"));
  const rows: string[][] = [], heads: number[] = [];
  const table = (head: string[], body: string[][]) => {
    if (!body.length) return;
    rows.push([]); heads.push(rows.length); rows.push(head, ...body);
  };
  rows.push(["Đề bài", description], ["Kiểm chứng", readVerification(validation?.status).sentence]);
  table(["Thông số đã đặt", "Giá trị", "Đơn vị"], parameters.map(item => [item.label || item.name, tidy(values[item.name]), prettyUnit(item.unit ?? "")]));
  table(["Kết quả", "Đơn vị", "Lúc đầu", `Lúc kết thúc (${formatNumber(timeline.durationSeconds)} s)`, "Nhỏ nhất", "Lớn nhất"], exportFields(timeline, names)
    .map(({ key, name, unit }) => [name, unit, tidy(first[key]), tidy(last[key]), tidy(ranges[key]?.min), tidy(ranges[key]?.max)]));
  table(["Định luật đã đối chiếu", "Kết quả", "Lệch lớn nhất"], laws.map(law => [law.title, LAW_VERDICT[law.status], law.gap == null ? "" : gapText(law.gap)]));
  return [{ name: "Tóm tắt", rows, heads }, { name: "Số liệu", rows: csvRows(timelineCsv(timeline, names)) }];
}

export function downloadFile(name: string, content: string, type: string) {
  saveFile(name, new Blob([content], { type }));
}
