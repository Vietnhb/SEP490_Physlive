import { studentVersion } from "../model/personalVersions";
import { studentAssignmentSummary } from "../model/studentAssignmentState";
import { useAssignmentClock } from "../../../shared/hooks/useAssignmentClock";
import { missedDeadline } from "../model/assignmentDeadline";
import { useResource } from "../../../shared/hooks/operationsData";
import { useCallback, useEffect, useMemo, useRef, useState, type ComponentProps } from "react";
import { adjustAssignedSimulation, assignedSimulation, studentAssignments, submitAssignmentPrediction, completeAssignment, logStudentAction } from "../api/assignmentApi";
import { createSimulationAdjustment } from "../../simulation/model/simulationAdjustment";
import { controlValue, indexAtTime, isWithinControlBounds, type LearningControl } from "../../simulation/model/learningModel";
import type { Assignment, AssignmentActivityType, ExplorationTrial, InvestigationTrial, Simulation } from "../../../shared/types/physlive";
import { useSessionStore } from "../../../shared/auth/sessionStore";
import { apiMessage } from "../../../shared/lib/apiError";
import { clearLocal, readLocal, writeLocal } from "../../../shared/lib/localDraft";
import type { AssignmentWorkbench } from "../components/StudentAssignmentWorkbench";
import type { AssignmentList } from "../components/StudentAssignmentList";
import { measurementPlaybackRange, measurementPlaybackStep } from "../model/measurementPlayback";

interface PredictionPayload {
  answerText: string;
  estimatedValue?: number;
  reasoning?: string;
}

/** What the student has typed and not sent yet, kept per account and assignment until it is handed in. */
type WorkDraft = { answer?: string; reasoning?: string; estimate?: string; conclusion?: string };
const workDraftKey = (userId: number | undefined, assignmentId: string) => `physlive.workDraft.${userId ?? "guest"}.${assignmentId}`;

const NOT_SENT = "Chưa gửi được. Phần bạn viết vẫn được giữ trên máy này, hãy thử lại sau ít giây.";

/** How far the work has got as the server sees it: a page open on an earlier stage has to be opened again. */
const stageOf = (item: Assignment) =>
  [Boolean(item.predictionSubmitted), Boolean(item.submissionCompleted), Boolean(item.retryAllowed), item.gradingStatus === "MISSED_DEADLINE"].join();

const activityTypeOf = (assignment: Assignment): AssignmentActivityType =>
  typeof assignment.questions === "object" && assignment.questions?.activityType
    ? assignment.questions.activityType
    : "PREDICT_OBSERVE_EXPLAIN";

/** A confirmed grade closes the learning attempt. Returning the work changes this status to RETURNED. */
const canRecordStudentActivity = (assignment: Assignment) => assignment.gradingStatus !== "TEACHER_CONFIRMED";

/** The server answers 409 when the prediction was already recorded. */
const isConflict = (err: unknown) =>
  typeof err === "object" && err !== null && "response" in err && (err as { response?: { status?: number } }).response?.status === 409;

const isNumberText = (text: string) => Boolean(text.trim()) && Number.isFinite(Number(text));

const adjustmentErrorMessage = (reason: unknown) => {
  if (typeof reason !== "object" || reason === null || !("response" in reason)) return "Không thể cập nhật mô phỏng. Hãy thử lại.";
  const data = (reason as { response?: { data?: unknown } }).response?.data;
  if (typeof data === "object" && data !== null && "message" in data && typeof data.message === "string" && data.message.trim()) {
    return data.message;
  }
  return "Không thể cập nhật mô phỏng. Hãy thử điều chỉnh lại hoặc hoàn tác thông số.";
};

export function useAssignmentPractice(userId: number | undefined) {
  // Assigned items

  // Selected assignment for practicing
  const [selectedAssignment, setSelectedAssignment] =
    useState<Assignment | null>(null);
  const [simulation, setSimulation] = useState<Simulation | null>(null);
  const [simLoading, setSimLoading] = useState(false);
  const [simError, setSimError] = useState("");

  // Prediction Gate State
  const [predictionSubmitted, setPredictionSubmitted] = useState(false);
  const [submittedPredictionText, setSubmittedPredictionText] = useState("");
  const [predictionInput, setPredictionInput] = useState("");
  const [estimatedValue, setEstimatedValue] = useState("");
  const [reasoningInput, setReasoningInput] = useState("");
  const [isSubmittingPrediction, setIsSubmittingPrediction] = useState(false);
  const [predictionError, setPredictionError] = useState("");
  const [conclusionInput, setConclusionInput] = useState("");
  const [isSubmittingAssignment, setIsSubmittingAssignment] = useState(false);
  const [submissionError, setSubmissionError] = useState("");

  // Playback state
  const [frame, setFrame] = useState(0);
  const [assignedTime, setAssignedTime] = useState(0);
  const [seekRevision, setSeekRevision] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [measurementStopTime, setMeasurementStopTime] = useState<number | null>(null);
  const [vectors, setVectors] = useState({
    grid: true,
    trajectory: true,
    velocity: true,
    acceleration: false,
  });
  const [parameterInitialValues, setParameterInitialValues] = useState<
    Record<string, number>
  >({});
  const [parameterDraft, setParameterDraft] = useState<Record<string, string>>(
    {},
  );
  const [parameterError, setParameterError] = useState("");
  const [investigationTrials, setInvestigationTrials] = useState<InvestigationTrial[]>([]);
  const [explorationTrials, setExplorationTrials] = useState<ExplorationTrial[]>([]);
  const [parameterAdjustment] = useState(createSimulationAdjustment);
  const baseSimulationRef = useRef<Simulation | null>(null);
  const assignmentRequestRef = useRef(0);
  const mountedRef = useRef(true);
  const predictionLockRef = useRef<object | null>(null);
  const completionLockRef = useRef<object | null>(null);
  const isCurrentSession = useCallback(() => mountedRef.current && userId !== undefined && useSessionStore.getState().user?.id === userId, [userId]);
  const selectedAssignmentIdRef = useRef<string | null>(null);

  const assignmentsResource = useResource<Assignment[]>("/assignments/mine/student", userId !== undefined);
  const assignments = assignmentsResource.data ?? [];
  const now = useAssignmentClock(assignments.map(item => item.dueAt));
  const summary = studentAssignmentSummary(assignments, now);
  const setAssignments = assignmentsResource.setData;
  const loading = assignmentsResource.loading;
  const error = assignmentsResource.error || "";
  const loadAssignments = assignmentsResource.refresh;

  const clearParameterState = useCallback(() => {
    parameterAdjustment.cancel();
    baseSimulationRef.current = null;
    setParameterInitialValues({});
    setParameterDraft({});
    setParameterError("");
    setInvestigationTrials([]);
    setExplorationTrials([]);
  }, [parameterAdjustment]);

  const closeAssignment = () => {
    selectedAssignmentIdRef.current = null;
    assignmentRequestRef.current += 1;
    predictionLockRef.current = null;
    completionLockRef.current = null;
    clearParameterState();
    setSelectedAssignment(null);
    setSimulation(null);
    setFrame(0);
    setAssignedTime(0);
    setSimLoading(false);
    setSimError("");
    setPlaying(false);
    setMeasurementStopTime(null);
    setIsSubmittingPrediction(false);
    setIsSubmittingAssignment(false);
  };

  const loadAssignedSimulation = useCallback(async (assignmentId: string, requestId: number, recordActivity = true) => {
    if (!isCurrentSession() || requestId !== assignmentRequestRef.current || selectedAssignmentIdRef.current !== assignmentId) return;
    setSimLoading(true);
    setSimError("");
    try {
      const loaded = await assignedSimulation(assignmentId);
      if (!isCurrentSession() || requestId !== assignmentRequestRef.current || selectedAssignmentIdRef.current !== assignmentId) return;
      baseSimulationRef.current = loaded;
      const controls = (loaded.visualization?.controls ??
        []) as LearningControl[];
      const values = Object.fromEntries(
        controls.map((control) => [control.key, controlValue(control, loaded)]),
      );
      setParameterInitialValues(values);
      setParameterDraft(
        Object.fromEntries(
          Object.entries(values).map(([key, value]) => [
            key,
            Number.isFinite(value) ? String(value) : "",
          ]),
        ),
      );
      setParameterError("");
      setSimulation(loaded);
      setFrame(0);
      setAssignedTime(loaded.time[0] ?? 0);
      if (recordActivity) void logStudentAction(assignmentId, "SIMULATION_STARTED").catch(() => undefined);
    } catch {
      if (!isCurrentSession() || requestId !== assignmentRequestRef.current || selectedAssignmentIdRef.current !== assignmentId) return;
      clearParameterState();
      setSimulation(null);
      setSimError("Chưa tải được mô hình mô phỏng của bài tập này.");
    } finally {
      if (isCurrentSession() && requestId === assignmentRequestRef.current && selectedAssignmentIdRef.current === assignmentId) {
        setSimLoading(false);
      }
    }
  }, [clearParameterState, isCurrentSession]);

  /**
   * Shows an assignment at the stage it is at, with what the student had typed. The simulation is deliberately
   * requested only after the prediction gate is open. `opened`: by the student, not because its stage changed.
   */
  const showAssignment = async (item: Assignment, opened: boolean) => {
    if (!isCurrentSession()) return;
    predictionLockRef.current = null;
    completionLockRef.current = null;
    setIsSubmittingAssignment(false);
    selectedAssignmentIdRef.current = item.id;
    const requestId = ++assignmentRequestRef.current;
    const recordActivity = canRecordStudentActivity(item);
    if (recordActivity && opened) void logStudentAction(item.id, "ASSIGNMENT_OPENED").catch(() => undefined);
    clearParameterState();
    setSelectedAssignment(item);
    const requiresPrediction = activityTypeOf(item) === "PREDICT_OBSERVE_EXPLAIN";
    const predictionReady = requiresPrediction ? Boolean(item.predictionSubmitted && !item.retryAllowed) : true;
    setPredictionSubmitted(predictionReady);
    setSubmittedPredictionText(
      item.predictions?.answerText ?? (requiresPrediction && predictionReady ? "Dự đoán đã được ghi nhận." : ""),
    );
    const handedIn = Boolean(item.submissionCompleted && !item.retryAllowed);
    if (handedIn) clearLocal(workDraftKey(userId, item.id));
    // work handed back starts from the last attempt
    const last = item.retryAllowed ? item.predictions : null;
    const draft = handedIn ? null : readLocal<WorkDraft>(workDraftKey(userId, item.id));
    setPredictionInput(draft?.answer ?? last?.answerText ?? "");
    setReasoningInput(draft?.reasoning ?? last?.reasoning ?? "");
    setEstimatedValue(draft?.estimate ?? (last?.estimatedValue == null ? "" : String(last.estimatedValue)));
    setConclusionInput(draft?.conclusion ?? item.predictions?.conclusion ?? "");
    setInvestigationTrials(item.retryAllowed ? [] : (item.predictions?.investigationTrials ?? []));
    setExplorationTrials(item.retryAllowed ? [] : (item.predictions?.explorationTrials ?? []));
    setPredictionError("");
    setSubmissionError("");
    setSimulation(null);
    setSimLoading(false);
    setFrame(0);
    setAssignedTime(0);
    setPlaying(false);
    setMeasurementStopTime(null);
    setIsSubmittingPrediction(false);
    setSimError("");
    // a closed deadline leaves nothing to hand in, so the simulation opens for review even without a prediction
    const review = missedDeadline(item);
    if (predictionReady || review) await loadAssignedSimulation(item.id, requestId, recordActivity && opened && !review);
  };

  // the open page follows the list: a teacher may close, extend, grade or hand back the work while it is open,
  // and the student may have sent it from another tab
  const latest = assignments.find(item => item.id === selectedAssignment?.id);
  useEffect(() => {
    if (!latest || !selectedAssignment || latest === selectedAssignment || predictionLockRef.current || completionLockRef.current) return;
    if (stageOf(latest) === stageOf(selectedAssignment)) setSelectedAssignment(latest);
    else void showAssignment(latest, false);
  // eslint-disable-next-line react-hooks/exhaustive-deps -- showAssignment is made anew on every render; only new data matters
  }, [latest, selectedAssignment]);
  const withdrawn = Boolean(selectedAssignment && !latest && assignmentsResource.data);

  // the deadline passed while the page was open: the simulation opens for review, even without a prediction
  const reviewId = selectedAssignment && missedDeadline(selectedAssignment, now) && !simulation && !simLoading && !simError ? selectedAssignment.id : null;
  useEffect(() => {
    if (reviewId) void loadAssignedSimulation(reviewId, assignmentRequestRef.current, false);
  }, [reviewId, loadAssignedSimulation]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      assignmentRequestRef.current += 1;
      predictionLockRef.current = null;
      completionLockRef.current = null;
      parameterAdjustment.cancel();
    };
  }, [parameterAdjustment]);

  useEffect(() => {
    if (measurementStopTime != null && simulation && assignedTime <= (simulation.time[0] ?? 0) && !playing) {
      setPlaying(true);
    }
  }, [assignedTime, measurementStopTime, playing, simulation]);

  const handleParameterChange = (key: string, value: string) => {
    if (!selectedAssignment || !predictionSubmitted || !simulation) return;
    parameterAdjustment.cancel();
    setPlaying(false);
    setFrame(0);
    setAssignedTime(simulation.time[0] ?? 0);
    setSeekRevision(current => current + 1);
    setParameterError("");
    const nextDraft = { ...parameterDraft, [key]: value };
    setParameterDraft(nextDraft);
    const controls = (simulation.visualization?.controls ?? []) as LearningControl[];
    if (!controls.some(control => control.key === key)) return;
    const numericValues: Record<string, number> = {};
    for (const control of controls) {
      const raw = nextDraft[control.key] ?? "";
      const numeric = Number(raw);
      if (!raw.trim() || !isWithinControlBounds(control, numeric)) return;
      numericValues[control.key] = numeric;
    }
    const assignmentId = selectedAssignment.id;
    const simulationId = simulation.simulationId;
    const requestId = assignmentRequestRef.current;
    const current = () => isCurrentSession() && requestId === assignmentRequestRef.current && selectedAssignmentIdRef.current === assignmentId;
    parameterAdjustment.schedule(
      () => adjustAssignedSimulation(assignmentId, simulationId, numericValues),
      {
        success: updated => {
          if (!current()) return;
          setParameterError("");
          setSimulation(updated);
          setFrame(0);
          setAssignedTime(updated.time[0] ?? 0);
          setSeekRevision(current => current + 1);
          setPlaying(false);
        },
        error: reason => { if (current()) setParameterError(adjustmentErrorMessage(reason)); },
        settled: () => undefined,
      },
    );
  };

  const handleParameterReset = () => {
    const base = baseSimulationRef.current;
    if (!base) return;
    parameterAdjustment.cancel();
    setSeekRevision(current => current + 1);
    const controls = (base.visualization?.controls ?? []) as LearningControl[];
    const values = Object.fromEntries(
      controls.map((control) => [control.key, controlValue(control, base)]),
    );
    setParameterInitialValues(values);
    setParameterDraft(
      Object.fromEntries(
        Object.entries(values).map(([key, value]) => [
          key,
          Number.isFinite(value) ? String(value) : "",
        ]),
      ),
    );
    setParameterError("");
    setSimulation(base);
    setFrame(0);
    setAssignedTime(base.time[0] ?? 0);
    setPlaying(false);
  };

  /** The answer still belongs on screen: same session, latest request, and the student has not opened another assignment. */
  const stillShowing = (requestId: number, assignmentId: string) =>
    isCurrentSession() && requestId === assignmentRequestRef.current && selectedAssignmentIdRef.current === assignmentId;

  // the work had already been received (another tab, a retried request): reload and show the assignment as it now is
  const reopenReceived = async (assignmentId: string, requestId: number, say: (message: string) => void) => {
    try {
      const latest = await studentAssignments();
      if (!isCurrentSession() || requestId !== assignmentRequestRef.current) return;
      setAssignments(latest);
      const current = latest.find(item => item.id === assignmentId);
      if (current) await showAssignment(current, false);
      else say("Bài tập không còn khả dụng. Hãy quay lại danh sách.");
    } catch {
      if (isCurrentSession() && requestId === assignmentRequestRef.current) say("Bài đã được gửi nhưng chưa tải được trạng thái mới. Vui lòng thử lại.");
    }
  };

  // Submit Prediction Gate (FR-STU-02)
  const handleSubmitPrediction = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isCurrentSession() || !selectedAssignment || !predictionInput.trim() || predictionLockRef.current) return;
    if (missedDeadline(selectedAssignment)) { setPredictionError("Đã hết hạn nộp bài. Bài này không cho phép nộp trễ."); return; }
    const assignmentId = selectedAssignment.id;
    const requestId = ++assignmentRequestRef.current;

    const lock = {};
    predictionLockRef.current = lock;
    setIsSubmittingPrediction(true);
    setPredictionError("");

    const payload: PredictionPayload = {
      answerText: predictionInput.trim(),
      reasoning: reasoningInput.trim() || undefined,
    };

    try {
      const submission = await submitAssignmentPrediction(assignmentId, payload);
      if (!isCurrentSession()) return;
      if (conclusionInput.trim()) writeLocal(workDraftKey(userId, assignmentId), { conclusion: conclusionInput } satisfies WorkDraft);
      else clearLocal(workDraftKey(userId, assignmentId));
      const updated = { ...selectedAssignment, predictionSubmitted: true, submissionCompleted: false, completedAt: null, retryAllowed: false, predictions: payload, score: submission.score, feedback: submission.feedback, gradingStatus: submission.gradingStatus };
      setAssignments(current => current.map(item => item.id === assignmentId ? updated : item));
      if (!stillShowing(requestId, assignmentId)) return;
      setSelectedAssignment(updated);
      setPredictionSubmitted(true);
      setSubmittedPredictionText(predictionInput.trim());
      await loadAssignedSimulation(assignmentId, requestId);
    } catch (err: unknown) {
      if (!stillShowing(requestId, assignmentId)) return;
      // If student has already submitted prediction previously, unlock simulation
      if (isConflict(err)) {
        await reopenReceived(assignmentId, requestId, setPredictionError);
        return;
      }
      setPredictionError(apiMessage(err, NOT_SENT));
    } finally {
      if (predictionLockRef.current === lock) predictionLockRef.current = null;
      if (isCurrentSession() && requestId === assignmentRequestRef.current) setIsSubmittingPrediction(false);
    }
  };

  const handleCompleteAssignment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isCurrentSession() || !selectedAssignment || !predictionSubmitted || !conclusionInput.trim() || completionLockRef.current) return;
    if (missedDeadline(selectedAssignment)) { setSubmissionError("Đã hết hạn nộp bài. Hệ thống ghi nhận 0 điểm vì chưa nộp bài hoàn chỉnh."); return; }
    const activityType = activityTypeOf(selectedAssignment);
    // a measurement, and an investigation with a mystery value of the student's own, are answered with a number
    const mystery = Boolean(studentVersion(selectedAssignment.personal)?.challenge);
    const numeric = activityType === "MEASUREMENT" || mystery;
    if (numeric && !isNumberText(estimatedValue)) {
      setSubmissionError(mystery ? "Vui lòng nhập đáp số cho giá trị bí ẩn trước khi nộp bài." : "Vui lòng nhập kết quả đo bằng số trước khi nộp bài.");
      return;
    }
    const assignmentId = selectedAssignment.id;
    const requestId = assignmentRequestRef.current;
    const lock = {};
    completionLockRef.current = lock;
    setIsSubmittingAssignment(true);
    setSubmissionError("");
    try {
      const submission = await completeAssignment(assignmentId, {
        conclusion: conclusionInput.trim(),
        answerText: activityType === "PREDICT_OBSERVE_EXPLAIN" ? selectedAssignment.predictions?.answerText : undefined,
        estimatedValue: numeric ? Number(estimatedValue) : undefined,
        investigationTrials: activityType === "PARAMETER_INVESTIGATION" ? investigationTrials : undefined,
        explorationTrials: activityType === "FREE_EXPLORATION" ? explorationTrials : undefined,
      });
      if (!isCurrentSession()) return;
      clearLocal(workDraftKey(userId, assignmentId));
      const updated: Assignment = {
        ...selectedAssignment,
        submissionCompleted: true,
        completedAt: submission.completedAt,
        predictions: {
          ...selectedAssignment.predictions,
          conclusion: conclusionInput.trim(),
          ...(activityType === "PREDICT_OBSERVE_EXPLAIN" ? {} : { answerText: undefined }),
          ...(numeric ? { estimatedValue: Number(estimatedValue) } : {}),
          ...(activityType === "PARAMETER_INVESTIGATION" ? { investigationTrials } : {}),
          ...(activityType === "FREE_EXPLORATION" ? { explorationTrials } : {}),
        },
        score: submission.score,
        feedback: submission.feedback,
        gradingStatus: submission.gradingStatus,
        retryAllowed: false,
      };
      setAssignments(current => current.map(item => item.id === assignmentId ? updated : item));
      if (stillShowing(requestId, assignmentId)) setSelectedAssignment(updated);
    } catch (err: unknown) {
      if (!stillShowing(requestId, assignmentId)) return;
      if (isConflict(err)) await reopenReceived(assignmentId, requestId, setSubmissionError);
      else setSubmissionError(apiMessage(err, NOT_SENT));
    } finally {
      if (completionLockRef.current === lock) completionLockRef.current = null;
      if (isCurrentSession() && requestId === assignmentRequestRef.current) setIsSubmittingAssignment(false);
    }
  };

  const teacherPrompt = useMemo(() => {
    if (!selectedAssignment?.questions)
      return "Hãy quan sát hiện tượng và đưa ra dự đoán kết quả trước khi chạy mô phỏng.";
    if (
      typeof selectedAssignment.questions === "object" &&
      selectedAssignment.questions !== null &&
      "prompt" in selectedAssignment.questions
    ) {
      return String(
        (selectedAssignment.questions as { prompt: unknown }).prompt,
      );
    }
    return typeof selectedAssignment.questions === "string"
      ? selectedAssignment.questions
      : JSON.stringify(selectedAssignment.questions);
  }, [selectedAssignment]);

  /** The notebook holds the runs; this keeps what will be handed in and counted. */
  const handleTrialsChange = useCallback((investigation: InvestigationTrial[], exploration: ExplorationTrial[]) => {
    setInvestigationTrials(investigation);
    setExplorationTrials(exploration);
  }, []);
  const handleTrialRecorded = (parameters: Record<string, number>) => {
    if (selectedAssignment && canRecordStudentActivity(selectedAssignment))
      void logStudentAction(selectedAssignment.id, "PARAMETER_TRIAL_COMPLETED", { parameters }).catch(() => undefined);
  };

  const changeAnswer = (field: keyof WorkDraft, value: string) => {
    if (!selectedAssignment) return;
    const draft: WorkDraft = { answer: predictionInput, reasoning: reasoningInput, estimate: estimatedValue, conclusion: conclusionInput, [field]: value };
    writeLocal(workDraftKey(userId, selectedAssignment.id), draft);
    if (field === "conclusion") setConclusionInput(value);
    if (field === "answer") setPredictionInput(value);
    if (field === "reasoning") setReasoningInput(value);
    if (field === "estimate") setEstimatedValue(value);
  };
  const resetPlayback = () => {
    setPlaying(false);
    setMeasurementStopTime(null);
    setFrame(0);
    setAssignedTime(simulation?.time[0] ?? 0);
    setSeekRevision(current => current + 1);
  };
  const list: ComponentProps<typeof AssignmentList> = {
    assignments, loading, error, onRefresh: () => { void loadAssignments(); },
    onSelect: item => { void showAssignment(item, true); },
  };
  const workbench: ComponentProps<typeof AssignmentWorkbench> | null = selectedAssignment ? {
    // closed or taken back by the teacher: the list no longer has it
    assignment: withdrawn ? { ...selectedAssignment, status: "CLOSED" } : selectedAssignment,
    activityType: activityTypeOf(selectedAssignment),
    estimatedValue,
    onEstimatedValueChange: value => changeAnswer("estimate", value),
    onRetrySimulation: () => { void loadAssignedSimulation(selectedAssignment.id, assignmentRequestRef.current, canRecordStudentActivity(selectedAssignment)); },
    predictionSubmitted, submittedPredictionText, predictionInput, reasoningInput,
    isSubmittingPrediction, predictionError,
    assignmentSubmitted: Boolean(selectedAssignment.submissionCompleted && !selectedAssignment.retryAllowed),
    conclusionInput, isSubmittingAssignment, submissionError,
    simulation, time: assignedTime, seekRevision, simLoading, simError, frame, playing, vectors,
    parameterControls: ((simulation?.visualization?.controls ?? []) as LearningControl[]).filter(control => {
      if (activityTypeOf(selectedAssignment) === "MEASUREMENT") return false;
      const questions = typeof selectedAssignment.questions === "object" ? selectedAssignment.questions : null;
      return activityTypeOf(selectedAssignment) !== "PARAMETER_INVESTIGATION" || !questions?.investigation?.parameterKey || control.key === questions.investigation.parameterKey;
    }),
    parameterInitialValues, parameterDraft, parameterError, investigationTrials, explorationTrials, teacherPrompt,
    onBack: closeAssignment,
    onSubmitPrediction: handleSubmitPrediction,
    onSubmitAssignment: handleCompleteAssignment,
    onConclusionChange: value => changeAnswer("conclusion", value),
    onPredictionChange: value => changeAnswer("answer", value),
    onReasoningChange: value => changeAnswer("reasoning", value),
    onToggleVector: key => setVectors(current => ({ ...current, [key]: !current[key] })),
    onTogglePlaying: () => {
      if (!simulation) return;
      setMeasurementStopTime(null);
      if (assignedTime >= (simulation.time.at(-1) ?? 0)) {
        setFrame(0);
        setAssignedTime(simulation.time[0] ?? 0);
        setSeekRevision(current => current + 1);
      }
      setPlaying(current => !current);
    },
    onReset: resetPlayback,
    onPlayToTime: requestedTime => {
      if (!simulation) return;
      const range = measurementPlaybackRange(simulation.time, requestedTime);
      if (!range) return;
      setPlaying(false);
      setFrame(indexAtTime(simulation.time, range.start));
      setAssignedTime(range.start);
      setSeekRevision(current => current + 1);
      setMeasurementStopTime(range.target > range.start ? range.target : null);
    },
    onSeekTime: requestedTime => {
      if (!simulation) return;
      setPlaying(false);
      setMeasurementStopTime(null);
      const start = simulation.time[0] ?? 0;
      const end = simulation.time.at(-1) ?? start;
      const nextTime = Math.min(end, Math.max(start, requestedTime));
      setFrame(indexAtTime(simulation.time, nextTime));
      setAssignedTime(nextTime);
      setSeekRevision(current => current + 1);
    },
    onTimeChange: nextTime => {
      if (!simulation) return;
      const playback = measurementStopTime == null
        ? { time: nextTime, completed: false }
        : measurementPlaybackStep(nextTime, measurementStopTime);
      setFrame(indexAtTime(simulation.time, playback.time));
      setAssignedTime(playback.time);
      if (playback.completed) {
        setPlaying(false);
        setMeasurementStopTime(null);
        setSeekRevision(current => current + 1);
      }
    },
    onPlaybackEnd: () => { setPlaying(false); setMeasurementStopTime(null); },
    onTrialsChange: handleTrialsChange, onTrialRecorded: handleTrialRecorded,
    onParameterChange: handleParameterChange,
    onParameterReset: handleParameterReset,
  } : null;

  return {
    assignments, list, workbench, vectors, close: closeAssignment,
    summary,
    pending: summary.pending,
    completed: summary.submitted,
  };
}
