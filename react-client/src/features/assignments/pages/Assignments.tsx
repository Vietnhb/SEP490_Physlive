import { failedLoads } from "../../../shared/hooks/failedLoad";
import LoadFailed from "../../../shared/ui/LoadFailed";
import { useResource } from "../../../shared/hooks/operationsData";
import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { createAssignment, newSendingKey } from "../api/assignmentApi";
import { getSimulation } from "../../simulation/api/simulationApi";
import type { Assignment, AssignmentActivityType, CreateAssignment, PersonalizationRequest, Simulation, TeacherClassOption } from "../../../shared/types/physlive";
import { useSessionStore } from "../../../shared/auth/sessionStore";
import { useTeacherLibrary } from "../../library/hooks/useTeacherLibrary";
import TeacherComposerForm, { ComposerLoading } from "../components/TeacherComposerForm";
import { activityQuestions, copiedPersonalization, settingsFor, settingsOf, type ActivitySettings } from "../components/assignmentComposer";
import { withoutLastWord } from "../../../shared/lib/textEdges";
import { clearLocal, readLocal, writeLocal } from "../../../shared/lib/localDraft";
import { serverNow } from "../../../shared/lib/serverClock";
import { NoticeToast } from "../../../shared/ui/NoticeToast";
import { apiMessage } from "../../../shared/lib/apiError";
import { gradingProblem } from "../model/personalVersions";
import { questionPrompt } from "../model/teacherAssignmentUtils";

/** What has been filled in and not sent yet; kept in this browser until the work is given. */
type ComposerDraft = {
  duplicateOf: string; libraryItemId: string; title: string; autoTitle: string; description: string; prompt: string;
  activityType: AssignmentActivityType; settings: ActivitySettings; maxScore: string; dueAt: string; allowLateSubmission: boolean;
  classId: string; students: number[]; personalization: PersonalizationRequest | null;
};
const draftKeyOf = (userId: number | undefined) => `physlive.assignmentDraft.${userId ?? "guest"}`;
const NO_SETTINGS: ActivitySettings = { targetSeriesSource: "", sampleTime: "", measurementTolerance: "0.1", investigationParameter: "", investigationOutcome: "" };

/** Library titles are often the whole problem statement: at most the form's 160 characters, cut on a word boundary. */
const titleFrom = (title: string) => title.length <= 160 ? title : withoutLastWord(title.slice(0, 159)) + "…";

/** The "Giao bài mới" page: composes one assignment and gives it to a class. */
export default function Assignments() {
  const user = useSessionStore((state) => state.user);
  const navigate = useNavigate();
  const { libraryItems, libraryLoading, libraryError, retryLibrary } = useTeacherLibrary();
  const [searchParams, setSearchParams] = useSearchParams();
  const queryLibraryItemId = searchParams.get("libraryItemId") ?? "";
  const queryClassId = searchParams.get("classId") ?? "";
  const queryDuplicateFrom = searchParams.get("duplicateFrom") ?? "";
  const draftKey = draftKeyOf(user?.id);

  // unfinished work comes back, unless this page was opened to give another simulation or copy another assignment
  const [kept] = useState(() => {
    const draft = readLocal<ComposerDraft>(draftKey);
    return draft && (!queryDuplicateFrom || draft.duplicateOf === queryDuplicateFrom)
      && (!queryLibraryItemId || draft.libraryItemId === queryLibraryItemId) ? draft : null;
  });
  const [resumed, setResumed] = useState(Boolean(kept));

  // Only validated simulations can be assigned; the list comes from the shared library store (one request).
  const saved = useMemo(() => libraryItems.filter(item => item.validationStatus === "PASSED" || item.validationStatus === "FLAGGED"), [libraryItems]);
  const [formVersion, setFormVersion] = useState(0);
  const [libraryItemId, setLibraryItemId] = useState(kept?.libraryItemId ?? queryLibraryItemId);
  const [title, setTitle] = useState(kept?.title ?? "");
  const [description, setDescription] = useState(kept?.description ?? "");
  const [prompt, setPrompt] = useState(kept?.prompt ?? "");
  const [activityType, setActivityType] = useState<AssignmentActivityType>(kept?.activityType ?? "PREDICT_OBSERVE_EXPLAIN");
  const [settings, setSettings] = useState<ActivitySettings>(kept?.settings ?? NO_SETTINGS);
  const [maxScore, setMaxScore] = useState(kept?.maxScore ?? "10");
  const [dueAt, setDueAt] = useState(kept?.dueAt ?? "");
  const [allowLateSubmission, setAllowLateSubmission] = useState(kept?.allowLateSubmission ?? false);
  const [chosenClassId, setChosenClassId] = useState(kept?.classId ?? "");
  const [chosenStudents, setChosenStudents] = useState<number[]>(kept?.students ?? []);
  const [personalization, setPersonalization] = useState<PersonalizationRequest | null>(kept?.personalization ?? null);
  const [simulation, setSimulation] = useState<Simulation | null>(null);
  const [simulationOptionsLoading, setSimulationOptionsLoading] = useState(false);
  const [simulationOptionsError, setSimulationOptionsError] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [actionError, setActionError] = useState("");
  const [notice, setNotice] = useState("");
  /** The title filled in from the simulation: it follows the simulation until the teacher writes their own. */
  const autoTitle = useRef(kept?.autoTitle ?? "");
  /** Settings to use once this simulation is loaded, in place of its first quantities. */
  const waiting = useRef(kept ? { libraryItemId: kept.libraryItemId, settings: kept.settings, personalization: kept.personalization } : null);
  const prefilledClass = useRef(kept?.classId ?? "");
  const prefilledDuplicate = useRef(kept ? queryDuplicateFrom : "");
  /** One key for each form as it is sent: sent again unchanged after a lost answer, the server gives the work once. */
  const sending = useRef({ body: "", key: "" });

  const classesResource = useResource<TeacherClassOption[]>("/assignments/mine/teacher/classes", Boolean(user));
  const copiedResource = useResource<Assignment[]>("/assignments/mine/teacher", Boolean(user && queryDuplicateFrom));
  const classes = useMemo(() => classesResource.data ?? [], [classesResource.data]);
  const loading = classesResource.loading || (Boolean(queryDuplicateFrom) && copiedResource.loading);

  // a class no longer taught, or a student who has left it, cannot be given work
  const selectedClass = classes.find(item => item.id === chosenClassId);
  const selectedClassId = selectedClass?.id ?? "";
  const classStudents = useMemo(() => selectedClass?.students ?? [], [selectedClass]);
  const selectedStudents = useMemo(() => {
    const members = new Set(classStudents.map(student => student.id));
    return chosenStudents.filter(id => members.has(id));
  }, [chosenStudents, classStudents]);

  const selectedLibrary = useMemo(() => saved.find(item => item.id === libraryItemId), [saved, libraryItemId]);
  const simulationId = selectedLibrary?.simulationId;
  const simulationTitle = selectedLibrary?.title;

  const updateLibrarySelection = (id: string) => {
    setLibraryItemId(id);
    const next = new URLSearchParams(searchParams);
    if (id) next.set("libraryItemId", id);
    else next.delete("libraryItemId");
    setSearchParams(next, { replace: true });
  };

  const shownQuery = useRef(queryLibraryItemId);
  useEffect(() => {
    if (shownQuery.current === queryLibraryItemId) return;
    shownQuery.current = queryLibraryItemId;
    setLibraryItemId(queryLibraryItemId);
  }, [queryLibraryItemId]);

  useEffect(() => {
    if (!simulationTitle) return;
    const before = autoTitle.current, next = titleFrom(simulationTitle);
    autoTitle.current = next;
    setTitle(current => !current || current === before ? next : current);
  }, [libraryItemId, simulationTitle]);

  // keyed by ids: the library being read again must not undo what the teacher has set
  useEffect(() => {
    let active = true;
    setSimulation(null);
    setSimulationOptionsError(false);
    if (!simulationId) return () => { active = false; };
    setSimulationOptionsLoading(true);
    void getSimulation(simulationId).then(loaded => {
      if (!active) return;
      const own = waiting.current?.libraryItemId === libraryItemId ? waiting.current : null;
      waiting.current = null;
      setSimulation(loaded);
      setSettings(current => settingsFor(loaded, own?.settings, current.measurementTolerance));
      setPersonalization(own?.personalization ?? null);
    }).catch(() => {
      if (active) setSimulationOptionsError(true);
    }).finally(() => {
      if (active) setSimulationOptionsLoading(false);
    });
    return () => { active = false; };
  }, [libraryItemId, simulationId]);

  useEffect(() => {
    if (!queryClassId || queryDuplicateFrom || classesResource.loading || prefilledClass.current === queryClassId) return;
    prefilledClass.current = queryClassId;
    const classroom = classes.find(item => item.id === queryClassId);
    if (!classroom) { setActionError("Lớp không còn nằm trong danh sách phân công của bạn."); return; }
    setChosenClassId(classroom.id);
    setChosenStudents(classroom.students.map(student => student.id));
  }, [queryClassId, queryDuplicateFrom, classes, classesResource.loading]);

  const copied = copiedResource.data;
  useEffect(() => {
    if (!queryDuplicateFrom || !copied || prefilledDuplicate.current === queryDuplicateFrom) return;
    prefilledDuplicate.current = queryDuplicateFrom;
    const source = copied.find(item => item.id === queryDuplicateFrom);
    if (!source) { setActionError("Không tìm thấy bài cần sao chép."); return; }
    const questions = typeof source.questions === "object" ? source.questions : null;
    waiting.current = { libraryItemId: source.libraryItemId, settings: { ...NO_SETTINGS, ...settingsOf(questions) }, personalization: copiedPersonalization(source.personal) };
    setLibraryItemId(source.libraryItemId);
    setTitle((source.title.startsWith("[Bản sao] ") ? source.title : `[Bản sao] ${source.title}`).slice(0, 160));
    setDescription(source.description ?? "");
    setPrompt(questionPrompt(source.questions) || (typeof source.questions === "string" ? source.questions : ""));
    setActivityType(questions?.activityType ?? "PREDICT_OBSERVE_EXPLAIN");
    setMaxScore(String(source.maxScore ?? 10));
    setAllowLateSubmission(source.allowLateSubmission !== false);
    setChosenClassId(source.classId ?? "");
    setChosenStudents([...source.studentIds]);
    setNotice("Đã nạp nội dung từ bài cũ. Bạn chọn lại hạn nộp rồi giao bài mới.");
  }, [queryDuplicateFrom, copied]);

  /** The task exactly as it is sent, shared by the submit and the per-student answer check. */
  const questions = useMemo(() => activityQuestions(prompt, activityType, settings, simulation), [prompt, activityType, settings, simulation]);

  // a simulation still loading has not taken its settings yet, so nothing is kept until it has
  const settled = !simulationOptionsLoading && (!simulationId || Boolean(simulation) || simulationOptionsError);
  const written = Boolean(prompt.trim() || description.trim() || personalization || dueAt || activityType !== "PREDICT_OBSERVE_EXPLAIN" || (title.trim() && title !== autoTitle.current));
  useEffect(() => {
    if (submitting || !settled) return;
    if (!written) { if (resumed) clearLocal(draftKey); return; }
    writeLocal(draftKey, { duplicateOf: queryDuplicateFrom, libraryItemId, title, autoTitle: autoTitle.current, description, prompt, activityType, settings,
      maxScore, dueAt, allowLateSubmission, classId: chosenClassId, students: chosenStudents, personalization } satisfies ComposerDraft);
  }, [submitting, settled, written, resumed, draftKey, queryDuplicateFrom, libraryItemId, title, description, prompt, activityType, settings, maxScore, dueAt, allowLateSubmission, chosenClassId, chosenStudents, personalization]);

  /** An empty form for the next assignment; opened from a class it stays on that class. */
  const startOver = () => {
    clearLocal(draftKey);
    setResumed(false);
    setFormVersion(version => version + 1);
    autoTitle.current = "";
    waiting.current = null;
    setTitle("");
    setDescription("");
    setPrompt("");
    setActivityType("PREDICT_OBSERVE_EXPLAIN");
    setSettings(NO_SETTINGS);
    setPersonalization(null);
    setDueAt("");
    setAllowLateSubmission(false);
    setMaxScore("10");
    const next = queryClassId ? classes.find(item => item.id === queryClassId) : undefined;
    setChosenClassId(next?.id ?? "");
    setChosenStudents(next?.students.map(student => student.id) ?? []);
    setLibraryItemId("");
    const address = new URLSearchParams(searchParams);
    address.delete("libraryItemId");
    address.delete("duplicateFrom");
    setSearchParams(address, { replace: true });
  };

  useEffect(() => {
    if (!notice) return;
    const timer = globalThis.setTimeout(() => setNotice(""), 8000);
    return () => globalThis.clearTimeout(timer);
  }, [notice]);

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!libraryItemId || !selectedClassId || !title.trim() || !prompt.trim() || !selectedStudents.length || submitting) return;
    if (dueAt && !(new Date(dueAt).getTime() > serverNow())) { setActionError("Chưa giao được: hạn nộp phải ở tương lai."); return; }
    const personalGrading = personalization ? gradingProblem(personalization.grading) : "";
    if (personalGrading) { setActionError("Chưa giao được: " + personalGrading.charAt(0).toLocaleLowerCase("vi") + personalGrading.slice(1) + " (mục Mỗi học sinh một đề)"); return; }
    const request: CreateAssignment = {
      libraryItemId,
      classId: selectedClassId,
      title: title.trim(),
      description: description.trim() || undefined,
      questions,
      personalization: personalization ?? undefined,
      studentIds: selectedStudents,
      dueAt: dueAt ? new Date(dueAt).toISOString() : undefined,
      allowLateSubmission,
      maxScore: Number(maxScore),
    };
    const body = JSON.stringify(request);
    if (sending.current.body !== body) sending.current = { body, key: newSendingKey() };
    setSubmitting(true);
    setActionError("");
    setNotice("");
    try {
      await createAssignment(request, sending.current.key);
      sending.current = { body: "", key: "" };
      startOver();
      setNotice("Đã giao bài tập cho học sinh thành công.");
    } catch (cause) {
      setActionError(apiMessage(cause, "Chưa nhận được phản hồi của máy chủ. Bài soạn vẫn còn, hãy bấm giao lại; lớp sẽ không nhận trùng."));
    } finally {
      setSubmitting(false);
    }
  };

  const error = actionError || copiedResource.error || classesResource.error || "";
  const notLoaded = !actionError && (libraryError && !libraryItems.length ? { data: undefined, error: libraryError, refreshing: libraryLoading, refresh: retryLibrary } : failedLoads(classesResource)[0]);
  if (notLoaded) return <main className="page"><LoadFailed title="Giao bài mới" parts={[notLoaded]} /></main>;
  const openedFrom = classes.find(item => item.id === queryClassId);
  return <main className="page">
    <div className="ph"><div><h1 className="h1">Giao bài mới</h1></div>
      <span className="actions" style={{ gap: 8 }}>
        {resumed && written && <button type="button" className="btn btn-ghost" disabled={submitting} onClick={startOver}>Bỏ bản nháp, soạn mới</button>}
        {openedFrom && <Link className="btn btn-ghost" to={"/lab/classes/" + encodeURIComponent(openedFrom.id)}>Quay lại lớp {openedFrom.name}</Link>}
      </span></div>
    <NoticeToast message={notice} onDismiss={() => setNotice("")} />
    {error && <p className="badge b-danger" role="alert" style={{ alignSelf: "flex-start", margin: 0 }}>{error}</p>}
    {libraryLoading || (loading && saved.length === 0)
      ? <ComposerLoading />
      : <TeacherComposerForm key={formVersion} {...{
        saved, selectedLibrary, libraryItemId, title, description, prompt, activityType, simulation, simulationOptionsLoading, simulationOptionsError,
        settings, maxScore, dueAt, allowLateSubmission, classes, students: classStudents, selectedClassId, selectedStudents, submitting, personalization, questions,
      }}
        onSubmit={event => void handleSubmit(event)}
        onCancel={() => { clearLocal(draftKey); void navigate(-1); }}
        onLibraryChange={updateLibrarySelection}
        onTitleChange={setTitle}
        onPromptChange={setPrompt}
        // another kind of activity, or another parameter under study, makes the drawn versions meaningless
        onActivityTypeChange={value => { if (value !== activityType) { setActivityType(value); setPersonalization(null); } }}
        onSettingsChange={change => { setSettings(current => ({ ...current, ...change })); if (change.investigationParameter !== undefined) setPersonalization(null); }}
        onMaxScoreChange={setMaxScore}
        onDueAtChange={setDueAt}
        onAllowLateSubmissionChange={setAllowLateSubmission}
        onDescriptionChange={setDescription}
        onToggleStudent={id => setChosenStudents(current => current.includes(id) ? current.filter(item => item !== id) : [...current, id])}
        onSelectAll={() => setChosenStudents(selectedStudents.length === classStudents.length ? [] : classStudents.map(student => student.id))}
        // giving the work to the whole class is the usual case, so everyone starts selected
        onClassChange={id => { setChosenClassId(id); setChosenStudents((classes.find(item => item.id === id)?.students ?? []).map(student => student.id)); }}
        onPersonalizationChange={setPersonalization} />}
  </main>;
}
