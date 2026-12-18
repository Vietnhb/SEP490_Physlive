import { useEffect, useMemo, useState } from "react";
import { Badge, Button, Heading, Progress, Select, Text } from "@radix-ui/themes";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import LearningIcon from "../../../shared/ui/LearningIcon";
import type { SimulationParameter } from "../../simulation/api/simulationUnderstandingApi";
import type { SolverTimeline } from "../../simulation/model/svgScene";

type FieldMeta = Record<string, { label?: string; unit?: string; participantLabel?: string }>;
/** One recorded run: the value of the parameter under study and what the watched quantity did over the run. */
type Trial = { id: number; field?: string; value: number; end: number; min: number; max: number };

const GOAL = 3;
const storageKey = (assignmentId: string) => "physlive.labNotebook." + assignmentId;

/** "Động lượng · Xe 1": a quantity named with its object, so the car's momentum and the wall's are told apart. */
const fieldName = (meta: FieldMeta, key: string) => {
  const entry = meta[key] ?? {};
  const label = entry.label ? entry.label.charAt(0).toLocaleUpperCase("vi") + entry.label.slice(1) : key;
  return entry.participantLabel ? `${label} · ${entry.participantLabel}` : label;
};

const number = (value: number) => Number.isFinite(value) ? Number(value.toPrecision(4)).toLocaleString("vi-VN") : "—";

function readTrials(assignmentId: string): Trial[] {
  try {
    const raw = globalThis.localStorage?.getItem(storageKey(assignmentId));
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.filter((trial): trial is Trial => typeof trial?.value === "number" && typeof trial?.end === "number") : [];
  } catch {
    return [];
  }
}

/** How the watched quantity follows the parameter across the recorded runs, in words a student can build on. */
function trendSentence(trials: Trial[], parameter: string, quantity: string): string | null {
  const byValue = [...new Map(trials.map(trial => [trial.value, trial])).values()].sort((a, b) => a.value - b.value);
  if (byValue.length < 2) return null;
  const steps = byValue.slice(1).map((trial, index) => trial.end - byValue[index].end);
  const scale = Math.max(...byValue.map(trial => Math.abs(trial.end)), 1e-12);
  const flat = steps.every(step => Math.abs(step) <= scale * 1e-3);
  if (flat) return `Khi thay đổi ${parameter}, ${quantity} lúc kết thúc gần như không đổi.`;
  if (steps.every(step => step > 0)) return `Khi tăng ${parameter}, ${quantity} lúc kết thúc tăng theo.`;
  if (steps.every(step => step < 0)) return `Khi tăng ${parameter}, ${quantity} lúc kết thúc giảm dần.`;
  return `Khi thay đổi ${parameter}, ${quantity} lúc kết thúc thay đổi không đều — hãy thử thêm vài giá trị ở giữa.`;
}

/**
 * The student's lab notebook for an investigation: a goal with progress, a button that records the current run (the
 * parameter under study and the watched quantity at the end, its smallest and largest value), the table of runs, the
 * trend they show, and a way to put the table into the conclusion. Kept in this browser only, per assignment.
 */
export function StudentLabNotebook({ assignmentId, parameters, values, timeline, fieldMeta, focusKey, outcomeKey, busy, onInsert }: Readonly<{
  assignmentId: string;
  parameters: SimulationParameter[];
  values: Record<string, number>;
  timeline: SolverTimeline | null | undefined;
  fieldMeta: FieldMeta;
  /** The parameter the teacher asked to vary; the first adjustable one otherwise. */
  focusKey?: string;
  /** The quantity the teacher asked to watch ("timeline.car.v" or "car.v"); the student picks one otherwise. */
  outcomeKey?: string;
  /** True while the run is being solved again: a run in flight is not recorded. */
  busy: boolean;
  onInsert: (text: string) => void;
}>) {
  const reducedMotion = useReducedMotion();
  const fields = useMemo(() => Object.keys(timeline?.frames.at(-1)?.values ?? {}).filter(key => !/(^|\.)(t|time|elapsed_time)$/i.test(key)), [timeline]);
  const teacherOutcome = outcomeKey?.replace(/^timeline\./, "");
  const [chosen, setChosen] = useState<string>("");
  const outcome = teacherOutcome && fields.includes(teacherOutcome) ? teacherOutcome : chosen || fields[0] || "";
  const focus = parameters.find(parameter => parameter.name === focusKey) ?? parameters[0];
  const [allTrials, setTrials] = useState<Trial[]>(() => readTrials(assignmentId));
  const [shownFor, setShownFor] = useState(assignmentId);
  if (shownFor !== assignmentId) { setShownFor(assignmentId); setTrials(readTrials(assignmentId)); }
  useEffect(() => {
    try { globalThis.localStorage?.setItem(storageKey(assignmentId), JSON.stringify(allTrials)); } catch { /* private mode: the notebook lives for this page only */ }
  }, [assignmentId, allTrials]);

  if (!focus || !timeline || !outcome) return null;
  // each run is read against the quantity it was recorded for; another quantity keeps its own runs
  const trials = allTrials.filter(trial => (trial.field ?? outcome) === outcome);
  const meta = fieldMeta[outcome] ?? {};
  const outcomeName = fieldName(fieldMeta, outcome);
  const quantity = outcomeName.toLocaleLowerCase("vi");
  const unit = meta.unit ? " " + meta.unit : "";
  const focusLabel = (focus.label || focus.name).toLocaleLowerCase("vi");
  const focusUnit = focus.unit ? " " + focus.unit : "";
  const series = timeline.frames.map(frame => frame.values[outcome]).filter((value): value is number => Number.isFinite(value));
  const current = values[focus.name] ?? focus.value;
  const distinct = new Set(trials.map(trial => trial.value)).size;
  const done = distinct >= GOAL;
  const alreadyRecorded = trials.some(trial => trial.value === current && trial.end === series.at(-1));
  const trend = trendSentence(trials, focusLabel, quantity);

  const record = () => {
    if (!series.length) return;
    setTrials(list => [...list, { id: Date.now(), field: outcome, value: current, end: series.at(-1)!, min: Math.min(...series), max: Math.max(...series) }]);
  };
  const tableText = () => [
    `Bảng số liệu (${focus.label || focus.name}${focusUnit} → ${outcomeName}${unit}):`,
    ...[...trials].sort((a, b) => a.value - b.value).map((trial, index) =>
      `${index + 1}. ${focus.label || focus.name} = ${number(trial.value)}${focusUnit}: lúc kết thúc ${number(trial.end)}${unit} (nhỏ nhất ${number(trial.min)}, lớn nhất ${number(trial.max)})`),
    trend ? "Nhận xét: " + trend : "",
  ].filter(Boolean).join("\n");

  return <section className="student-notebook" aria-label="Sổ thí nghiệm">
    <header className="student-panel-heading"><Heading as="h2" size="4"><LearningIcon name="book" /> Sổ thí nghiệm</Heading>
      <Badge color={done ? "green" : "amber"} size="2">{done ? "Đủ dữ liệu" : `${Math.min(distinct, GOAL)}/${GOAL} giá trị`}</Badge></header>
    <div className="student-notebook-goal">
      <Text as="p" size="2"><strong>Nhiệm vụ:</strong> thử ít nhất {GOAL} giá trị khác nhau của <strong>{focusLabel}</strong>, mỗi lần bấm “Ghi lại lần thử”.</Text>
      <Progress size="2" value={Math.min(distinct, GOAL) / GOAL * 100} color={done ? "green" : "amber"} aria-label="Tiến độ nhiệm vụ" />
    </div>
    {!teacherOutcome && fields.length > 1 && <label className="student-notebook-pick"><Text size="2" color="gray">Đại lượng theo dõi</Text>
      <Select.Root size="2" value={outcome} onValueChange={setChosen}><Select.Trigger aria-label="Đại lượng theo dõi" />
        <Select.Content position="popper">{fields.map(key => <Select.Item key={key} value={key}>{fieldName(fieldMeta, key)}{fieldMeta[key]?.unit ? ` (${fieldMeta[key]?.unit})` : ""}</Select.Item>)}</Select.Content></Select.Root></label>}
    <div className="student-notebook-now">
      <span><small>{focus.label || focus.name}</small><strong>{number(current)}{focusUnit}</strong></span>
      <span aria-hidden="true">→</span>
      <span><small>{outcomeName} lúc kết thúc</small><strong>{number(series.at(-1) ?? Number.NaN)}{unit}</strong></span>
      <Button type="button" size="2" onClick={record} disabled={busy || !series.length || alreadyRecorded}><LearningIcon name="check" />{alreadyRecorded ? "Đã ghi lần này" : "Ghi lại lần thử"}</Button>
    </div>
    {trials.length > 0 ? <table className="student-notebook-table">
      <thead><tr><th scope="col">#</th><th scope="col">{focus.label || focus.name}{focusUnit}</th><th scope="col">Lúc kết thúc{unit}</th><th scope="col">Nhỏ nhất</th><th scope="col">Lớn nhất</th><th scope="col"><span className="sr-only">Xoá</span></th></tr></thead>
      <tbody><AnimatePresence initial={false}>{trials.map((trial, index) => <motion.tr key={trial.id} layout={!reducedMotion}
        initial={reducedMotion ? false : { opacity: 0, backgroundColor: "rgba(34,197,94,.18)" }} animate={{ opacity: 1, backgroundColor: "rgba(0,0,0,0)" }} exit={{ opacity: 0 }} transition={{ duration: .5 }}>
        <td>{index + 1}</td><td>{number(trial.value)}</td><td><strong>{number(trial.end)}</strong></td><td>{number(trial.min)}</td><td>{number(trial.max)}</td>
        <td><button type="button" className="student-notebook-remove" aria-label={`Xoá lần thử ${index + 1}`} onClick={() => setTrials(list => list.filter(item => item.id !== trial.id))}>×</button></td>
      </motion.tr>)}</AnimatePresence></tbody>
    </table> : <Text as="p" size="2" color="gray">Chưa có lần thử nào. Kéo thanh trượt “{focus.label || focus.name}”, chờ mô phỏng chạy rồi bấm “Ghi lại lần thử”.</Text>}
    <AnimatePresence>{trend && <motion.p key={trend} className={`student-notebook-trend${done ? " is-done" : ""}`} initial={reducedMotion ? false : { opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}>
      <LearningIcon name="activity" /> {trend}</motion.p>}</AnimatePresence>
    {trials.length > 0 && <div className="student-notebook-actions">
      <Button type="button" size="2" variant="soft" onClick={() => onInsert(tableText())}><LearningIcon name="edit" />Chèn bảng vào kết luận</Button>
      <Button type="button" size="2" variant="ghost" color="gray" onClick={() => setTrials(list => list.filter(trial => (trial.field ?? outcome) !== outcome))}>Xoá các lần thử này</Button>
    </div>}
  </section>;
}
