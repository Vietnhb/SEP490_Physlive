import { useEffect, useMemo, useState } from "react";
import { Badge, Button, Heading, Progress, Select, Text } from "@radix-ui/themes";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import LearningIcon from "../../../shared/ui/LearningIcon";
import { useSessionStore } from "../../../shared/auth/sessionStore";
import type { ExplorationTrial, InvestigationTrial } from "../../../shared/types/physlive";
import { explorationTrials, fieldName, investigationTrials, settingsKey, type LabFieldMeta, type LabTrial } from "../model/labTrials";
import { viNumber as number } from "../model/personalVersions";
import { inSentence, prettyUnit, sentenceCase } from "../../simulation/model/sceneModel";
import type { SimulationParameter } from "../../simulation/api/simulationUnderstandingApi";
import type { SolverTimeline } from "../../simulation/model/svgScene";

/** Runs suggested to the student, never required: fewer do not show a pattern. */
const GOAL = 3;
/** Kept per account: students share the school's computers, and these runs are handed in with the work. */
const storageKey = (assignmentId: string) => `physlive.labNotebook.${useSessionStore.getState().user?.id ?? "guest"}.${assignmentId}`;

const bracketed = (unit: string) => unit && ` (${unit.trim()})`;
const withUnit = (unit: string | undefined) => { const shown = prettyUnit(unit ?? ""); return shown ? " " + shown : ""; };

function readTrials(assignmentId: string): LabTrial[] {
  try {
    const raw = globalThis.localStorage?.getItem(storageKey(assignmentId));
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.filter((trial): trial is LabTrial => typeof trial?.value === "number" && typeof trial?.end === "number") : [];
  } catch {
    return [];
  }
}

/** How the watched quantity follows the parameter across the recorded runs, in words a student can build on. */
function trendSentence(trials: LabTrial[], parameter: string, quantity: string): string | null {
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
 * The student's lab notebook: a goal with progress, a button that records the current run (the
 * parameter under study and the watched quantity at the end, its smallest and largest value), the table of runs, the
 * trend they show, and a way to put the table into the conclusion. Kept in this browser per account and assignment, and
 * handed in with the work. An investigation counts different values of one parameter, a free exploration different sets
 * of slider values.
 */
export function StudentLabNotebook({ assignmentId, parameters, values, timeline, fieldMeta, focusKey, outcomeKey, busy, exploration, onTrialsChange, onRecorded, onInsert }: Readonly<{
  assignmentId: string;
  parameters: SimulationParameter[];
  values: Record<string, number>;
  timeline: SolverTimeline | null | undefined;
  /** The solved quantities with the names the player and the task use. */
  fieldMeta: LabFieldMeta;
  /** The parameter the teacher asked to vary; the first adjustable one otherwise. */
  focusKey?: string;
  /** The quantity the teacher asked to watch ("timeline.car.v" or "car.v"); the student picks one otherwise. */
  outcomeKey?: string;
  /** True while the run is being solved again: a run in flight is not recorded. */
  busy: boolean;
  exploration: boolean;
  onTrialsChange: (investigation: InvestigationTrial[], exploration: ExplorationTrial[]) => void;
  onRecorded: (settings: Record<string, number>) => void;
  onInsert: (text: string) => void;
}>) {
  const reducedMotion = useReducedMotion();
  const fields = useMemo(() => Object.keys(timeline?.frames.at(-1)?.values ?? {}).filter(key => !/(^|\.)(t|time|elapsed_time)$/i.test(key)), [timeline]);
  const teacherOutcome = outcomeKey?.replace(/^timeline\./, "");
  const [chosen, setChosen] = useState<string>("");
  // the names come in the plan's own order; a run solved again may list its values in another one
  const usual = Object.keys(fieldMeta).find(key => fields.includes(key)) ?? fields[0] ?? "";
  const outcome = teacherOutcome && fields.includes(teacherOutcome) ? teacherOutcome : chosen || usual;
  const focus = parameters.find(parameter => parameter.name === focusKey) ?? parameters[0];
  const [allTrials, setTrials] = useState<LabTrial[]>(() => readTrials(assignmentId));
  const [shownFor, setShownFor] = useState(assignmentId);
  if (shownFor !== assignmentId) { setShownFor(assignmentId); setTrials(readTrials(assignmentId)); }
  useEffect(() => {
    try { globalThis.localStorage?.setItem(storageKey(assignmentId), JSON.stringify(allTrials)); } catch { /* private mode: the notebook lives for this page only */ }
  }, [assignmentId, allTrials]);
  const handedIn = useMemo(() => ({
    investigation: focus && outcome ? investigationTrials(allTrials, focus, outcome, fieldMeta) : [],
    exploration: explorationTrials(allTrials, parameters, fieldMeta),
  }), [allTrials, focus, outcome, parameters, fieldMeta]);
  useEffect(() => {
    onTrialsChange(exploration ? [] : handedIn.investigation, exploration ? handedIn.exploration : []);
  }, [exploration, handedIn, onTrialsChange]);

  if (!focus || !timeline || !outcome) return null;
  // an investigation reads each run against the quantity it was recorded for; an exploration counts every run, so all
  // of them stay in the table and show what the chosen quantity read then
  const trials = exploration
    ? allTrials.filter(trial => trial.settings).map(trial => (trial.field ?? outcome) === outcome ? trial
      : { ...trial, end: trial.observations?.[outcome] ?? Number.NaN, min: Number.NaN, max: Number.NaN })
    : allTrials.filter(trial => (trial.field ?? outcome) === outcome);
  const meta = fieldMeta[outcome] ?? {};
  const outcomeName = fieldName(fieldMeta, outcome);
  const quantity = inSentence(outcomeName);
  const unit = withUnit(meta.unit);
  const focusName = sentenceCase(focus.label || focus.name);
  const focusLabel = inSentence(focusName);
  const focusUnit = withUnit(focus.unit);
  const series = timeline.frames.map(frame => frame.values[outcome]).filter((value): value is number => Number.isFinite(value));
  const current = values[focus.name] ?? focus.value;
  const distinct = exploration ? handedIn.exploration.length : handedIn.investigation.length;
  const done = distinct >= GOAL;
  const settings = Object.fromEntries(parameters.map(parameter => [parameter.name, values[parameter.name] ?? parameter.value]));
  const alreadyRecorded = trials.some(trial => trial.value === current && (exploration || trial.end === series.at(-1))
    && (!trial.settings || settingsKey(trial.settings) === settingsKey(settings)));
  // a trend is only about one parameter: runs that also moved another slider do not show it
  const others = (trial: LabTrial) => settingsKey({ ...trial.settings, [focus.name]: 0 });
  const comparable = new Set(trials.map(others)).size <= 1;
  const trend = comparable && trials.every(trial => Number.isFinite(trial.end)) ? trendSentence(trials, focusLabel, quantity) : null;
  const setup = (trial: LabTrial) => exploration && trial.settings
    ? parameters.map(parameter => `${sentenceCase(parameter.label || parameter.name)} ${number(trial.settings![parameter.name])}${withUnit(parameter.unit)}`).join(" · ")
    : number(trial.value);

  const record = () => {
    if (!series.length) return;
    setTrials(list => [...list, { id: Date.now(), field: outcome, value: current, end: series.at(-1)!, min: Math.min(...series), max: Math.max(...series), settings,
      observations: Object.fromEntries([outcome, ...fields.filter(key => key !== outcome)].map(key => [key, timeline.frames.at(-1)!.values[key]] as const).filter(([, value]) => Number.isFinite(value)).slice(0, 8)) }]);
    onRecorded(settings);
  };
  const tableText = () => [
    `Bảng số liệu: ${exploration ? "bộ thông số" : focusName + bracketed(focusUnit)} → ${outcomeName}${bracketed(unit)}`,
    ...[...trials].sort((a, b) => a.value - b.value).map((trial, index) =>
      `${index + 1}. ${exploration ? setup(trial) : `${focusName} = ${number(trial.value)}${focusUnit}`}: lúc kết thúc ${number(trial.end)}${unit} (nhỏ nhất ${number(trial.min)}, lớn nhất ${number(trial.max)})`),
    trend ? "Nhận xét: " + trend : "",
  ].filter(Boolean).join("\n");

  return <section className="student-notebook" aria-label="Sổ thí nghiệm">
    <header className="student-panel-heading"><Heading as="h2" size="4"><LearningIcon name="book" /> Sổ thí nghiệm</Heading>
      <Badge color={done ? "green" : "amber"} size="2">{done ? "Đủ dữ liệu" : `${Math.min(distinct, GOAL)}/${GOAL} lần thử`}</Badge></header>
    <div className="student-notebook-goal">
      <Text as="p" size="2"><strong>Gợi ý:</strong> thử ít nhất {GOAL} {exploration ? "bộ thông số khác nhau" : <>giá trị khác nhau của <strong>{focusLabel}</strong></>}, mỗi lần bấm “Ghi lại lần thử”. Các lần thử được gửi kèm bài nộp.</Text>
      <Progress size="2" value={Math.min(distinct, GOAL) / GOAL * 100} color={done ? "green" : "amber"} aria-label="Tiến độ nhiệm vụ" />
    </div>
    {!teacherOutcome && fields.length > 1 && <label className="student-notebook-pick"><Text size="2" color="gray">Đại lượng theo dõi</Text>
      <Select.Root size="2" value={outcome} onValueChange={setChosen}><Select.Trigger aria-label="Đại lượng theo dõi" />
        <Select.Content position="popper">{fields.map(key => <Select.Item key={key} value={key}>{fieldName(fieldMeta, key)}{fieldMeta[key]?.unit ? ` (${fieldMeta[key]?.unit})` : ""}</Select.Item>)}</Select.Content></Select.Root></label>}
    <div className="student-notebook-now">
      <span><small>{focusName}</small><strong>{number(current)}{focusUnit}</strong></span>
      <span aria-hidden="true">→</span>
      <span><small>{outcomeName} lúc kết thúc</small><strong>{number(series.at(-1) ?? Number.NaN)}{unit}</strong></span>
      <Button type="button" size="2" onClick={record} disabled={busy || !series.length || alreadyRecorded}><LearningIcon name="check" />{alreadyRecorded ? "Đã ghi lần này" : "Ghi lại lần thử"}</Button>
    </div>
    {trials.length > 0 ? <table className="student-notebook-table">
      <thead><tr><th scope="col">#</th><th scope="col">{exploration ? "Bộ thông số" : `${focusName}${bracketed(focusUnit)}`}</th><th scope="col">Lúc kết thúc{bracketed(unit)}</th><th scope="col">Nhỏ nhất</th><th scope="col">Lớn nhất</th><th scope="col"><span className="sr-only">Xoá</span></th></tr></thead>
      <tbody><AnimatePresence initial={false}>{trials.map((trial, index) => <motion.tr key={trial.id} layout={!reducedMotion}
        initial={reducedMotion ? false : { opacity: 0, backgroundColor: "rgba(34,197,94,.18)" }} animate={{ opacity: 1, backgroundColor: "rgba(0,0,0,0)" }} exit={{ opacity: 0 }} transition={{ duration: .5 }}>
        <td>{index + 1}</td><td>{setup(trial)}</td><td><strong>{number(trial.end)}</strong></td><td>{number(trial.min)}</td><td>{number(trial.max)}</td>
        <td><button type="button" className="student-notebook-remove" aria-label={`Xoá lần thử ${index + 1}`} onClick={() => setTrials(list => list.filter(item => item.id !== trial.id))}>×</button></td>
      </motion.tr>)}</AnimatePresence></tbody>
    </table> : <Text as="p" size="2" color="gray">Chưa có lần thử nào. Kéo thanh trượt {exploration ? "bất kỳ" : `“${focusName}”`}, chờ mô phỏng chạy rồi bấm “Ghi lại lần thử”.</Text>}
    <AnimatePresence>{trend && <motion.p key={trend} className={`student-notebook-trend${done ? " is-done" : ""}`} initial={reducedMotion ? false : { opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}>
      <LearningIcon name="activity" /> {trend}</motion.p>}</AnimatePresence>
    {trials.length > 0 && <div className="student-notebook-actions">
      <Button type="button" size="2" variant="soft" onClick={() => onInsert(tableText())}><LearningIcon name="edit" />Chèn bảng vào kết luận</Button>
      <Button type="button" size="2" variant="ghost" color="gray" onClick={() => setTrials(list => exploration ? [] : list.filter(trial => (trial.field ?? outcome) !== outcome))}>Xoá các lần thử này</Button>
    </div>}
  </section>;
}
