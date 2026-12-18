import { useConfirm } from "../../../shared/ui/useConfirm";
import { useResource } from "../../../shared/hooks/operationsData";
import { useEffect, useMemo, useRef, useState } from "react";
import { Link, Navigate, useNavigate, useSearchParams } from "react-router-dom";
import { createAssignment, setAssignmentOpen } from "../api/assignmentApi";
import { createLibraryFolder } from "../../library/api/libraryApi";
import { getSimulation } from "../../simulation/api/simulationApi";
import TeacherLibraryPane from "../../library/components/TeacherLibraryPane";
import type { Assignment, AssignmentQuestions, LibraryItem, StudentOption, Simulation, AssignmentActivityType, PersonalizationRequest, TeacherClassOption } from "../../../shared/types/physlive";
import { isStudentRole } from "../../../shared/auth/roles";
import { useSessionStore } from "../../../shared/auth/sessionStore";
import { useTeacherLibrary } from "../../library/hooks/useTeacherLibrary";
import { TeacherAssignmentForm } from "../components/TeacherAssignmentForm";
import { TeacherAssignmentHistory } from "../components/TeacherAssignmentHistory";
import "../styles/assignment-flow.css";
import TeacherComposerForm from "../components/TeacherComposerForm";
import { measurableSeries, parameterControls, simulationEnd } from "../components/assignmentComposer";
import { withoutLastWord } from "../../../shared/lib/textEdges";
import { NoticeToast } from "../../../shared/ui/NoticeToast";
import { apiMessage } from "../../../shared/lib/apiError";
import { gradingProblem } from "../model/personalVersions";


type Props = {
  workspaceLayout?: boolean;
  /** the canvas page of the teacher shell: the composer alone, history lives on "Bài tập đã giao" */
  canvas?: boolean;
};




export default function Assignments({
  workspaceLayout: layout = false,
  canvas = false,
}: Readonly<Props>) {
  // the canvas composer keeps the workspace behaviour (starts on the form, keeps the chosen simulation in the URL)
  const workspaceLayout = layout || canvas;
  const user = useSessionStore((state) => state.user);
  const [confirm, confirmDialog] = useConfirm();
  const { folders, libraryItems, libraryLoading, libraryError, retryLibrary, setFolders } = useTeacherLibrary();
  const [searchParams, setSearchParams] = useSearchParams();
  const queryLibraryItemId = searchParams.get("libraryItemId") ?? "";

  const queryClassId = searchParams.get("classId") ?? "";
  const queryDuplicateFrom = searchParams.get("duplicateFrom") ?? "";
  const prefilledClass = useRef("");
  const prefilledDuplicate = useRef("");
  const isStudent = isStudentRole(user?.role);

  // STAFF ASSIGNMENT STUDIO & SUBMISSIONS MANAGEMENT
  // Only validated simulations can be assigned; the list comes from the shared library store (one request).
  const saved = useMemo(() => libraryItems.filter(item => item.validationStatus === "PASSED" || item.validationStatus === "FLAGGED"), [libraryItems]);
  const [view, setView] = useState<"create" | "history">(() => workspaceLayout ? "create" : "history");
  const [formVersion, setFormVersion] = useState(0);
  const navigate = useNavigate();
  const [selectedClassId, setSelectedClassId] = useState("");
  const [libraryItemId, setLibraryItemId] = useState(
    queryLibraryItemId,
  );
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [prompt, setPrompt] = useState("");
  const [activityType, setActivityType] = useState<AssignmentActivityType>("PREDICT_OBSERVE_EXPLAIN");
  const [assignmentSimulation, setAssignmentSimulation] = useState<Simulation | null>(null);
  const [simulationOptionsLoading, setSimulationOptionsLoading] = useState(false);
  const [simulationOptionsError, setSimulationOptionsError] = useState(false);
  const [targetSeriesSource, setTargetSeriesSource] = useState("");
  const [sampleTime, setSampleTime] = useState("");
  const [measurementTolerance, setMeasurementTolerance] = useState("0.1");
  const [investigationParameter, setInvestigationParameter] = useState("");
  const [investigationOutcome, setInvestigationOutcome] = useState("");
  const [maxScore, setMaxScore] = useState("10");
  const [dueAt, setDueAt] = useState("");
  const [allowLateSubmission, setAllowLateSubmission] = useState(false);
  const [selectedStudents, setSelectedStudents] = useState<number[]>([]);
  const [personalization, setPersonalization] = useState<PersonalizationRequest | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [actionError, setActionError] = useState("");
  const [notice, setNotice] = useState("");

  const teacherData = Boolean(user && !isStudent);
  const assignmentsResource = useResource<Assignment[]>("/assignments/mine/teacher", teacherData);
  const studentsResource = useResource<StudentOption[]>("/user/students", teacherData);
  const classesResource = useResource<TeacherClassOption[]>("/assignments/mine/teacher/classes", teacherData);
  const items = useMemo(() => assignmentsResource.data ?? [], [assignmentsResource.data]);
  const setItems = assignmentsResource.setData;
  const students = studentsResource.data ?? [];
  const classes = useMemo(() => classesResource.data ?? [], [classesResource.data]);
  const loading = assignmentsResource.loading || studentsResource.loading || classesResource.loading;
  const error = actionError || assignmentsResource.error || studentsResource.error || classesResource.error || "";
  const loadData = () => { setActionError(""); return Promise.all([assignmentsResource.refresh(), studentsResource.refresh(), classesResource.refresh()]); };

  useEffect(() => {
    setLibraryItemId(queryLibraryItemId);
  }, [queryLibraryItemId]);

  const updateLibrarySelection = (id: string) => {
    setLibraryItemId(id);
    if (!workspaceLayout) return;
    const next = new URLSearchParams(searchParams);
    if (id) next.set("libraryItemId", id);
    else next.delete("libraryItemId");
    setSearchParams(next, { replace: true });
  };

  const handleCreateLibraryFolder = async (name: string) => {
    try {
      const folder = await createLibraryFolder(name);
      setFolders(current => [...current, folder]);
      return true;
    } catch {
      return false;
    }
  };

  const handleOpenLibraryItem = (item: LibraryItem) => {
    updateLibrarySelection(item.id);
    setView("create");
    return Promise.resolve();
  };

  useEffect(() => {
    const selected = saved.find((item) => item.id === libraryItemId);
    // library titles are often the whole problem statement: prefill at most the form's 160 characters, on a word boundary
    if (selected) setTitle(current => current || (selected.title.length <= 160 ? selected.title : withoutLastWord(selected.title.slice(0, 159)) + "…"));
  }, [saved, libraryItemId]);

  const selectedLibrary = useMemo(
    () => saved.find((item) => item.id === libraryItemId),
    [saved, libraryItemId],
  );

  useEffect(() => {
    let active = true;
    setAssignmentSimulation(null);
    setSimulationOptionsError(false);
    setTargetSeriesSource("");
    setInvestigationParameter("");
    setInvestigationOutcome("");
    setPersonalization(null);
    if (!selectedLibrary?.simulationId) return () => { active = false; };
    setSimulationOptionsLoading(true);
    void getSimulation(selectedLibrary.simulationId).then(simulation => {
      if (!active) return;
      setAssignmentSimulation(simulation);
      const firstSeries = measurableSeries(simulation)[0];
      setTargetSeriesSource(firstSeries?.source ?? "");
      setInvestigationOutcome(firstSeries?.source ?? "");
      setSampleTime(String(simulationEnd(simulation)));
      setInvestigationParameter(parameterControls(simulation)[0]?.key ?? Object.keys(simulation.parameters ?? {})[0] ?? "");
    }).catch(() => {
      if (active) { setAssignmentSimulation(null); setSimulationOptionsError(true); }
    }).finally(() => {
      if (active) setSimulationOptionsLoading(false);
    });
    return () => { active = false; };
  }, [selectedLibrary]);

  useEffect(() => {
    if (!queryClassId || classesResource.loading || prefilledClass.current === queryClassId) return;
    prefilledClass.current = queryClassId;
    const classroom = classes.find(item => item.id === queryClassId);
    if (!classroom) { setActionError("Lớp không còn nằm trong danh sách phân công của bạn."); return; }
    setSelectedClassId(classroom.id);
    setSelectedStudents(classroom.students.map(student => student.id));
  }, [queryClassId, classes, classesResource.loading]);

  useEffect(() => {
    if (!queryDuplicateFrom || assignmentsResource.loading || prefilledDuplicate.current === queryDuplicateFrom) return;
    const source = items.find(item => item.id === queryDuplicateFrom);
    if (!source) return;
    prefilledDuplicate.current = queryDuplicateFrom;
    setLibraryItemId(source.libraryItemId);
    const copyTitle = source.title.startsWith("[Bản sao] ") ? source.title : `[Bản sao] ${source.title}`;
    setTitle(copyTitle.slice(0, 160));
    setDescription(source.description ?? "");
    const q = typeof source.questions === "object" && source.questions !== null ? source.questions : null;
    setPrompt(q?.prompt ?? (typeof source.questions === "string" ? source.questions : ""));
    setActivityType(q?.activityType ?? "PREDICT_OBSERVE_EXPLAIN");
    setMaxScore(String(source.maxScore ?? 10));
    setAllowLateSubmission(source.allowLateSubmission !== false);
    if (source.classId) {
      setSelectedClassId(source.classId);
      setSelectedStudents([...source.studentIds]);
    }
    setNotice("Đã nạp nội dung từ bài cũ — bạn có thể chỉnh sửa đề và giao bài mới.");
  }, [queryDuplicateFrom, items, assignmentsResource.loading]);

  /** The task exactly as it is sent, shared by the submit and the per-student answer check. */
  const questions = useMemo<AssignmentQuestions>(() => {
    const selectedSeries = measurableSeries(assignmentSimulation).find(series => series.source === targetSeriesSource);
    const outcomeSeries = measurableSeries(assignmentSimulation).find(series => series.source === investigationOutcome);
    const selectedControl = parameterControls(assignmentSimulation).find(control => control.key === investigationParameter);
    return {
      prompt: prompt.trim(),
      activityType,
      measurement: activityType === "MEASUREMENT" ? { seriesSource: targetSeriesSource, seriesLabel: selectedSeries?.label ?? targetSeriesSource, unit: selectedSeries?.unit ?? "", sampleTime: Number(sampleTime), tolerance: Number(measurementTolerance) } : undefined,
      investigation: activityType === "PARAMETER_INVESTIGATION" ? { parameterKey: investigationParameter, parameterLabel: selectedControl?.label ?? investigationParameter, outcomeSource: investigationOutcome || undefined, outcomeLabel: outcomeSeries?.label } : undefined,
    };
  }, [assignmentSimulation, targetSeriesSource, investigationOutcome, investigationParameter, prompt, activityType, sampleTime, measurementTolerance]);

  // a different kind of activity, or a different parameter under study, makes the drawn versions meaningless
  useEffect(() => { setPersonalization(null); }, [activityType, investigationParameter]);

  const toggleStudent = (id: number) => {
    setSelectedStudents((curr) =>
      curr.includes(id) ? curr.filter((x) => x !== id) : [...curr, id],
    );
  };

  const classStudents = useMemo(
    () => classes.find(item => item.id === selectedClassId)?.students ?? [],
    [classes, selectedClassId],
  );

  // Giving the work to the whole class is the usual case, so start with everyone selected.
  const handleClassChange = (id: string) => {
    setSelectedClassId(id);
    setSelectedStudents((classes.find(item => item.id === id)?.students ?? []).map(student => student.id));
  };

  useEffect(() => {
    if (!notice) return;
    const timer = globalThis.setTimeout(() => setNotice(""), 8000);
    return () => globalThis.clearTimeout(timer);
  }, [notice]);

  const handleSelectAllStudents = () => {
    if (selectedStudents.length === classStudents.length) {
      setSelectedStudents([]);
    } else {
      setSelectedStudents(classStudents.map((s) => s.id));
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (
      !libraryItemId ||
      !selectedClassId ||
      !title.trim() ||
      !prompt.trim() ||
      !selectedStudents.length ||
      submitting
    )
      return;

    const measurementInvalid = activityType === "MEASUREMENT" && (!targetSeriesSource || !sampleTime.trim() || !Number.isFinite(Number(sampleTime)) || !measurementTolerance.trim() || !Number.isFinite(Number(measurementTolerance)) || Number(measurementTolerance) < 0);
    const investigationInvalid = activityType === "PARAMETER_INVESTIGATION" && (!investigationParameter || !investigationOutcome);
    if (!Number.isFinite(Number(maxScore)) || Number(maxScore) <= 0 || (dueAt && (!Number.isFinite(new Date(dueAt).getTime()) || new Date(dueAt).getTime() <= Date.now())) || measurementInvalid || investigationInvalid) {
      setActionError("Chưa giao được: kiểm tra lại điểm tối đa, cấu hình loại bài và hạn nộp (phải ở tương lai)."); return;
    }
    const personalGrading = personalization ? gradingProblem(personalization.grading) : "";
    if (personalGrading) { setActionError("Chưa giao được: " + personalGrading.charAt(0).toLocaleLowerCase("vi") + personalGrading.slice(1) + " (mục Mỗi học sinh một đề)"); return; }
    setSubmitting(true);
    setActionError("");
    setNotice("");
    try {
      await createAssignment({
        libraryItemId,
        classId: selectedClassId,
        title: title.trim(),
        description: description.trim() || undefined,
        questions,
        personalization: personalization ?? undefined,
        studentIds: selectedStudents,
        dueAt: dueAt ? new Date(dueAt).toISOString() : undefined,
        allowLateSubmission,
        maxScore: Number(maxScore) || 10,
      });
      setFormVersion(version => version + 1);
      // The workspace keeps assignment history in the right rail, so switch
      // back to a fresh composer after sending instead of leaving the center empty.
      setView(workspaceLayout ? "create" : "history");
      setTitle("");
      setDescription("");
      setPrompt("");
      setActivityType("PREDICT_OBSERVE_EXPLAIN");
      setPersonalization(null);
      setDueAt("");
      setAllowLateSubmission(false);
      setMaxScore("10");
      const nextClass = queryClassId ? classes.find(item => item.id === selectedClassId) : undefined;
      setSelectedStudents(nextClass?.students.map(student => student.id) ?? []);
      setSelectedClassId(nextClass?.id ?? "");
      updateLibrarySelection("");
      setNotice("Đã giao bài tập cho học sinh thành công.");
      await loadData();
    } catch (cause) {
      setActionError(apiMessage(cause, "Không thể giao bài. Hãy kiểm tra mô phỏng, lớp và danh sách học sinh đã chọn."));
    } finally {
      setSubmitting(false);
    }
  };

  // Grading lives in the class, on the tab that lists the submissions of this assignment.
  const handleOpenSubmissions = (assignment: Assignment) => navigate(assignment.classId ? `/lab/classes/${assignment.classId}?tab=assignments&assignment=${encodeURIComponent(assignment.id)}` : "/lab/classes");

  const handleToggleOpen = async (assignment: Assignment) => {
    const closing = assignment.status === "ACTIVE";
    if (closing && !(await confirm({ title: "Đóng bài tập", message: `Đóng bài “${assignment.title}”? Học sinh chưa nộp sẽ không nộp được nữa. Bạn có thể mở lại sau.`, confirmLabel: "Đóng bài" }))) return;
    setActionError("");
    try {
      const updated = await setAssignmentOpen(assignment.id, !closing);
      setItems(current => current.map(item => item.id === updated.id ? updated : item));
    } catch {
      setActionError(closing ? "Chưa đóng được bài tập. Vui lòng thử lại." : "Chưa mở lại được bài tập. Vui lòng thử lại.");
    }
  };

  if (isStudent) return <Navigate to="/student/assignments" replace />;
  if (!user)
    return (
      <main className="main student-main">
        <div className="modern-container">
          <div className="modern-card">
            <h1>Đăng nhập để xem bài tập</h1>
            <p className="muted">
              Khu vực này dành cho giáo viên và học sinh đã đăng nhập.
            </p>
          </div>
        </div>
      </main>
    );

  const formProps = {
    workspaceLayout,
    saved,
    selectedLibrary,
    libraryItemId,
    title,
    description,
    prompt,
    activityType,
    simulation: assignmentSimulation,
    simulationOptionsLoading,
    simulationOptionsError,
    targetSeriesSource,
    sampleTime,
    measurementTolerance,
    investigationParameter,
    investigationOutcome,
    maxScore,
    dueAt,
    allowLateSubmission,
    onAllowLateSubmissionChange: setAllowLateSubmission,
    students: classStudents,
    classes,
    selectedClassId,
    selectedStudents,
    submitting,
    onSubmit: handleSubmit,
    onLibraryChange: updateLibrarySelection,
    onTitleChange: setTitle,
    onPromptChange: setPrompt,
    onActivityTypeChange: setActivityType,
    onTargetSeriesSourceChange: setTargetSeriesSource,
    onSampleTimeChange: setSampleTime,
    onMeasurementToleranceChange: setMeasurementTolerance,
    onInvestigationParameterChange: setInvestigationParameter,
    onInvestigationOutcomeChange: setInvestigationOutcome,
    onMaxScoreChange: setMaxScore,
    onDueAtChange: setDueAt,
    onDescriptionChange: setDescription,
    onToggleStudent: toggleStudent,
    onSelectAll: handleSelectAllStudents,
    onClassChange: handleClassChange,
    personalization,
    onPersonalizationChange: setPersonalization,
    questions,
  };

  // the workspace keeps showing its saved simulations while the assignment list reloads
  const formLoading = libraryLoading || (loading && !(workspaceLayout && saved.length > 0));
  const renderCanvasPage = () => (
    <main className="page">
      <div className="ph"><div><p className="eyebrow">Giao bài mới</p><h1 className="h1">Thiết kế bài tập mô phỏng</h1><p className="sub">Chọn mô phỏng, đặt câu hỏi và giao cho lớp của bạn.</p></div>
        {queryClassId && classes.some(item => item.id === queryClassId) && <Link className="btn btn-ghost" to={"/lab/classes/" + encodeURIComponent(queryClassId)}>Quay lại lớp {classes.find(item => item.id === queryClassId)?.name}</Link>}</div>
      <NoticeToast message={notice} onDismiss={() => setNotice("")} />
      {error && <p className="badge b-danger" role="alert" style={{ alignSelf: "flex-start", margin: 0 }}>{error}</p>}
      {libraryLoading || (loading && saved.length === 0)
        ? <section className="card" aria-live="polite" aria-atomic="true" aria-busy="true" aria-label="Đang tải dữ liệu bài tập"><div className="card-b form">
          {["38%", "100%", "100%", "64%", "100%", "100%"].map((width, index) => <span key={index} /* NOSONAR: fixed skeleton bars, never reordered */ className="sk" style={{ height: index % 3 === 0 ? 12 : 36, width }} />)}</div></section>
        : <TeacherComposerForm key={formVersion} {...formProps} />}
      {confirmDialog}
    </main>
  );
  if (canvas) return renderCanvasPage();

  return (
    <div
      className={
        workspaceLayout ? "learn-workspace assignment-workspace-main" : "main"
      }
    >
      {workspaceLayout && <TeacherLibraryPane
        folders={folders}
        items={libraryItems}
        currentSimulationId=""
        loading={libraryLoading}
        error={libraryError}
        openingId={null}
        onCreateFolder={handleCreateLibraryFolder}
        onOpen={handleOpenLibraryItem}
        onRetry={retryLibrary}
      />}
      <div
        className={
          workspaceLayout
            ? "assignment-workspace-container"
            : "modern-container"
        }
      >
        <div className={workspaceLayout ? "assignment-workspace-content" : "assignment-workspace-content-standard"}>
        {queryClassId && classes.some(item => item.id === queryClassId) && <p><Link to={"/lab/classes/" + encodeURIComponent(queryClassId)}>← Quay lại lớp {classes.find(item => item.id === queryClassId)?.name}</Link></p>}
        <NoticeToast message={notice} onDismiss={() => setNotice("")} />
        {error && (
          <div
            className="status-pill fail assignment-banner" role="alert"
          >
            {error}
          </div>
        )}

        {!workspaceLayout && <header className="assignment-flow-header"><div><span className="assignment-eyebrow">Không gian giáo viên</span><h1>Bài tập mô phỏng</h1><p>Soạn bài, giao cho học sinh và theo dõi bài nộp tại một nơi.</p></div><button type="button" className="prediction-submit-btn" onClick={() => setView("create")}>+ Giao bài mới</button></header>}
        {!workspaceLayout && <div className="modern-tabs"><button className={`modern-tab-btn ${view === "history" ? "active" : ""}`} onClick={() => setView("history")}>Bài đã giao · {items.length}</button><button className={`modern-tab-btn ${view === "create" ? "active" : ""}`} onClick={() => setView("create")}>Soạn bài tập</button></div>}
        {view === "create" && formLoading && <div className={`modern-card assignment-skeleton${workspaceLayout ? " assignment-workspace-panel" : ""}`} aria-live="polite" aria-atomic="true" aria-label="Đang tải dữ liệu bài tập">
          <span className="skeleton skeleton-title" /><span className="skeleton skeleton-line" style={{ width: "62%" }} />
          <div className="assignment-skeleton-steps"><span className="skeleton" /><span className="skeleton" /><span className="skeleton" /></div>
          <span className="skeleton skeleton-label" /><span className="skeleton skeleton-field" />
          <span className="skeleton skeleton-label" />
          <div className="assignment-skeleton-grid"><span className="skeleton" /><span className="skeleton" /><span className="skeleton" /><span className="skeleton" /></div>
          <span className="skeleton skeleton-label" /><span className="skeleton skeleton-field" />
          <span className="skeleton skeleton-label" /><span className="skeleton skeleton-area" />
        </div>}
        <div
          className="assignment-flow-body"
        >
          {view === "create" && !formLoading && <TeacherAssignmentForm
            key={formVersion}
            {...formProps}
          />}

          {!workspaceLayout && view === "history" && <TeacherAssignmentHistory
          key={queryClassId}
          initialClassId={queryClassId}
            workspaceLayout={workspaceLayout}
            items={items}
            classes={classes}
            students={students}
            loading={loading}
            onRefresh={loadData}
            onOpenSubmissions={handleOpenSubmissions}
            onToggleOpen={assignment => void handleToggleOpen(assignment)}
          />}
        </div>

        </div>
      </div>
      {workspaceLayout && <aside className="assignment-history-rail" aria-label="Danh sách bài đã giao">
        <TeacherAssignmentHistory
          key={queryClassId}
          initialClassId={queryClassId}
          workspaceLayout
          items={items}
          classes={classes}
          students={students}
          loading={loading}
          onRefresh={loadData}
          onOpenSubmissions={handleOpenSubmissions}
            onToggleOpen={assignment => void handleToggleOpen(assignment)}
        />
      </aside>}
      {confirmDialog}
    </div>
  );
}
