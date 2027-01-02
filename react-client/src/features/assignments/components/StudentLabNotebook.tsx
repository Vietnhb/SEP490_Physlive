import { useEffect, useMemo, useState } from "react";
import { Button, Select } from "@radix-ui/themes";
import s from "./StudentWorkbench.module.css";
import LearningIcon from "../../../shared/ui/LearningIcon";
import { useSessionStore } from "../../../shared/auth/sessionStore";
import type { ExplorationTrial } from "../../../shared/types/physlive";
import { explorationTrials, fieldName, oneOfEachValue, sameValue, settingsKey, type LabFieldMeta, type LabTrial } from "../model/labTrials";
import { TrialChart } from "./TrialChart";
import { viNumber as number } from "../model/personalVersions";
import { inSentence, prettyUnit, sentenceCase } from "../../simulation/model/sceneModel";
import type { SimulationParameter } from "../../simulation/api/simulationUnderstandingApi";
import type { SolverTimeline } from "../../simulation/model/svgScene";

/** Kept per account: students share the school's computers. */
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
 * The student's lab notebook: a button that records the current run (the
 * parameter under study and the watched quantity at the end, its smallest and largest value), the table of runs, the
 * trend they show, and a way to put the table into the conclusion. Kept in this browser per account and assignment, and
 * handed in with the work. An investigation keeps one run for each value of the parameter, a free exploration every
 * run.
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
  onTrialsChange: (exploration: ExplorationTrial[]) => void;
  onRecorded: (settings: Record<string, number>) => void;
  onInsert: (text: string) => void;
}>) {
  const fields = useMemo(() => Object.keys(timeline?.frames.at(-1)?.values ?? {}).filter(key => !/(^|\.)(t|time|elapsed_time)$/i.test(key)), [timeline]);
  const teacherOutcome = outcomeKey?.replace(/^timeline\./, "");
  const [chosen, setChosen] = useState<string>("");
  // the names come in the plan's own order; a run solved again may list its values in another one
  const usual = useMemo(() => {
    const named = Object.keys(fieldMeta).filter(key => fields.includes(key));
    const frames = timeline?.frames ?? [];
    // a quantity that is back at zero when the motion ends (the height of a body that has landed) reads the same in every run
    const telling = named.find(key => Math.abs(frames.at(-1)?.values[key] ?? 0) > 0.01 * Math.max(...frames.map(frame => Math.abs(frame.values[key] ?? 0))));
    return telling ?? named[0] ?? fields[0] ?? "";
  }, [fieldMeta, fields, timeline]);
  const outcome = teacherOutcome && fields.includes(teacherOutcome) ? teacherOutcome : chosen || usual;
  const focus = parameters.find(parameter => parameter.name === focusKey) ?? parameters[0];
  const [allTrials, setTrials] = useState<LabTrial[]>(() => readTrials(assignmentId));
  const [shownFor, setShownFor] = useState(assignmentId);
  if (shownFor !== assignmentId) { setShownFor(assignmentId); setTrials(readTrials(assignmentId)); }
  useEffect(() => {
    try { globalThis.localStorage?.setItem(storageKey(assignmentId), JSON.stringify(allTrials)); } catch { /* private mode: the notebook lives for this page only */ }
  }, [assignmentId, allTrials]);
  // only an exploration hands its runs in; those of an investigation are the student's own scratch work
  const handedIn = useMemo(() => exploration ? explorationTrials(allTrials, parameters, fieldMeta) : [], [exploration, allTrials, parameters, fieldMeta]);
  useEffect(() => { onTrialsChange(handedIn); }, [handedIn, onTrialsChange]);

  if (!focus || !timeline || !outcome) return null;
  // an investigation reads each run against the quantity it was recorded for; an exploration counts every run, so all
  // of them stay in the table and show what the chosen quantity read then
  const trials = exploration
    ? allTrials.filter(trial => trial.settings).map(trial => (trial.field ?? outcome) === outcome ? trial
      : { ...trial, end: trial.observations?.[outcome] ?? Number.NaN, min: Number.NaN, max: Number.NaN })
    : oneOfEachValue(allTrials.filter(trial => (trial.field ?? outcome) === outcome));
  const meta = fieldMeta[outcome] ?? {};
  const outcomeName = fieldName(fieldMeta, outcome);
  const quantity = inSentence(outcomeName);
  const unit = withUnit(meta.unit);
  const focusName = sentenceCase(focus.label || focus.name);
  const focusLabel = inSentence(focusName);
  const focusUnit = withUnit(focus.unit);
  const series = timeline.frames.map(frame => frame.values[outcome]).filter((value): value is number => Number.isFinite(value));
  const current = values[focus.name] ?? focus.value;
  const tried = exploration ? "bộ thông số" : "giá trị";
  const settings = Object.fromEntries(parameters.map(parameter => [parameter.name, values[parameter.name] ?? parameter.value]));
  // in an investigation a slider that changes nothing in the reading does not make a new run of the same value
  const alreadyRecorded = trials.some(trial => exploration ? !trial.settings || settingsKey(trial.settings) === settingsKey(settings)
    : sameValue(trial, { value: current }) && trial.end === series.at(-1));
  /** The runs a row of the table stands for: an investigation keeps one for each value. */
  const sameRow = (trial: LabTrial, row: Pick<LabTrial, "id" | "value">) => exploration ? trial.id === row.id : (trial.field ?? outcome) === outcome && sameValue(trial, row);
  // a trend is only about one parameter: runs that also moved another slider do not show it
  const others = (trial: LabTrial) => settingsKey({ ...trial.settings, [focus.name]: 0 });
  const comparable = new Set(trials.map(others)).size <= 1;
  const trend = comparable && trials.every(trial => Number.isFinite(trial.end)) ? trendSentence(trials, focusLabel, quantity) : null;
  /** The least or greatest reading; one that is nothing beside the other is a zero the solver only came close to. */
  const reading = (value: number, { min, max }: LabTrial) => number(Math.abs(value) < 1e-5 * Math.max(Math.abs(min), Math.abs(max)) ? 0 : value);
  const setup = (trial: LabTrial) => exploration && trial.settings
    ? parameters.map(parameter => `${sentenceCase(parameter.label || parameter.name)} ${number(trial.settings![parameter.name])}${withUnit(parameter.unit)}`).join(" · ")
    : number(trial.value);

  const record = () => {
    if (!series.length) return;
    setTrials(list => [...(exploration ? list : list.filter(trial => !sameRow(trial, { id: 0, value: current }))), { id: Date.now(), field: outcome, value: current, end: series.at(-1)!, min: Math.min(...series), max: Math.max(...series), settings,
      observations: Object.fromEntries([outcome, ...fields.filter(key => key !== outcome)].map(key => [key, timeline.frames.at(-1)!.values[key]] as const).filter(([, value]) => Number.isFinite(value)).slice(0, 8)) }]);
    onRecorded(settings);
  };
  const tableText = () => [
    `Bảng số liệu: ${exploration ? "bộ thông số" : focusName + bracketed(focusUnit)} → ${outcomeName}${bracketed(unit)}`,
    ...[...trials].sort((a, b) => a.value - b.value).map((trial, index) =>
      `${index + 1}. ${exploration ? setup(trial) : `${focusName} = ${number(trial.value)}${focusUnit}`}: lúc kết thúc ${number(trial.end)}${unit} (nhỏ nhất ${reading(trial.min, trial)}, lớn nhất ${reading(trial.max, trial)})`),
    trend ? "Nhận xét: " + trend : "",
  ].filter(Boolean).join("\n");

  return <section className={s.part} aria-label="Sổ thí nghiệm">
    <div className={s.partHead}><h3>Sổ thí nghiệm</h3>{trials.length > 0 && <span>{trials.length} lần thử</span>}</div>
    {!teacherOutcome && fields.length > 1 && <label className={s.pick}><small>Đại lượng theo dõi</small>
      <Select.Root size="2" value={outcome} onValueChange={setChosen}><Select.Trigger aria-label="Đại lượng theo dõi" />
        <Select.Content position="popper">{fields.map(key => <Select.Item key={key} value={key}>{fieldName(fieldMeta, key)}{fieldMeta[key]?.unit ? ` (${fieldMeta[key]?.unit})` : ""}</Select.Item>)}</Select.Content></Select.Root></label>}
    <div className={s.now}>
      <div className={s.reading}>
        <span><small>{focusName}</small><strong>{number(current)}{focusUnit}</strong></span><i aria-hidden="true">→</i>
        <span><small>{outcomeName}, lúc kết thúc</small><strong>{number(series.at(-1) ?? Number.NaN)}{unit}</strong></span>
      </div>
      <Button type="button" size="2" onClick={record} disabled={busy || !series.length || alreadyRecorded}>{alreadyRecorded ? `Đã ghi, hãy thử ${tried} khác` : "Ghi lại lần thử"}</Button>
    </div>
    {trials.length > 0 ? <table className={s.runs}>
      <caption>{outcomeName}{bracketed(unit)} theo {exploration ? "bộ thông số" : focusLabel + bracketed(focusUnit)}</caption>
      <thead><tr><th scope="col">#</th><th scope="col">Đặt</th><th scope="col">Kết thúc</th><th scope="col">Nhỏ nhất</th><th scope="col">Lớn nhất</th><th scope="col"><span className="sr-only">Xóa</span></th></tr></thead>
      <tbody>{trials.map((trial, index) => <tr key={trial.id}>
        <td>{index + 1}</td><td>{setup(trial)}</td><td><strong>{number(trial.end)}</strong></td><td>{reading(trial.min, trial)}</td><td>{reading(trial.max, trial)}</td>
        <td><button type="button" aria-label={`Xóa lần thử ${index + 1}`} onClick={() => setTrials(list => list.filter(item => !sameRow(item, trial)))}>×</button></td>
      </tr>)}</tbody>
    </table> : <small>Kéo thanh trượt {exploration ? "bất kỳ" : `“${focusName}”`}, chờ mô phỏng chạy rồi bấm “Ghi lại lần thử”. Thử vài {tried} khác nhau để thấy quy luật{exploration ? "; các lần thử được gửi kèm bài nộp" : ". Sổ này để bạn nháp, không gửi cho giáo viên"}.</small>}
    {!exploration && <TrialChart points={trials.map(trial => ({ x: trial.value, y: trial.end }))} x={focusName + bracketed(focusUnit)} y={outcomeName + bracketed(unit)} />}
    {trend && <p className={s.trend}><LearningIcon name="activity" />{trend}</p>}
    {trials.length > 0 && <div className={s.links}>
      <button type="button" onClick={() => onInsert(tableText())}>Chèn bảng vào kết luận</button>
      <button type="button" data-quiet onClick={() => setTrials(list => exploration ? [] : list.filter(trial => (trial.field ?? outcome) !== outcome))}>Xóa các lần thử</button>
    </div>}
  </section>;
}
