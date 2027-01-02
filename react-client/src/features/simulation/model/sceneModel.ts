import type { SolverTimeline } from "./svgScene";
import { withComma } from "../../../shared/lib/decimal";

/** Metadata for the numeric readouts and charts outside the authored stage. No apparatus, layout or quantity vocabulary of its own. */
export type FieldMeta = { key: string; participantId: string; quantity: string; label: string; symbol: string; unit: string; min: number; max: number;
  /** Renderer role declared by the approved capability (state_value, position …), when the backend supplied it. */
  role?: string;
  /** A value the learner watches: its name in the user's words and the described object it belongs to. */
  caption?: string; object?: string };
/** A value the plan asks the learner to watch: a solver field, the object it belongs to and its name in the user's words. */
export type SceneObservable = { field: string; object?: string; label?: string };
/** Optional per-field metadata from the backend (units/labels taken from the approved schema). */
export type BackendFieldMeta = Record<string, { unit?: string; label?: string; symbol?: string; quantity?: string; rendererRole?: string;
  /** a fixed value of the plan (an input bound to a number), which the stage can show beside its object */
  constant?: number }>;
/** Display form of SI unit strings used in schemas (m/s^2 → m/s², degC → °C, ohm → Ω, m3 → m³; a pure number "1" has none). */
export const prettyUnit = (unit: string) => unit.trim() === "1" ? "" : unit
  .replaceAll(/\bdegC\b/g, "°C").replaceAll(/\bdegF\b/g, "°F").replaceAll(/\bohm\b/g, "Ω")
  .replaceAll(/\^2|(?<=[a-zA-Z])2(?!\d)/g, "²").replaceAll(/\^3|(?<=[a-zA-Z])3(?!\d)/g, "³")
  .replaceAll("*", "·");
export type SimulationModelRef = { id: string; label?: string; capabilityId?: string; inputs?: Record<string, string | number> };

type SceneParticipant = {
  id: string;
  label: string;
  colorIndex: number;

};
export type SceneDescriptor = {
  participants: SceneParticipant[];
  fields: Record<string, FieldMeta>;
  durationSeconds: number;
  /** Keys of the values the learner watches, most important first (empty when the plan names none). */
  observables: string[];
  /** The plan's parameters (slider name → label and display unit), so a drawing can show their current value. */
  parameters?: Record<string, { label: string; unit: string }>;
  /** Fixed values of the plan ("<participantId>.<input>" → label, display unit, value), shown the same way. */
  constants?: Record<string, { label: string; unit: string; value: number }>;
};

/** A readable name for a result the backend sent without one (older saved runs). */
const readable = (quantity: string) => {
  const words = quantity.replaceAll(/[_-]+/g, " ").trim();
  return words.charAt(0).toUpperCase() + words.slice(1);
};

function splitKey(key: string): [string, string] | null {
  const index = key.indexOf(".");
  return index > 0 ? [key.slice(0, index), key.slice(index + 1)] : null;
}

/** Every finite value each backend field takes over the run, in frame order ("t" is the clock, not a field). */
function collectSeries(timeline: SolverTimeline) {
  const series: Record<string, number[]> = {};
  for (const frame of timeline.frames) for (const [key, value] of Object.entries(frame.values)) {
    if (key === "t" || !Number.isFinite(value)) continue;
    series[key] ??= [];
    series[key].push(value);
  }
  return series;
}

/** A field's range and names. Names, symbols and units are the approved catalog's, sent by the backend with the run. */
function describeField(key: string, values: number[], supplied: BackendFieldMeta[string] | undefined): FieldMeta {
  const parts = splitKey(key);
  const participantId = parts ? parts[0] : "_";
  const quantity = parts ? parts[1] : key;
  let min = Infinity, max = -Infinity;
  for (const value of values) { if (value < min) { min = value; } if (value > max) { max = value; } }
  const label = supplied?.label?.trim() || readable(quantity);
  return { key, participantId, quantity, min, max, label, symbol: supplied?.symbol?.trim() || label,
    unit: typeof supplied?.unit === "string" ? prettyUnit(supplied.unit) : "",
    ...(supplied?.rendererRole ? { role: supplied.rendererRole } : {}) };
}

/** Participants in model order (then first appearance) that have at least one field, each with its colour slot. */
function participantsOf(order: string[], fields: Record<string, FieldMeta>, models: readonly SimulationModelRef[]) {
  const participants: SceneParticipant[] = [];
  for (const id of order) {
    const own = Object.values(fields).filter(field => field.participantId === id);
    if (!own.length) continue;
    const model = models.find(item => item.id === id);
    participants.push({ id, label: model?.label?.trim() || id, colorIndex: participants.length });
  }
  return participants;
}

/** The plan names what the learner watches: such a value carries its name in the user's words and its object. */
function watchFields(observables: readonly SceneObservable[], fields: Record<string, FieldMeta>) {
  const watched: string[] = [];
  for (const item of observables) {
    const meta = item && typeof item.field === "string" ? fields[item.field] : undefined;
    if (!meta || watched.includes(meta.key)) continue;
    watched.push(meta.key);
    if (typeof item.label === "string" && item.label.trim()) meta.caption = item.label.trim();
    if (typeof item.object === "string" && item.object.trim()) meta.object = item.object.trim();
  }
  return watched;
}

/** Group backend fields for the numeric data panel. Pure and serialisable. */
export function describeScene(timeline: SolverTimeline, models: readonly SimulationModelRef[] = [],
  backendMeta: BackendFieldMeta = {}, observables: readonly SceneObservable[] = [],
  parameters: readonly { name: string; label?: string; unit?: string }[] = []): SceneDescriptor {
  const fields: Record<string, FieldMeta> = {};
  const series = collectSeries(timeline);
  const order: string[] = models.map(model => model.id);
  for (const key of Object.keys(series)) {
    const field = describeField(key, series[key], backendMeta[key]);
    if (!order.includes(field.participantId)) order.push(field.participantId);
    fields[key] = field;
  }
  const participants = participantsOf(order, fields, models);
  const watched = watchFields(observables, fields);
  return { participants, fields, durationSeconds: timeline.durationSeconds, observables: watched,
    parameters: Object.fromEntries(parameters.filter(item => item && typeof item.name === "string")
      .map(item => [item.name, { label: item.label?.trim() || item.name, unit: item.unit ? prettyUnit(item.unit) : "" }])),
    constants: Object.fromEntries(Object.entries(backendMeta).filter(([, meta]) => typeof meta.constant === "number")
      .map(([key, meta]) => [key, { label: meta.label?.trim() || key, unit: meta.unit ? prettyUnit(meta.unit) : "", value: meta.constant! }])) };
}

/** Participant colours — validated for contrast on both workspace themes. */
const SERIES_COLORS = {
  LIGHT: ["#2563eb", "#dc2626", "#059669", "#d97706", "#7c3aed", "#db2777", "#0891b2", "#65a30d"],
  DARK: ["#60a5fa", "#f87171", "#34d399", "#fbbf24", "#a78bfa", "#f472b6", "#22d3ee", "#a3e635"],
} as const;
export type ThemeName = keyof typeof SERIES_COLORS;
export const seriesColor = (theme: ThemeName, index: number) =>
  SERIES_COLORS[theme][((index % 8) + 8) % 8];

/** "Nice" tick spacing (1, 2, 2.5, 5 × 10ⁿ) for axes, rulers and strobe intervals. */
export function niceStep(span: number, targetTicks = 6) {
  if (span <= 0 || !Number.isFinite(span)) return 1;
  const raw = span / Math.max(1, targetTicks);
  const power = 10 ** Math.floor(Math.log10(raw));
  const fraction = raw / power;
  let nice: 1 | 2 | 5 | 10 | 2.5;
  if (fraction <= 1) nice = 1;
  else if (fraction <= 2) nice = 2;
  else if (fraction <= 2.5) nice = 2.5;
  else if (fraction <= 5) nice = 5;
  else nice = 10;
  return nice * power;
}

/**
 * scale: typical magnitude of the quantity (range or tick step). Only values negligible against it
 * print as 0, so 5×10⁻²⁹ kg (a mass defect) or 1.6×10⁻¹⁹ C are shown, while rounding noise at a zero tick is not.
 */
/** A label as a heading reads: the model writes "vận tốc đầu", the page shows "Vận tốc đầu". Only the display changes. */
export const sentenceCase = (text: string) => text ? text.charAt(0).toLocaleUpperCase("vi") + text.slice(1) : text;

/** "Quãng đường (m)" beside a value in metres names the unit twice; any other note in brackets says something of its own. */
export function stripTrailingUnit(label: string, unit = "") {
  const note = /\s*\(([^()]*)\)\s*$/.exec(label);
  return note && note.index > 0 && prettyUnit(note[1]) === prettyUnit(unit) ? label.slice(0, note.index) : label;
}

/** What sets an object apart from the others of its kind: the "R1" of "Điện trở R1", the "A" of "Xe A". */
const MARK = /(?:^|\s)(\p{L}*\d+|\p{Lu})$/u;

/** "Động lượng · Xe 1": a quantity named with its object, unless its name already says whose it is ("… qua R1"). */
export function quantityName(name: string, object?: string) {
  const label = sentenceCase(name);
  if (!object || label.toLocaleLowerCase("vi").includes(object.toLocaleLowerCase("vi"))) return label;
  const mark = MARK.exec(object)?.[1];
  return mark && label.split(/\s+/).slice(1).includes(mark) ? label : `${label} · ${object}`;
}

export function formatNumber(value: number, significant = 4, scale = 0) {
  if (!Number.isFinite(value)) return "—";
  if (value === 0 || Math.abs(value) < (scale > 0 ? scale * 1e-9 : 1e-300)) return "0";
  const magnitude = Math.abs(value);
  if (magnitude >= 1e5 || magnitude < 1e-3) return powerOfTen(value, significant - 1, true);
  return withComma(String(Number(value.toPrecision(significant))));
}

/** The solved values of a run as the backend names them. */
export type FieldNames = Record<string, { label?: string; unit?: string; participantLabel?: string }>;

/**
 * The solved values as the player names them: what the plan asks the learner to watch comes first and keeps its name
 * there ("Quãng đường xe đi được", not the solver's "Tọa độ của ô tô"), and units read as in a textbook (kg·m/s).
 */
export function namedFields(meta: FieldNames, observables: readonly SceneObservable[] = []): FieldNames {
  const watched = observables.filter(item => meta[item.field]);
  const names = new Map(watched.map(item => [item.field, { label: item.label?.trim() || meta[item.field].label, participantLabel: item.object ?? meta[item.field].participantLabel }]));
  return Object.fromEntries([...new Set([...names.keys(), ...Object.keys(meta)])]
    .map(key => [key, { ...meta[key], ...names.get(key), unit: prettyUnit(meta[key].unit ?? "") }]));
}

/** A task's stored name for a quantity: work given before names were tidied may still end with "· Ô tô" a second time. */
export function taskName(stored: string) {
  const [name, object] = stored.split(" · ");
  return quantityName(name, object);
}

/** A name inside a sentence: only its first letter changes, "Động lượng của xe A" keeps its A. */
export const inSentence = (name: string) => name.charAt(0).toLocaleLowerCase("vi") + name.slice(1);

const SUPERSCRIPT: Record<string, string> = { "-": "⁻", "0": "⁰", "1": "¹", "2": "²", "3": "³", "4": "⁴", "5": "⁵", "6": "⁶", "7": "⁷", "8": "⁸", "9": "⁹" };
/** 6,661×10⁵; a number that stands still drops its idle zeros (5×10⁻²⁹), a running reading keeps its digits in place. */
function powerOfTen(value: number, decimals: number, still: boolean) {
  const [digits, exponent] = value.toExponential(decimals).split("e");
  return withComma(still ? String(Number(digits)) : digits) + "×10" + exponent.replace("+", "").split("").map(ch => SUPERSCRIPT[ch] ?? ch).join("");
}

/**
 * A reading of a quantity that changes while the run plays, like a digital meter: the number of decimals comes from the
 * quantity's own range (scale), not from each value, so the digits stay in place (3,750, not 3,75). Only the display is
 * rounded. A value too small for those decimals, or a range written with powers of ten, keeps its own significant digits.
 */
export function formatReading(value: number, significant: number, scale: number) {
  if (!Number.isFinite(value)) return "—";
  const magnitude = Math.abs(value);
  const tiny = magnitude > scale * 1e-9 && magnitude < scale * 1e-3;
  if (!(scale >= 1e-3 && scale < 1e5) || tiny)
    // three digits are enough at a glance and keep a card on one line; the table's fuller reading has them all
    return magnitude >= 1e5 || (magnitude < 1e-3 && magnitude > scale * 1e-9) ? powerOfTen(value, significant > 4 ? significant - 1 : 2, false) : formatNumber(value, significant, scale);
  const decimals = Math.max(0, significant - 1 - Math.floor(Math.log10(scale) + 1e-9));
  const text = value.toFixed(decimals);
  return withComma(Number(text) === 0 ? text.replace("-", "") : text);
}

const TIME_UNITS: Array<[number, string]> = [[31557600, "năm"], [86400, "ngày"], [3600, "h"], [60, "min"], [1, "s"],
  [1e-3, "ms"], [1e-6, "µs"], [1e-9, "ns"]];
const [SMALLEST_TIME_UNIT] = TIME_UNITS.slice(-1);
/** Unit that suits a whole run (e.g. 6000 s → h, 1.3e-7 s → ns). */
function timeUnitFor(durationSeconds: number): [number, string] {
  return TIME_UNITS.find(([size]) => durationSeconds / size >= 1) ?? SMALLEST_TIME_UNIT;
}
export function formatTime(seconds: number, durationSeconds: number, digits = 2) {
  const [size, unit] = timeUnitFor(durationSeconds);
  return withComma(String(Number((seconds / size).toFixed(digits)))) + " " + unit;
}
