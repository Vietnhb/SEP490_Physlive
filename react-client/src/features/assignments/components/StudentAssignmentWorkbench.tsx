import { missedDeadline } from "../model/assignmentDeadline";
import { useAssignmentClock } from "../hooks/useAssignmentClock";
import { Badge, Button, Callout, Card, Heading, IconButton, Progress, Spinner, Text, TextArea } from "@radix-ui/themes";
import { motion, useReducedMotion } from "motion/react";
import PhysicsScene from "../../simulation/components/BackendSimulationView";
import LearningIcon from "../../../shared/ui/LearningIcon";
import type { Assignment, AssignmentActivityType, ExplorationTrial, InvestigationTrial, Simulation } from "../../../shared/types/physlive";
import SavedScene from "../../simulation/components/SavedScene";
import SvgPixiScene from "../../simulation/components/SvgPixiScene";
import { FormulaReview, SimulationParameterControl } from "../../simulation/components/SimulationReview";
import { useStudentSceneLab } from "../hooks/useStudentSceneLab";
import { StudentLabNotebook } from "./StudentLabNotebook";
import { labFields } from "../model/labTrials";
import { hasSavedScene } from "../../simulation/api/simulationUnderstandingApi";
import { interpolateAtTime, learningSeries, numberLabel, type LearningControl } from "../../simulation/model/learningModel";
import { StudentParameterPanel } from "./StudentParameterPanel";
import { StudentSlider } from "./StudentSlider";
import type { VectorVisibility } from "../model/studentTypes";
import { activityLabels } from "../model/activityLabels";
import { studentVersion, viNumber } from "../model/personalVersions";
import { PersonalTicket } from "./PersonalTicket";
import { PersonalIcon } from "./PersonalIcon";
import { useMemo, useState } from "react";
import { inSentence, prettyUnit, taskName, type SceneObservable } from "../../simulation/model/sceneModel";
import { DecimalField } from "../../../shared/ui/DecimalInput";
import { gradeText } from "../../../shared/lib/decimal";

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
  investigationTrials: InvestigationTrial[];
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
  onTrialsChange: (investigation: InvestigationTrial[], exploration: ExplorationTrial[]) => void;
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
  if (index < active) return "is-complete";
  return index === active ? "is-current" : "";
}

type AssignmentQuestionSet = Extract<Assignment["questions"], object>;

/** The measurement or investigation the teacher set, or the prediction already sent. */
function TaskDetails({ activityType, measurement, investigation, submittedPredictionText, tolerancePercent, onGoToMeasurementTime }: Readonly<{
  activityType: AssignmentActivityType; measurement?: AssignmentQuestionSet["measurement"]; investigation?: AssignmentQuestionSet["investigation"]; submittedPredictionText: string;
  /** A personal version is judged by the teacher's percentage against the student's own answer. */
  tolerancePercent?: number;
  onGoToMeasurementTime?: () => void;
}>) {
  if (activityType === "MEASUREMENT") return measurement ? <Callout.Root color="cyan" size="1" className="student-task-details"><Callout.Text><strong>Nhiệm vụ đo</strong><span>{taskName(measurement.seriesLabel)} tại t = {viNumber(measurement.sampleTime, 6)} s</span><small>Đơn vị: {measurement.unit || "không đơn vị"} · Sai số: {tolerancePercent === undefined ? `±${viNumber(measurement.tolerance, 6)}${measurement.unit ? " " + measurement.unit : ""}` : `±${viNumber(tolerancePercent, 3)}% so với đáp án đề của bạn`}</small>{onGoToMeasurementTime && <Button type="button" size="1" variant="soft" color="cyan" onClick={onGoToMeasurementTime}>Chạy lại đến t = {viNumber(measurement.sampleTime, 6)} s</Button>}</Callout.Text></Callout.Root> : null;
  if (activityType === "PARAMETER_INVESTIGATION") return investigation ? <Callout.Root size="1" className="student-task-details"><Callout.Text><strong>Nhiệm vụ khảo sát</strong><span>Thay đổi {inSentence(investigation.parameterLabel)}</span>{investigation.outcomeLabel && <small>Quan sát {inSentence(taskName(investigation.outcomeLabel))}</small>}</Callout.Text></Callout.Root> : null;
  if (activityType === "PREDICT_OBSERVE_EXPLAIN") return <details className="student-prediction-record" open><summary>Dự đoán đã gửi</summary><p>{submittedPredictionText}</p></details>;
  return null;
}

/** The grade and the teacher's comment, once there is one. */
function AssignmentResult({ assignment }: Readonly<{ assignment: Assignment }>) {
  const graded = assignment.score != null && !assignment.retryAllowed;
  const confirmed = assignment.gradingStatus === "TEACHER_CONFIRMED";
  return <Card asChild className="student-assignment-result" size="3"><section aria-label="Kết quả bài tập">{graded && <div><Text size="1" color="gray">Điểm</Text><Heading as="h2" size="7" color="cyan">{gradeText(assignment.score)}/{gradeText(assignment.maxScore ?? 10)}</Heading><Badge color={confirmed ? "green" : "amber"}>{confirmed ? "Đã xác nhận" : "Tạm tính · Chờ xác nhận"}</Badge></div>}{assignment.feedback && <div><Heading as="h3" size="3">Nhận xét của giáo viên</Heading><Text as="p" size="3">{assignment.feedback}</Text></div>}</section></Card>;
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
  investigationTrials,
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

  const reducedMotion = useReducedMotion();
  const steps = activityType === "PREDICT_OBSERVE_EXPLAIN"
    ? ["Dự đoán", "Quan sát", "Giải thích & nộp bài"]
    : ["Đọc nhiệm vụ", activityType === "MEASUREMENT" ? "Đo lường" : "Khảo sát", "Kết luận & nộp bài"];
  const deadlineNow = useAssignmentClock();
  const missed = missedDeadline(assignment, deadlineNow);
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
    if (simLoading) return <div className="student-simulation-state" aria-live="polite" aria-atomic="true"><Spinner size="3" /><Text color="gray">Đang tải mô phỏng…</Text></div>;
    if (simError) return <div className="student-simulation-state" role="alert"><Text as="p" color="red">{simError}</Text><Button type="button" variant="soft" onClick={onRetrySimulation}>Thử lại</Button></div>;
    if (savedScene) return <div className="student-scene-frame" aria-busy={lab.recomputing}>
      {lab.run ? <SvgPixiScene program={savedScene.simulationSpec.visualProgram ?? { code: "" }} timeline={lab.run.timeline}
        presentation={lab.run.presentation} parameters={lab.values} parameterInfo={savedScene.parameters}
        models={savedScene.simulationSpec.physicsModels}
        fieldMeta={savedScene.simulationSpec.solverFieldMeta as Record<string, { unit?: string; label?: string }> | undefined}
        observables={savedScene.simulationSpec.observables} verificationStatus={lab.run.validation?.status ?? "UNKNOWN"} playToTime={playToTime} />
        : <SavedScene scene={savedScene} playToTime={playToTime} />}
      {lab.recomputing && <Text as="p" size="2" color="gray" className="student-recomputing" aria-live="polite">Đang tính lại với thông số mới…</Text>}
    </div>;
    if (!simulation) return <div className="student-simulation-state"><Text color="gray">Không có dữ liệu mô phỏng.</Text></div>;
    return <>
          <div className="student-simulation-stage"><PhysicsScene simulation={simulation} index={frame} overlays={vectors} time={time} seekRevision={seekRevision} playing={playing} onTimeChange={onTimeChange} onPlaybackEnd={onPlaybackEnd} /></div>
          <div className="student-playback-controls"><Button type="button" onClick={onTogglePlaying}><LearningIcon name={playing ? "pause" : "play"} />{playing ? "Tạm dừng" : "Chạy"}</Button><IconButton type="button" variant="soft" onClick={onReset} aria-label="Tua mô phỏng về đầu"><LearningIcon name="reset" /></IconButton><StudentSlider label="Thời điểm mô phỏng" min={simulation.time[0] ?? 0} max={simulation.time.at(-1) ?? 1} step={0.001} value={[time]} disabled={simulation.time.length < 2} onValueChange={values => onSeekTime(values[0])} /><Text asChild size="2" color="gray"><output>{time.toFixed(2).replace(".", ",")} s</output></Text></div>
          <section className="student-readouts" aria-label="Đại lượng tại thời điểm đang xem"><header><Heading as="h3" size="3">Đại lượng tức thời</Heading><Badge color="cyan">t = {numberLabel(time, 2)} s</Badge></header><dl>{displayedSeries.map(({ series, value }) => <div key={series.key}><dt><span style={{ background: series.color }} aria-hidden="true" />{series.label}</dt><dd>{numberLabel(value, 3)} <small>{series.unit}</small></dd></div>)}</dl>{displayedSeries.length === 0 && <Text as="p" color="gray" size="2">Chưa có dữ liệu tại thời điểm này.</Text>}</section>
        </>;
  };

  // the cheer belongs to a submission still waiting for the teacher, not to one already marked
  const awaitingGrade = !assignment.gradingStatus || assignment.gradingStatus === "PENDING" || assignment.gradingStatus === "AI_GRADED";
  const renderAnswer = () => assignmentSubmitted
    ? <motion.div className="student-submitted-answer" aria-live="polite" initial={reducedMotion ? false : { opacity: 0, scale: .96 }} animate={{ opacity: 1, scale: 1 }} transition={{ type: "spring", stiffness: 260, damping: 20 }}>
      <motion.div className="student-submitted-celebration" initial={reducedMotion ? false : { scale: 0, rotate: -20 }} animate={{ scale: 1, rotate: 0 }} transition={{ type: "spring", stiffness: 320, damping: 14, delay: .1 }}><LearningIcon name="check" /></motion.div>
      {awaitingGrade ? <><Heading as="h3" size="4">Đã nộp bài — làm tốt lắm!</Heading><Text as="p" size="2" color="gray">Giáo viên sẽ chấm và gửi nhận xét cho bạn.</Text></> : <Heading as="h3" size="4">Đã nộp bài</Heading>}
      {typeof assignment.predictions?.estimatedValue === "number" && <Text as="p" size="3"><strong>{mystery && activityType !== "MEASUREMENT" ? "Đáp số bí ẩn của bạn" : "Kết quả đo của bạn"}:</strong> {viNumber(assignment.predictions.estimatedValue, 6)}{activityType === "MEASUREMENT" && measurement?.unit ? " " + measurement.unit : ""}</Text>}
      <Heading as="h3" size="3">Kết luận</Heading><Text as="p" size="3">{conclusionInput}</Text>{assignment.completedAt && <Text size="1" color="gray">Nộp lúc {new Date(assignment.completedAt).toLocaleString("vi-VN")}</Text>}</motion.div>
    : <form className="student-form" onSubmit={onSubmitAssignment}>
            {mystery && activityType !== "MEASUREMENT" && <div className="student-form-field student-mystery-answer"><Text as="label" size="2" weight="medium" htmlFor="student-final-measurement"><PersonalIcon name="mystery" size={18} />Đáp số bí ẩn: {mystery.outcomeLabel ? inSentence(taskName(mystery.outcomeLabel)) : "đại lượng quan sát"} khi {inSentence(mystery.label)} = {viNumber(mystery.value, 6)} {prettyUnit(mystery.unit)} <span aria-hidden="true">*</span></Text><DecimalField id="student-final-measurement" size="3" required value={estimatedValue} placeholder="Suy ra từ quy luật bạn tìm được" onValueChange={onEstimatedValueChange} disabled={isSubmittingAssignment} /></div>}
            {activityType === "MEASUREMENT" && <div className="student-form-field"><Text as="label" size="2" weight="medium" htmlFor="student-final-measurement">Kết quả đo ({measurement?.unit || "giá trị số"}) <span aria-hidden="true">*</span></Text><DecimalField id="student-final-measurement" size="3" required value={estimatedValue} placeholder="Ví dụ 12,5" onValueChange={onEstimatedValueChange} disabled={isSubmittingAssignment} /></div>}
            <Text as="label" size="2" weight="medium" htmlFor="student-conclusion">Kết luận <span aria-hidden="true">*</span></Text>
            <TextArea id="student-conclusion" size="3" rows={6} required maxLength={4000} value={conclusionInput} onChange={event => onConclusionChange(event.target.value)} disabled={isSubmittingAssignment} placeholder={activityType === "PREDICT_OBSERVE_EXPLAIN" ? "So sánh quan sát với dự đoán và giải thích kết quả…" : "Ghi kết quả quan sát và giải thích…"} />
            {submissionError && <Text as="p" size="2" color="red" role="alert">{submissionError}</Text>}
            <div className="student-form-actions"><Button type="submit" size="3" loading={isSubmittingAssignment} disabled={isSubmittingAssignment || !conclusionInput.trim() || ((activityType === "MEASUREMENT" || Boolean(mystery)) && !estimatedValue.trim())}>{isSubmittingAssignment ? "Đang nộp…" : "Nộp bài"}<LearningIcon name="upload" /></Button></div>
          </form>;

  type SceneParameter = NonNullable<typeof savedScene>["parameters"][number];
  // the mystery value stays a mystery: the run near it is never solved, the student has to work it out
  const updateParameter = (parameter: SceneParameter, value: number) => {
    if (mystery && parameter.name === mystery.name && Math.abs(value - mystery.value) < mystery.window) { setMysteryHit(true); return; }
    setMysteryHit(false);
    lab.update(parameter, value);
  };
  const parameterControl = (parameter: SceneParameter) => {
    const control = <SimulationParameterControl key={parameter.name} parameter={parameter} value={lab.values[parameter.name] ?? parameter.value} onChange={value => updateParameter(parameter, value)} />;
    if (!version || !(parameter.name in version.values)) return control;
    return <fieldset key={parameter.name} className="student-param-own" disabled><span className="student-param-own-tag"><PersonalIcon name="ticket" size={14} />Số của đề #{String(version.code).padStart(2, "0")}</span>{control}</fieldset>;
  };
  // an investigation is about one parameter: it stays in view and the others wait behind a fold
  const renderParameters = (parameters: readonly SceneParameter[]) => {
    const focus = parameters.find(parameter => parameter.name === investigation?.parameterKey);
    const others = parameters.filter(parameter => parameter !== focus);
    if (!focus || others.length === 0) return <fieldset className="student-scene-params" disabled={measuring}>{parameters.map(parameterControl)}</fieldset>;
    return <fieldset className="student-scene-params" disabled={measuring}>
      <div className="student-scene-param-focus"><Text as="p" size="1" weight="bold" color="indigo">Thông số cần khảo sát</Text>{parameterControl(focus)}</div>
      <details className="student-scene-param-more"><summary>Thông số khác ({others.length})</summary><div className="student-scene-params">{others.map(parameterControl)}</div></details>
    </fieldset>;
  };

  const renderExperiment = () => <motion.div className="student-experiment-layout" initial={reducedMotion ? false : { opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: .18 }}>
      <Card asChild className="student-panel student-simulation-panel" size="3"><section>
        <header className="student-panel-heading"><Heading as="h2" size="4">2. {steps[1]}</Heading>{!savedScene && <Badge color="cyan" size="2">Mô phỏng</Badge>}</header>
        {!savedScene && <fieldset className="student-view-toggles" data-ui="group" aria-label="Thành phần hiển thị">{([
          ["grid", "Lưới"], ["trajectory", "Đường đi"], ["velocity", "Vận tốc"], ["acceleration", "Gia tốc"],
        ] as [keyof VectorVisibility, string][]).map(([key, label]) => <Button key={key} type="button" size="1" variant={vectors[key] ? "soft" : "surface"} color={vectors[key] ? "indigo" : "gray"} aria-pressed={vectors[key]} onClick={() => onToggleVector(key)}><span className={`student-overlay-dot ${key}`} aria-hidden="true" />{label}</Button>)}</fieldset>}
        {renderSimulation()}
      </section></Card>
      <div className="student-response-column">
        {version && <PersonalTicket version={version} />}
        {savedScene && savedScene.parameters.length > 0 && <Card asChild className="student-panel" size="3"><section aria-label="Thông số mô phỏng">
          <header className="student-panel-heading"><Heading as="h2" size="4">Thông số</Heading>{lab.changed && <Button type="button" size="1" variant="soft" onClick={lab.reset}><LearningIcon name="reset" />Về thông số của đề</Button>}</header>
          {measuring
            ? <Text as="p" size="2" color="gray">{version ? "Thông số đã cố định theo đề riêng của bạn." : "Bài đo lường giữ nguyên thông số của đề để kết quả đo khớp với đáp án."}</Text>
            : <Text as="p" size="2" color="gray">Kéo thanh trượt để thử với thông số khác; mô phỏng tính lại và chạy từ đầu.</Text>}
          {mysteryHit && mystery && <motion.p className="student-mystery-hit" role="alert" initial={reducedMotion ? false : { x: -8 }} animate={{ x: [8, -6, 4, 0] }} transition={{ duration: .35 }}>
            <PersonalIcon name="mystery" size={18} />Vùng bí ẩn! Từ {viNumber(mystery.value - mystery.window)} đến {viNumber(mystery.value + mystery.window)} {prettyUnit(mystery.unit)} bị khoá — hãy thử giá trị khác rồi suy ra.</motion.p>}
          {renderParameters(savedScene.parameters)}
          {lab.error && <Text as="p" size="2" color="red" role="alert">{lab.error}</Text>}
        </section></Card>}
        {savedScene && !assignmentSubmitted && (activityType === "PARAMETER_INVESTIGATION" || activityType === "FREE_EXPLORATION") && savedScene.parameters.length > 0
          && <Card className="student-panel student-notebook-card" size="3"><StudentLabNotebook assignmentId={assignment.id} parameters={savedScene.parameters} values={lab.values}
            timeline={lab.run?.timeline ?? savedScene.simulationSpec.solverTimeline}
            fieldMeta={fields}
            focusKey={investigation?.parameterKey} outcomeKey={investigation?.outcomeSource} busy={lab.recomputing || Boolean(lab.error)}
            exploration={activityType === "FREE_EXPLORATION"} onTrialsChange={onTrialsChange} onRecorded={onTrialRecorded}
            onInsert={text => onConclusionChange(conclusionInput.trim() ? conclusionInput.trimEnd() + "\n\n" + text : text)} /></Card>}
        {savedScene && (savedScene.explanation || (savedScene.formulas?.length ?? 0) > 0) && <Card className="student-panel" size="3">
          <details className="student-formulas"><summary>Công thức &amp; giải thích</summary>
            {savedScene.explanation && <Text as="p" size="2" className="simulation-explanation">{savedScene.explanation}</Text>}
            <FormulaReview intent={savedScene} />
          </details>
        </Card>}
        {!savedScene && parameterControls.length > 0 && <Card className="student-panel" size="3"><StudentParameterPanel controls={parameterControls} initialValues={parameterInitialValues} draft={parameterDraft} error={parameterError} onChange={onParameterChange} onReset={onParameterReset} /></Card>}
        <Card asChild className="student-panel" size="3"><section>
          <header className="student-panel-heading"><Heading as="h2" size="4">3. {assignmentSubmitted ? "Bài đã nộp" : steps[2]}</Heading>{assignmentSubmitted && <Badge color="cyan" size="2">Đã nộp</Badge>}</header>
          <TaskDetails activityType={activityType} measurement={measurement} investigation={investigation} submittedPredictionText={submittedPredictionText} tolerancePercent={version?.grading?.tolerancePercent} onGoToMeasurementTime={goToMeasurementTime} />
          {assignmentSubmitted && activityType === "PARAMETER_INVESTIGATION" && investigationTrials.length > 0 && <div className="table-scroll" aria-label="Kết quả các lần khảo sát"><table className="table"><thead><tr><th scope="col">Lần</th><th scope="col">{investigation?.parameterLabel || "Tham số"}</th><th scope="col">{investigation?.outcomeLabel ? taskName(investigation.outcomeLabel) : "Kết quả quan sát"}</th></tr></thead><tbody>{investigationTrials.map((trial, index) => <tr key={`${trial.parameterValue}-${index}`}><td>{index + 1}</td><td>{viNumber(trial.parameterValue, 6)} {prettyUnit(trial.parameterUnit ?? "")}</td><td>{viNumber(trial.outcomeValue, 6)} {prettyUnit(trial.outcomeUnit ?? "")}</td></tr>)}</tbody></table></div>}
          {assignmentSubmitted && activityType === "FREE_EXPLORATION" && explorationTrials.length > 0 && <section className="student-exploration-summary" aria-label="Các cấu hình đã khám phá">
            <header>
              <Text size="2" weight="medium">Cấu hình đã thử</Text>
              <Badge color="green" variant="soft">{explorationTrials.length}</Badge>
            </header>
            <ol>
              {explorationTrials.map((trial, index) => <li key={trial.settings.map(item => `${item.key}=${item.value}`).join("|")}>
                <Text as="span" size="1" weight="medium">Lần {index + 1}</Text>
                <Text as="span" size="2" color="gray">{trial.settings.map(item => `${item.label}: ${viNumber(item.value, 6)}${item.unit ? ` ${prettyUnit(item.unit)}` : ""}`).join(" · ")}</Text>
              </li>)}
            </ol>
          </section>}
          {renderAnswer()}
        </section></Card>
      </div>
    </motion.div>;

  const renderPrediction = () => <div className="student-prediction-layout">
      <Card asChild className="student-panel" size="3"><section>
        <header className="student-panel-heading"><Heading as="h2" size="4">1. Dự đoán</Heading><Badge color="amber" size="2">Chưa gửi</Badge></header>
        <form className="student-form" onSubmit={onSubmitPrediction}>
          <Text as="label" size="2" weight="medium" htmlFor="student-prediction">Dự đoán kết quả <span aria-hidden="true">*</span></Text>
          <TextArea id="student-prediction" size="3" rows={4} required maxLength={4000} placeholder="Kết quả bạn dự đoán từ dữ kiện của đề bài…" value={predictionInput} onChange={event => onPredictionChange(event.target.value)} disabled={isSubmittingPrediction} />
          <Text as="label" size="2" weight="medium" htmlFor="student-reasoning">Lập luận hoặc công thức <Text size="1" color="gray">Không bắt buộc</Text></Text>
          <TextArea id="student-reasoning" size="3" rows={3} maxLength={4000} placeholder="Giải thích cơ sở của dự đoán…" value={reasoningInput} onChange={event => onReasoningChange(event.target.value)} disabled={isSubmittingPrediction} />
          {predictionError && <Text as="p" size="2" color="red" role="alert">{predictionError}</Text>}
          <div className="student-form-actions"><Button type="submit" size="3" loading={isSubmittingPrediction} disabled={isSubmittingPrediction || !predictionInput.trim()}>{isSubmittingPrediction ? "Đang gửi…" : "Gửi dự đoán & mở mô phỏng"}<LearningIcon name="arrow" /></Button></div>
        </form>
      </section></Card>
      <Card asChild className="student-panel student-locked-panel" size="3"><section aria-label="Mô phỏng đang khóa">
        <header className="student-panel-heading"><Heading as="h2" size="4">2. Quan sát</Heading></header>
        <div className="student-locked-state"><span className="student-locked-icon"><LearningIcon name="shield" /></span><Heading as="h3" size="3">Mô phỏng chưa mở</Heading><Text size="2" color="gray">Gửi dự đoán để bắt đầu quan sát.</Text></div>
        <Text as="p" className="student-panel-footnote" size="2" color="gray">Sau khi quan sát, viết kết luận để nộp bài.</Text>
      </section></Card>
    </div>;

  const renderStage = () => {
    if (missed) return <>
      <Card size="3"><Callout.Root color="red"><Callout.Text>Đã hết hạn nộp bài. Bài này không cho phép nộp trễ. Bạn chưa nộp bài hoàn chỉnh nên được ghi nhận 0/{gradeText(assignment.maxScore ?? 10)} điểm. Bạn vẫn có thể xem lại mô phỏng bên dưới.</Callout.Text></Callout.Root></Card>
      <Card asChild className="student-panel student-missed-review" size="3"><section aria-label="Xem lại mô phỏng">
        <header className="student-panel-heading"><Heading as="h2" size="4">Xem lại mô phỏng</Heading><Badge color="gray" size="2">Chỉ xem</Badge></header>
        {renderSimulation()}
      </section></Card>
    </>;
    return predictionSubmitted ? renderExperiment() : renderPrediction();
  };

  return <motion.section className="student-workbench" initial={reducedMotion ? false : { opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: .18 }}>
    <Button type="button" variant="ghost" className="student-back-button" onClick={onBack}><LearningIcon name="back" />Bài tập được giao</Button>
    <Card asChild className="student-hero" size="3"><header>
      <div className="student-workbench-heading">
        <div className="student-hero-title"><div className="student-hero-tags"><Badge variant="soft" size="2">{assignment.className || "Bài tập mô phỏng"}</Badge><Badge variant="surface" color="gray" size="2">{activityLabels[activityType]}</Badge></div><Heading as="h1" size="6">{assignment.title}</Heading></div>
        <dl className="student-workbench-meta"><div><dt>Hạn nộp</dt><dd>{assignment.dueAt ? new Date(assignment.dueAt).toLocaleString("vi-VN", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }) : "Không giới hạn"}</dd></div><div><dt>Thang điểm</dt><dd>{assignment.maxScore ?? 10}</dd></div></dl>
      </div>
      {promptParagraphs.length > 0 && <section className="student-task-prompt" aria-label="Yêu cầu bài tập"><span className="student-task-icon" aria-hidden="true"><LearningIcon name="book" /></span><div><Text as="p" size="1" weight="bold" color="gray" className="student-task-label">Yêu cầu</Text>{promptParagraphs.map(text => <Text as="p" size="3" key={text}>{text}</Text>)}</div></section>}
      <div className="student-progress-wrap"><ol className="student-progress" aria-label="Tiến trình bài tập">{steps.map((step, index) => <li key={step} className={stepClass(index, activeStep)} aria-current={index === activeStep ? "step" : undefined}><span className="student-step-marker" aria-hidden="true">{index < activeStep ? <LearningIcon name="check" /> : index + 1}</span><Text size="2" weight={index === activeStep ? "bold" : "medium"}>{step}</Text></li>)}</ol><Progress size="1" value={activeStep / 3 * 100} aria-label="Hoàn thành bài tập" /></div>
    </header></Card>
    {assignment.retryAllowed && <Callout.Root color="amber" size="1" className="student-inline-alert"><Callout.Icon><LearningIcon name="message" /></Callout.Icon><Callout.Text>Bài được trả lại để làm lại.{assignment.returnReason ? <> Lý do của giáo viên: <strong>{assignment.returnReason}</strong></> : " Xem nhận xét và gửi lại bài làm."}</Callout.Text></Callout.Root>}
    {!missed && (assignment.feedback || (assignment.score != null && !assignment.retryAllowed)) && <AssignmentResult assignment={assignment} />}
    {renderStage()}
  </motion.section>;
}
