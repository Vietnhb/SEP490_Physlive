import { ShimmerBlock } from "../../../shared/ui/Shimmer";
import { missedDeadline } from "../model/assignmentDeadline";
import { useMediaQuery } from "../../../shared/hooks/useMediaQuery";
import { useAssignmentClock } from "../../../shared/hooks/useAssignmentClock";
import { Badge, Button, Callout, Heading, IconButton, Text, TextArea } from "@radix-ui/themes";
import s from "./StudentWorkbench.module.css";
import PhysicsScene from "../../simulation/components/BackendSimulationView";
import LearningIcon from "../../../shared/ui/LearningIcon";
import type { Assignment, AssignmentActivityType, ExplorationTrial, Simulation } from "../../../shared/types/physlive";
import SavedScene from "../../simulation/components/SavedScene";
import { FormulaReview, SimulationParameterControl } from "../../simulation/components/SimulationReview";
import { useStudentSceneLab } from "../hooks/useStudentSceneLab";
import { TeacherReplies } from "./TeacherReplies";
import { StudentLabNotebook } from "./StudentLabNotebook";
import { labFields } from "../model/labTrials";
import { hasSavedScene } from "../../simulation/api/simulationUnderstandingApi";
import { interpolateAtTime, learningSeries, numberLabel, type LearningControl } from "../../simulation/model/learningModel";
import { StudentParameterPanel } from "./StudentParameterPanel";
import { StudentSlider } from "./StudentSlider";
import type { VectorVisibility } from "../model/studentTypes";
import { AssignmentCover } from "./AssignmentCover";
import { physicsField } from "../../library/model/physicsTopic";
import { assignmentKind, dueDistance, dueMoment } from "../model/assignmentPresentation";
import { activityLabels } from "../model/activityLabels";
import { studentVersion, viNumber } from "../model/personalVersions";
import { PersonalTicket } from "./PersonalTicket";
import { PersonalIcon } from "./PersonalIcon";
import { useMemo, useState } from "react";
import { inSentence, prettyUnit, sentenceCase, taskName, type SceneObservable } from "../../simulation/model/sceneModel";
import { DecimalField } from "../../../shared/ui/DecimalInput";
import { gradeText } from "../../../shared/lib/decimal";
import { dayTimeText } from "../../../shared/lib/dateText";

type AssignmentWorkbenchProps = {
  assignment: Assignment;
  activityType: AssignmentActivityType;
  estimatedValue: string;
  onEstimatedValueChange: (value: string) => void;
  onRetrySimulation: () => void;
  predictionSubmitted: boolean;
  submittedPredictionText: string;
  predictionInput: string;
  reasoningInput: string;
  isSubmittingPrediction: boolean;
  predictionError: string;
  assignmentSubmitted: boolean;
  conclusionInput: string;
  isSubmittingAssignment: boolean;
  submissionError: string;
  simulation: Simulation | null;
  time: number;
  seekRevision: number;
  simLoading: boolean;
  simError: string;
  frame: number;
  playing: boolean;
  vectors: VectorVisibility;
  parameterControls: LearningControl[];
  parameterInitialValues: Record<string, number>;
  parameterDraft: Record<string, string>;
  parameterError: string;
  explorationTrials: ExplorationTrial[];
  teacherPrompt: string;
  onBack: () => void;
  onSubmitPrediction: (event: React.FormEvent<HTMLFormElement>) => void;
  onSubmitAssignment: (event: React.FormEvent<HTMLFormElement>) => void;
  onConclusionChange: (value: string) => void;
  onPredictionChange: (value: string) => void;
  onReasoningChange: (value: string) => void;
  onToggleVector: (key: keyof VectorVisibility) => void;
  onTogglePlaying: () => void;
  onReset: () => void;
  onPlayToTime: (time: number) => void;
  onSeekTime: (time: number) => void;
  onTimeChange: (time: number) => void;
  onPlaybackEnd: () => void;
  onTrialsChange: (exploration: ExplorationTrial[]) => void;
  onTrialRecorded: (settings: Record<string, number>) => void;
  onParameterChange: (key: string, value: string) => void;
  onParameterReset: () => void;
};

/** Where the student is: 0 predicting, 1 observing, 2 writing the conclusion, 3 handed in. */
function progressStep(submitted: boolean, predicted: boolean, conclusion: string) {
  if (submitted) return 3;
  if (!predicted) return 0;
  return conclusion.trim() ? 2 : 1;
}

function stepClass(index: number, active: number) {
  if (index < active) return s.isDone;
  return index === active ? s.isCurrent : "";
}

/** The grade and the teacher's comment, once there is one. */
function AssignmentResult({ assignment }: Readonly<{ assignment: Assignment }>) {
  const graded = assignment.score != null && !assignment.retryAllowed;
  const confirmed = assignment.gradingStatus === "TEACHER_CONFIRMED";
  // work waiting to be redone shows the comment in the notice at the top
  if (assignment.retryAllowed || (!graded && !assignment.feedback)) return null;
  return <section className={s.part} aria-label="Kết quả bài tập">
    {graded && <div className={s.score}><strong>{gradeText(assignment.score)}<small>/{gradeText(assignment.maxScore ?? 10)}</small></strong><Badge color={confirmed ? "green" : "amber"} size="2">{confirmed ? "Đã xác nhận" : "Tạm tính · Chờ xác nhận"}</Badge></div>}
    {assignment.feedback && <div><small>Nhận xét của giáo viên</small><p>{assignment.feedback}</p></div>}
  </section>;
}

const tidy = (value: number) => Number(value.toFixed(10));

/** A slider value kept out of the locked range around the mystery value: the nearest step the server takes, on the side it was moved to. */
function outsideLock(value: number, parameter: { min?: number; max?: number; step?: number }, mystery: { value: number; window: number }) {
  const open = (point: number) => Math.abs(point - mystery.value) >= mystery.window; // the server's own rule
  if (open(value)) return value;
  const { min = -Infinity, max = Infinity } = parameter;
  const step = parameter.step && parameter.step > 0 ? parameter.step : mystery.window / 10;
  const base = Number.isFinite(min) ? min : 0;
  const start = Math.round((value - base) / step);
  const search = (direction: 1 | -1) => {
    for (let index = start; ; index += direction) {
      const point = tidy(base + index * step);
      if (point < min || point > max) return null;
      if (open(point)) return point;
    }
  };
  return (value < mystery.value ? search(-1) ?? search(1) : search(1) ?? search(-1)) ?? value;
}

export function AssignmentWorkbench({
  assignment,
  activityType,
  estimatedValue,
  onEstimatedValueChange,
  onRetrySimulation,
  predictionSubmitted,
  submittedPredictionText,
  predictionInput,
  reasoningInput,
  isSubmittingPrediction,
  predictionError,
  assignmentSubmitted,
  conclusionInput,
  isSubmittingAssignment,
  submissionError,
  simulation,
  time,
  seekRevision,
  simLoading,
  simError,
  frame,
  playing,
  vectors,
  parameterControls,
  parameterInitialValues,
  parameterDraft,
  parameterError,
  explorationTrials,
  teacherPrompt,
  onBack,
  onSubmitPrediction,
  onSubmitAssignment,
  onConclusionChange,
  onPredictionChange,
  onReasoningChange,
  onToggleVector,
  onTogglePlaying,
  onReset,
  onPlayToTime,
  onSeekTime,
  onTimeChange,
  onPlaybackEnd,
  onTrialsChange,
  onTrialRecorded,
  onParameterChange,
  onParameterReset,
}: Readonly<AssignmentWorkbenchProps>) {
  const savedScene = simulation && hasSavedScene(simulation.result) ? simulation.result : null;
  // the sliders of a saved scene, like the teacher's; a measurement keeps the values its answer was computed with
  const measuring = activityType === "MEASUREMENT";
  const version = studentVersion(assignment.personal);
  const mystery = version?.challenge && typeof version.challenge.value === "number" ? version.challenge as Required<NonNullable<typeof version.challenge>> : null;
  const lab = useStudentSceneLab(assignment.id, savedScene, measuring, version?.values);
  const [mysteryHit, setMysteryHit] = useState(false);
  // the readings and the data tables of the player go under its controls and under the sliders
  const oneColumn = useMediaQuery("(max-width: 980px)"); // the width at which .work folds
  const [readingsSlot, setReadingsSlot] = useState<HTMLElement | null>(null);
  const [dataSlot, setDataSlot] = useState<HTMLElement | null>(null);
  const questions = typeof assignment.questions === "object" ? assignment.questions : null;
  const measurement = questions?.measurement;
  const investigation = questions?.investigation;
  // the notebook calls each quantity what the player and the task call it
  const spec = savedScene?.simulationSpec;
  const { outcomeSource, outcomeLabel } = investigation ?? {};
  const fields = useMemo(() => labFields((spec?.solverFieldMeta ?? {}) as Parameters<typeof labFields>[0], (spec?.observables ?? []) as SceneObservable[],
    outcomeSource ? { key: outcomeSource.replace(/^timeline\./, ""), label: outcomeLabel } : undefined), [spec, outcomeSource, outcomeLabel]);
  const [savedScenePlayback, setSavedScenePlayback] = useState<{ assignmentId: string; target: number; revision: number } | null>(null);
  const displayedSeries = simulation
    ? learningSeries(simulation).map((series) => ({
        series,
        value: interpolateAtTime(simulation.time, series.data, time),
      }))
    : [];

  const kind = assignmentKind(assignment);
  const steps = activityType === "PREDICT_OBSERVE_EXPLAIN"
    ? ["Dự đoán", "Quan sát", "Giải thích"]
    : ["Đọc nhiệm vụ", activityType === "MEASUREMENT" ? "Đo đại lượng" : "Khảo sát", "Kết luận"];
  const deadlineNow = useAssignmentClock([assignment.dueAt]);
  const missed = missedDeadline(assignment, deadlineNow);
  // the teacher closed it: what is written stays, but nothing can be sent until it is opened again
  const closed = assignment.status === "CLOSED" && !assignmentSubmitted && !missed;
  const waiting = !assignmentSubmitted && !missed && !closed;
  const activeStep = progressStep(assignmentSubmitted, predictionSubmitted, conclusionInput);
  // a prompt the title already repeats word for word is not shown twice
  const sameText = (a: string, b: string) => a.trim().replace(/\s+/g, " ") === b.trim().replace(/\s+/g, " ");
  const promptParagraphs = [assignment.description && assignment.description !== teacherPrompt ? assignment.description : "", teacherPrompt]
    .filter(text => text?.trim() && !sameText(text, assignment.title));
  const goToMeasurementTime = measurement && simulation ? () => {
    if (savedScene) {
      setSavedScenePlayback(previous => ({ assignmentId: assignment.id, target: measurement.sampleTime, revision: (previous?.revision ?? 0) + 1 }));
    } else onPlayToTime(measurement.sampleTime);
  } : undefined;
  const playToTime = savedScenePlayback?.assignmentId === assignment.id ? savedScenePlayback : undefined;

  const renderSimulation = () => {
    if (simLoading) return <ShimmerBlock height={380} label="Đang tải mô phỏng…" />;
    if (simError) return <div className="student-simulation-state" role="alert"><Text as="p" color="red">{simError}</Text><Button type="button" variant="soft" onClick={onRetrySimulation}>Thử lại</Button></div>;
    if (savedScene) return <div className={s.scene} aria-busy={lab.recomputing}>
      <SavedScene scene={savedScene} run={lab.run ? { solverTimeline: lab.run.timeline, presentation: lab.run.presentation, validation: lab.run.validation, parameters: lab.values } : null} reference={lab.reference}
        playToTime={playToTime} readoutsTarget={readingsSlot} chartsTarget={dataSlot} />
    </div>;
    if (!simulation) return <div className="student-simulation-state"><Text color="gray">Không có dữ liệu mô phỏng.</Text></div>;
    return <>
          <div className="student-simulation-stage"><PhysicsScene simulation={simulation} index={frame} overlays={vectors} time={time} seekRevision={seekRevision} playing={playing} onTimeChange={onTimeChange} onPlaybackEnd={onPlaybackEnd} /></div>
          <div className="student-playback-controls"><Button type="button" onClick={onTogglePlaying}><LearningIcon name={playing ? "pause" : "play"} />{playing ? "Tạm dừng" : "Chạy"}</Button><IconButton type="button" variant="soft" onClick={onReset} aria-label="Tua mô phỏng về đầu"><LearningIcon name="reset" /></IconButton><StudentSlider label="Thời điểm mô phỏng" min={simulation.time[0] ?? 0} max={simulation.time.at(-1) ?? 1} step={0.001} value={[time]} disabled={simulation.time.length < 2} onValueChange={values => onSeekTime(values[0])} /><Text asChild size="2" color="gray"><output>{time.toFixed(2).replace(".", ",")} s</output></Text></div>
          <section className="student-readouts" aria-label="Đại lượng tại thời điểm đang xem"><header><Heading as="h3" size="3">Đại lượng tức thời</Heading><Badge color="cyan">t = {numberLabel(time, 2)} s</Badge></header><dl>{displayedSeries.map(({ series, value }) => <div key={series.key}><dt><span style={{ background: series.color }} aria-hidden="true" />{series.label}</dt><dd>{numberLabel(value, 3)} <small>{series.unit}</small></dd></div>)}</dl>{displayedSeries.length === 0 && <Text as="p" color="gray" size="2">Chưa có dữ liệu tại thời điểm này.</Text>}</section>
        </>;
  };

  const answerLabel = (() => {
    if (measuring) return `Kết quả đo${measurement?.unit ? ` (${measurement.unit})` : ""}`;
    return mystery ? `Đáp số khi ${inSentence(mystery.label)} = ${viNumber(mystery.value, 6)} ${prettyUnit(mystery.unit)}` : "";
  })();
  const renderHandedIn = () => <section className={s.part} aria-live="polite">
    <div className={s.sent}><span aria-hidden="true"><LearningIcon name="check" /></span><div><h3>Đã nộp bài</h3>{assignment.completedAt && <small>{dayTimeText(assignment.completedAt)}{assignment.gradingStatus === "TEACHER_CONFIRMED" ? "" : " · chờ giáo viên chấm"}</small>}</div></div>
    {typeof assignment.predictions?.estimatedValue === "number" && answerLabel && <div><small>{answerLabel}</small><p className={s.target}>{viNumber(assignment.predictions.estimatedValue, 6)}{measuring && measurement?.unit ? " " + measurement.unit : ""}</p></div>}
    <div><small>Kết luận</small><p>{conclusionInput}</p></div>
  </section>;
  const renderAnswer = () => <form className={s.part} onSubmit={onSubmitAssignment}>
    <h3>{activityType === "PREDICT_OBSERVE_EXPLAIN" ? "Giải thích" : "Kết luận"}</h3>
    {answerLabel && <div className={s.field}><label htmlFor="student-final-measurement">{answerLabel} <b aria-hidden="true">*</b></label>
      <DecimalField id="student-final-measurement" size="3" required value={estimatedValue} placeholder={measuring ? "Ví dụ 12,5" : "Suy ra từ quy luật bạn tìm được"} onValueChange={onEstimatedValueChange} disabled={isSubmittingAssignment} /></div>}
    <div className={s.field}><label htmlFor="student-conclusion">{activityType === "PREDICT_OBSERVE_EXPLAIN" ? "So sánh với dự đoán và giải thích" : "Điều bạn rút ra"} <b aria-hidden="true">*</b></label>
      <TextArea id="student-conclusion" size="3" rows={6} resize="vertical" required maxLength={4000} value={conclusionInput} onChange={event => onConclusionChange(event.target.value)} disabled={isSubmittingAssignment} /></div>
    {submissionError && <p className={s.problem} role="alert">{submissionError}</p>}
    <div className={s.submit}>
      <Button type="submit" size="3" loading={isSubmittingAssignment} disabled={closed || isSubmittingAssignment || !conclusionInput.trim() || (Boolean(answerLabel) && !estimatedValue.trim())}>{isSubmittingAssignment ? "Đang nộp…" : "Nộp bài"}</Button>
      {(conclusionInput.trim() || estimatedValue.trim()) && <small>Phần đang viết được giữ trên máy này, tải lại trang không mất.</small>}
    </div>
  </form>;

  type SceneParameter = NonNullable<typeof savedScene>["parameters"][number];
  // the mystery value stays a mystery: the run near it is never solved, the student has to work it out
  const updateParameter = (parameter: SceneParameter, value: number) => {
    const allowed = mystery && parameter.name === mystery.name ? outsideLock(value, parameter, mystery) : value;
    setMysteryHit(allowed !== value);
    lab.update(parameter, allowed);
  };
  const isOwn = (parameter: SceneParameter) => Boolean(version && parameter.name in version.values);
  /** The sliders, the parameter under study first; what the student cannot change is only listed. They stand on the worksheet beside the scene, or under the scene where there is one column. */
  const renderSliders = (parameters: readonly SceneParameter[]) => {
    const fixed = parameters.filter(parameter => measuring || isOwn(parameter));
    const free = parameters.filter(parameter => !fixed.includes(parameter))
      .sort((a, b) => Number(b.name === investigation?.parameterKey) - Number(a.name === investigation?.parameterKey));
    return <section className={oneColumn ? s.sliders : `${s.part} ${s.sliders}`} aria-label="Thông số mô phỏng">
      <header><h3>Thông số{lab.recomputing && <small aria-live="polite"> · đang tính lại…</small>}</h3>{lab.changed && <Button type="button" size="1" variant="soft" onClick={lab.reset}><LearningIcon name="reset" />Về thông số của đề</Button>}</header>
      {free.length > 0 && <div className={s.sliderGrid}>{free.map(parameter => <div key={parameter.name} className={parameter.name === investigation?.parameterKey ? s.focus : undefined}>
        <SimulationParameterControl parameter={parameter} value={lab.values[parameter.name] ?? parameter.value} onChange={value => updateParameter(parameter, value)}
          locked={mystery && parameter.name === mystery.name ? { from: tidy(mystery.value - mystery.window), to: tidy(mystery.value + mystery.window) } : undefined} />
        {mysteryHit && mystery && parameter.name === mystery.name && <p className={s.hit} role="alert"><PersonalIcon name="mystery" size={18} /><span>{viNumber(mystery.value, 6)} {prettyUnit(mystery.unit)} là giá trị bí ẩn nên vùng quanh nó bị khóa. Thử các giá trị ngoài vùng khóa rồi suy ra đáp số.</span></p>}</div>)}</div>}
      {measuring && <p className={s.why}>Bài đo giữ nguyên thông số của đề để kết quả của bạn so được với đáp án.</p>}
      {fixed.length > 0 && <dl className={s.fixed} title={version ? "Cố định theo đề riêng của bạn" : undefined}>{fixed.map(parameter => <div key={parameter.name}>
        <dt>{sentenceCase(parameter.label || parameter.name)}</dt><dd>{viNumber(lab.values[parameter.name] ?? parameter.value, 6)} {prettyUnit(parameter.unit ?? "")}</dd></div>)}</dl>}
      {lab.error && <p className={s.problem} role="alert">{lab.error} Hình và số liệu đang là của lần tính trước.</p>}
    </section>;
  };

  const renderBench = () => <section className={`${s.card} ${s.bench}`} aria-label="Mô phỏng">
    <h2>{missed ? "Xem lại mô phỏng" : steps[1]}</h2>
    {!savedScene && !simLoading && !simError && <fieldset className="student-view-toggles" data-ui="group" aria-label="Thành phần hiển thị">{([
      ["grid", "Lưới"], ["trajectory", "Đường đi"], ["velocity", "Vận tốc"], ["acceleration", "Gia tốc"],
    ] as [keyof VectorVisibility, string][]).map(([key, label]) => <Button key={key} type="button" size="1" variant={vectors[key] ? "soft" : "surface"} color={vectors[key] ? "indigo" : "gray"} aria-pressed={vectors[key]} onClick={() => onToggleVector(key)}><span className={`student-overlay-dot ${key}`} aria-hidden="true" />{label}</Button>)}</fieldset>}
    {renderSimulation()}
    {savedScene && <>
      <div className={s.under} ref={setReadingsSlot} />
      {savedScene.parameters.length > 0 && !missed && oneColumn && renderSliders(savedScene.parameters)}
      <details className={s.more}><summary>Bảng số liệu và đồ thị</summary><div ref={setDataSlot} /></details>
      {(savedScene.explanation || (savedScene.formulas?.length ?? 0) > 0) && !missed && <details className={`${s.more} student-formulas`}><summary>Công thức và giải thích</summary>
        {savedScene.explanation && <Text as="p" size="2" className="simulation-explanation">{savedScene.explanation}</Text>}
        <FormulaReview intent={savedScene} values={lab.values} />
      </details>}
    </>}
    {!savedScene && !missed && parameterControls.length > 0 && <div className={s.sliders}><StudentParameterPanel controls={parameterControls} initialValues={parameterInitialValues} draft={parameterDraft} error={parameterError} onChange={onParameterChange} onReset={onParameterReset} /></div>}
  </section>;

  /** What there is to do, when the problem's own words do not say it all. */
  const renderTask = () => {
    if (measuring && measurement) return <section className={s.part} aria-label="Nhiệm vụ đo">
      <h3>Cần đo</h3>
      <p className={s.target}>{taskName(measurement.seriesLabel)} tại t = {viNumber(measurement.sampleTime, 6)} s</p>
      <small>Sai số cho phép {version?.grading ? `±${viNumber(version.grading.tolerancePercent, 3)}% so với đáp án đề của bạn` : `±${viNumber(measurement.tolerance, 6)}${measurement.unit ? " " + measurement.unit : ""}`}</small>
      {goToMeasurementTime && <Button type="button" size="2" variant="soft" onClick={goToMeasurementTime}>Chạy lại đến t = {viNumber(measurement.sampleTime, 6)} s</Button>}
    </section>;
    if (activityType === "PARAMETER_INVESTIGATION" && investigation && !mystery) return <section className={s.part} aria-label="Nhiệm vụ khảo sát">
      <h3>Cần khảo sát</h3>
      <p>Thay đổi <b>{inSentence(investigation.parameterLabel)}</b>{investigation.outcomeLabel && <>, theo dõi <b>{inSentence(taskName(investigation.outcomeLabel))}</b></>}.</p>
    </section>;
    if (activityType === "PREDICT_OBSERVE_EXPLAIN") return <section className={s.part} aria-label="Dự đoán đã gửi">
      <h3>Dự đoán của bạn</h3><p className={s.quote}>{submittedPredictionText}</p>
    </section>;
    return null;
  };

  const renderTrials = () => {
    if (activityType === "FREE_EXPLORATION" && explorationTrials.length > 0) return <section className={s.part} aria-label="Các cấu hình đã khám phá"><h3>Các lần thử</h3>
      <ol className={s.tried}>{explorationTrials.map((trial, index) => <li key={trial.settings.map(item => `${item.key}=${item.value}`).join("|")}>
        <span>Lần {index + 1}</span><span>{trial.settings.map(item => `${item.label}: ${viNumber(item.value, 6)}${item.unit ? ` ${prettyUnit(item.unit)}` : ""}`).join(" · ")}</span></li>)}</ol></section>;
    return null;
  };

  const keepsNotebook = savedScene && !assignmentSubmitted && savedScene.parameters.length > 0 && (activityType === "PARAMETER_INVESTIGATION" || activityType === "FREE_EXPLORATION");
  const renderReplies = (box: string) => <TeacherReplies assignmentId={assignment.id} maxScore={assignment.maxScore ?? 10}
    round={[assignment.gradingStatus, assignment.completedAt, assignment.score].join("|")}
    wrap={list => <section className={box} aria-label="Lịch sử chấm và nhận xét"><h3>Lịch sử chấm và nhận xét</h3>{list}</section>} />;
  const renderExperiment = () => <div className={s.work}>
    {renderBench()}
    <section className={s.card} aria-label="Phiếu làm bài">
      <AssignmentResult assignment={assignment} />
      {version && <PersonalTicket version={version} />}
      {renderTask()}
      {savedScene && savedScene.parameters.length > 0 && !oneColumn && renderSliders(savedScene.parameters)}
      {keepsNotebook && <StudentLabNotebook assignmentId={assignment.id} parameters={savedScene.parameters} values={lab.values}
        timeline={lab.run?.timeline ?? savedScene.simulationSpec.solverTimeline}
        fieldMeta={fields}
        focusKey={investigation?.parameterKey} outcomeKey={investigation?.outcomeSource} busy={lab.recomputing || Boolean(lab.error)}
        exploration={activityType === "FREE_EXPLORATION"} onTrialsChange={onTrialsChange} onRecorded={onTrialRecorded}
        onInsert={text => onConclusionChange(conclusionInput.trim() ? conclusionInput.trimEnd() + "\n\n" + text : text)} />}
      {assignmentSubmitted && renderTrials()}
      {assignmentSubmitted ? renderHandedIn() : renderAnswer()}
      {renderReplies(s.part)}
    </section>
  </div>;

  const renderPrediction = () => <>
    {assignment.feedback && !assignment.retryAllowed && <div className={s.card}><AssignmentResult assignment={assignment} /></div>}
    <form className={`${s.card} ${s.predict}`} onSubmit={onSubmitPrediction}>
      <h2>Dự đoán của bạn</h2>
      <div className={s.predictFields}>
        <div className={s.field}><label htmlFor="student-prediction">Kết quả bạn dự đoán <b aria-hidden="true">*</b></label>
          <TextArea id="student-prediction" size="3" rows={5} resize="vertical" required maxLength={4000} value={predictionInput} onChange={event => onPredictionChange(event.target.value)} disabled={isSubmittingPrediction} /></div>
        <div className={s.field}><label htmlFor="student-reasoning">Lập luận hoặc công thức <small>không bắt buộc</small></label>
          <TextArea id="student-reasoning" size="3" rows={5} resize="vertical" maxLength={4000} value={reasoningInput} onChange={event => onReasoningChange(event.target.value)} disabled={isSubmittingPrediction} /></div>
      </div>
      {predictionError && <p className={s.problem} role="alert">{predictionError}</p>}
      <div className={s.sendRow}>
        <p className={s.note}><LearningIcon name="shield" />Mô phỏng mở ngay sau khi gửi; dự đoán đã gửi thì không sửa được nữa.</p>
        <Button type="submit" size="3" loading={isSubmittingPrediction} disabled={closed || isSubmittingPrediction || !predictionInput.trim()}>{isSubmittingPrediction ? "Đang gửi…" : "Gửi dự đoán và mở mô phỏng"}</Button>
      </div>
    </form>
    {renderReplies(`${s.card} ${s.part}`)}
  </>;

  const renderStage = () => {
    if (missed) return <>
      <Callout.Root color="red" className={s.alert}><Callout.Text>Đã hết hạn nộp bài và bài này không nhận nộp trễ. Bạn chưa nộp bài hoàn chỉnh nên được ghi nhận 0/{gradeText(assignment.maxScore ?? 10)} điểm. Bạn vẫn xem lại được mô phỏng.</Callout.Text></Callout.Root>
      {renderBench()}
    </>;
    return predictionSubmitted ? renderExperiment() : renderPrediction();
  };

  return <section className={s.page}>
    <Button type="button" variant="ghost" className={s.back} onClick={onBack}><LearningIcon name="back" />Bài tập được giao</Button>
    <header className={s.brief} data-field={physicsField(kind)}>
      <div className={s.band}>
        <div className={s.title}>
          <p className={s.tags}>{[assignment.className || "Bài tập mô phỏng", activityLabels[activityType]].join(" · ")}</p>
          <h1>{assignment.title}</h1>
          <dl className={s.facts}><div><dt>Hạn nộp</dt><dd>{assignment.dueAt ? dueMoment(assignment.dueAt) : "Không giới hạn"}{waiting && assignment.dueAt && <small>{dueDistance(assignment.dueAt, deadlineNow).toLocaleLowerCase("vi")}{assignment.allowLateSubmission === false ? ", không nhận nộp trễ" : ""}</small>}</dd></div><div><dt>Thang điểm</dt><dd>{gradeText(assignment.maxScore ?? 10)}</dd></div></dl>
        </div>
        <div className={s.poster}><AssignmentCover item={{ ...assignment, predictionSubmitted }} tone="solid" /></div>
      </div>
      <div className={s.task}>
        {promptParagraphs.length > 0 && <section className={s.prompt} aria-label="Yêu cầu bài tập"><h2>Đề bài</h2>{promptParagraphs.map(text => <p key={text}>{text}</p>)}</section>}
        <ol className={s.steps} aria-label="Tiến trình bài tập">{steps.map((step, index) => <li key={step} className={stepClass(index, activeStep)} aria-current={index === activeStep ? "step" : undefined}><span className={s.marker} aria-hidden="true">{index < activeStep ? <LearningIcon name="check" /> : index + 1}</span><span>{step}</span></li>)}</ol>
      </div>
    </header>
    {closed && <Callout.Root color="gray" size="1" className={s.alert} role="status"><Callout.Icon><LearningIcon name="shield" /></Callout.Icon><Callout.Text>Giáo viên đã đóng bài này nên hiện chưa nộp được. Phần bạn viết vẫn được giữ trên máy này để làm tiếp khi bài mở lại.</Callout.Text></Callout.Root>}
    {assignment.retryAllowed && <Callout.Root color="amber" size="1" className={s.alert}><Callout.Icon><LearningIcon name="message" /></Callout.Icon><Callout.Text className={s.returned}>Bài được trả lại để làm lại.{assignment.feedback && <span>Nhận xét của giáo viên: <strong>{assignment.feedback}</strong></span>}{assignment.returnReason && <span>Lý do: <strong>{assignment.returnReason}</strong></span>}</Callout.Text></Callout.Root>}
    {renderStage()}
  </section>;
}
