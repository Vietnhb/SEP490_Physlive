import { useCallback, useEffect, useRef, useState, type ClipboardEvent, type DragEvent, type FormEvent } from "react";
import { useSearchParams } from "react-router-dom";
import axios, { type AxiosResponse } from "axios";
import { confirmSimulationExplanation, openGeneratedSimulation, updateSavedSimulationVisual, confirmSimulationInput, recognizeSimulationImage, understandSimulationText, recomputeSimulation, reviseSimulationIntent, reportSimulationRenderFailure, type IntentResult, type SimulationParameter, type GeneratedSimulationResult, type SimulationSourceMode, type SimulationValidation, type RecognitionResult } from "../api/simulationUnderstandingApi";
import { clearDraft, hasDraft, readDraft, writeDraft } from "../model/simulationDraft";
import { forgetJob, leftJob, rememberedJob, rememberJob } from "../model/simulationJob";
import { getJob, jobTaken, JOB_LOST, newJobId, runJob, waitForJob, type JobHeaders, type JobState } from "../../../shared/api/longJob";
import type { SolverTimeline } from "../model/svgScene";
import type { TeacherPresentation } from "../model/teacherPresentation";
import { createLibraryFolder } from "../../library/api/libraryApi";
import { useSessionStore } from "../../../shared/auth/sessionStore";
import { canTeach } from "../../../shared/auth/permissions";
import type { LibraryFolder, LibraryItem } from "../../../shared/types/physlive";

type LibraryWorkspaceState = {
  folders: LibraryFolder[];
  libraryItems: LibraryItem[];
  libraryLoading: boolean;
  libraryError: string;
  retryLibrary: () => void;
  setFolders: (change: (folders: LibraryFolder[]) => LibraryFolder[]) => void;
  setLibraryItems: (change: (items: LibraryItem[]) => LibraryItem[]) => void;
  /** The Vietnamese name of a topic code; absent where no catalogue is loaded. */
  topicName?: (code?: string | null) => string;
};

/** What "opening" names while the unsaved simulation is being brought back. */
const DRAFT = "draft";
const MAX_IMAGE_BYTES = 8 * 1024 * 1024;
const IMAGE_MIME_TYPES = new Set(["image/png", "image/jpeg", "image/webp"]);

function getError(error: unknown) {
  if (axios.isAxiosError<{ message?: string }>(error))
    return error.response?.data?.message || "Máy chủ không thể hoàn tất bước này. Vui lòng thử lại.";
  return error instanceof Error ? error.message : "Đã xảy ra lỗi không mong muốn. Vui lòng thử lại.";
}

/** The exact program currently displayed; legacy content is retained for regeneration diagnostics. */
export function visualSource(simulation: GeneratedSimulationResult) {
  const program = simulation.simulationSpec.visualProgram;
  if (program?.code?.trim()) return program.code;
  if (simulation.code?.trim()) return simulation.code;
  return program?.scene ? JSON.stringify(program.scene, null, 1) : "";
}

/** Owns the simulation workflow and async cleanup, independently of panel markup. */
export function useSimulationWorkspace(libraryState: LibraryWorkspaceState) {
  const [searchParams] = useSearchParams();
  const requestedSimulationId = searchParams.get("simulationId");
  const user = useSessionStore((state) => state.user);
  const canManageLearningContent = canTeach(user) || !user;
  const userId = user?.id;
  // an unsaved simulation comes back after a reload; a link to a saved one goes first and leaves the draft where it is
  const [restoring] = useState(() => !requestedSimulationId && hasDraft(userId));

  const { folders, setFolders, setLibraryItems, libraryItems, libraryLoading, libraryError, retryLibrary } = libraryState;
  const [saveOpen, setSaveOpen] = useState(false);
  const [savedMessage, setSavedMessage] = useState("");
  // stable, so the notice's five-second timer is not restarted by every frame of a playing simulation
  const dismissSaved = useCallback(() => setSavedMessage(""), []);
  const [currentSimulationId, setCurrentSimulationId] = useState("");
  const [openingId, setOpeningId] = useState<string | null>(requestedSimulationId ?? (restoring ? DRAFT : null));

  const [sourceMode, setSourceMode] = useState<SimulationSourceMode>("TEXT");
  const [text, setText] = useState("");
  const [sourceFile, setSourceFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [busy, setBusy] = useState(() => Boolean(requestedSimulationId) || restoring || rememberedJob(userId) !== null);
  /** When the AI work on screen began, which may be before the page was last loaded. */
  const [workingSince, setWorkingSince] = useState<number>();
  const [error, setError] = useState<string | null>(null);
  const [recognition, setRecognition] = useState<RecognitionResult | null>(null);
  const [correction, setCorrection] = useState("");
  const [editingRecognition, setEditingRecognition] = useState(false);
  const [intent, setIntent] = useState<IntentResult | null>(null);
  const [revision, setRevision] = useState("");
  const [simulation, setSimulation] = useState<GeneratedSimulationResult | null>(null);
  const [liveTimeline, setLiveTimeline] = useState<SolverTimeline | null>(null);
  const [presentation, setPresentation] = useState<TeacherPresentation | null>(null);
  const [renderError, setRenderError] = useState("");
  const [values, setValues] = useState<Record<string, number>>({});
  const [runValues, setRunValues] = useState<Record<string, number>>({});
  const [sandboxKey, setSandboxKey] = useState(0);
  const [validation, setValidation] = useState<SimulationValidation | null>(null);
  const [locallyAdjusted, setLocallyAdjusted] = useState(false);
  /** True from a parameter change until the recomputed motion arrives. */
  const [recomputing, setRecomputing] = useState(false);
  /** Why the last slider change could not be solved; the scene still shows the run before it. */
  const [adjustError, setAdjustError] = useState("");

  // The AI's work goes on at the server when this page is left. `held` is the work whose result only the server keeps:
  // it is let go once the result is in this browser's own draft, shown as refused, or given up.
  const held = useRef<string | null>(null);
  const leaving = useRef(new AbortController());
  useEffect(() => {
    leaving.current = new AbortController();
    const left = leaving.current;
    return () => left.abort();
  }, []);
  const letGo = useCallback((id: string | null) => {
    if (!id) return;
    if (held.current === id) { held.current = null; forgetJob(userId); }
    jobTaken(id).catch(cause => { console.warn("The server still offers a result this page has", cause); });
  }, [userId]);

  const restoreSaved = useCallback((result: GeneratedSimulationResult, id: string) => {
    if (!result.presentation) throw new Error("Máy chủ chưa trả hợp đồng trình bày cho luồng tạo mô phỏng.");
    const params = result.presentation.parameters;
    setPresentation(result.presentation);
    setSimulation(result);
    setIntent({ ...result, stage: "EXPLAIN" });
    setRecognition(null);
    setText(result.description);
    setLiveTimeline(result.simulationSpec.solverTimeline ?? null);
    setValues(params); setRunValues(params);
    setValidation(result.validation);
    setLocallyAdjusted(false); setRecomputing(false);
    setRenderError("");
    setSaveOpen(false); setSavedMessage("");
    setCurrentSimulationId(id);
    setSandboxKey(key => key + 1);
  }, []);

  // set below, where the steps it resumes are defined
  const resume = useRef<(job: JobState, savedId?: string) => void>(() => undefined);
  useEffect(() => {
    let cancelled = false;
    const remembered = rememberedJob(userId);
    // a link to a saved simulation shows that one; work of another keeps until the workspace is opened without it
    const mayResume = userId !== undefined && (!requestedSimulationId || remembered?.savedId === requestedSimulationId);
    const bringBack = async () => {
      if (requestedSimulationId) {
        try {
          const result = await openGeneratedSimulation(requestedSimulationId);
          if (!cancelled) restoreSaved(result, requestedSimulationId);
        } catch (cause) { if (!cancelled) setError(getError(cause)); }
      } else if (restoring && userId !== undefined) {
        try {
          const draft = await readDraft(userId);
          if (cancelled) return;
          if (!draft) await clearDraft(userId);
          else {
            setText(draft.text); setIntent(draft.intent); setSimulation(draft.simulation);
            setLiveTimeline(draft.liveTimeline); setPresentation(draft.presentation); setValidation(draft.validation);
            setValues(draft.values); setRunValues(draft.runValues);
          }
        } catch (cause) { console.error("The unsaved simulation could not be read back", cause); }
      }
      if (cancelled) return;
      setOpeningId(null);
      if (!mayResume) { setBusy(false); return; }
      // without work of this tab's own the page is ready while it asks
      if (!remembered) setBusy(false);
      try {
        const job = remembered ? await getJob(remembered.id) : await leftJob();
        if (cancelled || held.current) return;
        if (job) resume.current(job, remembered?.savedId);
        else setBusy(false);
      } catch (cause) {
        if (cancelled || held.current) return;
        setBusy(false);
        if (!remembered) return;
        if (axios.isAxiosError(cause) && cause.response?.status === 404) {
          forgetJob(userId);
          setText(current => current || remembered.text);
          setError(JOB_LOST);
        } else setError(getError(cause));
      }
    };
    void bringBack();
    return () => { cancelled = true; };
  }, [requestedSimulationId, restoring, restoreSaved, userId]);

  const unsaved = Boolean(simulation || intent) && !currentSimulationId;
  useEffect(() => {
    // between two states (building, recomputing) the last whole one stays kept
    if (!unsaved || userId === undefined || busy || recomputing) return;
    const result = held.current;
    writeDraft(userId, { text, intent, simulation, liveTimeline, presentation, validation, values, runValues })
      .then(() => letGo(result))
      .catch(cause => { console.error("The unsaved simulation could not be kept on this browser", cause); });
  }, [unsaved, userId, busy, recomputing, letGo, text, intent, simulation, liveTimeline, presentation, validation, values, runValues]);
  const dropDraft = () => {
    if (userId !== undefined) clearDraft(userId).catch(cause => { console.error("The kept simulation could not be removed", cause); });
  };

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  const acceptImage = (file: File) => {
    if (!IMAGE_MIME_TYPES.has(file.type)) {
      setError("Vui lòng chọn ảnh định dạng PNG, JPEG hoặc WebP.");
      return;
    }
    if (file.size > MAX_IMAGE_BYTES) {
      setError("Dung lượng ảnh phải nhỏ hơn 8 MB.");
      return;
    }
    setError(null);
    setSourceFile(file);
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setPreviewUrl(URL.createObjectURL(file));
    setSourceMode("IMAGE");
  };

  // one input for every kind of description: without a photo the typed text (LaTeX included) is the description
  const removeImage = () => {
    setSourceFile(null);
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setPreviewUrl(null);
    setSourceMode("TEXT");
  };

  const onPaste = (event: ClipboardEvent) => {
    const file = Array.from(event.clipboardData?.files ?? []).find((item) =>
      IMAGE_MIME_TYPES.has(item.type),
    );
    if (file) {
      event.preventDefault();
      acceptImage(file);
    }
  };

  const onDrop = (event: DragEvent) => {
    const file = Array.from(event.dataTransfer?.files ?? []).find((item) =>
      IMAGE_MIME_TYPES.has(item.type),
    );
    if (file) {
      event.preventDefault();
      acceptImage(file);
    }
  };

  const reset = () => {
    if (busy || openingId) return;
    if (unsaved) dropDraft();
    letGo(held.current);
    setSaveOpen(false);
    setSavedMessage("");
    setCurrentSimulationId("");
    setRecognition(null);
    setCorrection("");
    setEditingRecognition(false);
    setIntent(null);
    setRevision("");
    setSimulation(null);
    setLiveTimeline(null);
    setPresentation(null);
    setValues({});
    setRunValues({});
    setValidation(null);
    setError(null);
    setBusy(false);
    setLocallyAdjusted(false); setRecomputing(false);
    setSourceFile(null);
    if (previewUrl) {
      URL.revokeObjectURL(previewUrl);
      setPreviewUrl(null);
    }
  };

  const createFolder = async (folderName: string) => {
    try {
      const folder = await createLibraryFolder(folderName);
      setFolders((current) => [...current, folder].sort((a, b) => a.name.localeCompare(b.name, "vi")));
      return true;
    } catch {
      return false;
    }
  };

  const openLibraryItem = async (item: LibraryItem) => {
    if (busy || openingId) return;
    setOpeningId(item.id);
    setBusy(true);
    setError(null);
    try {
      const result = await openGeneratedSimulation(item.simulationId);
      if (unsaved) dropDraft();
      letGo(held.current);
      restoreSaved(result, item.simulationId);
    } catch (cause) { setError(getError(cause)); }
    finally { setBusy(false); setOpeningId(null); }
  };

  /** Waits for the AI's work named `id` and puts its result on the page, unless the page was left meanwhile; whether it is there. */
  const settle = async <T,>(id: string, wait: (left: AbortSignal) => Promise<T>, show: (result: T) => void | Promise<void>) => {
    const left = leaving.current.signal;
    setBusy(true);
    setError("");
    let result: T | undefined;
    try {
      result = await wait(left);
      if (left.aborted) return false;
      await show(result);
      return true;
    } catch (cause) {
      if (left.aborted) return false;
      setError(getError(cause));
      // a result that could not be shown or stored is still the server's to give again after a reload
      if (result === undefined) letGo(id);
      return false;
    } finally {
      if (!left.aborted) { setBusy(false); setWorkingSince(undefined); }
    }
  };
  const work = <T,>(send: (job: JobHeaders) => Promise<AxiosResponse<T>>, show: (result: T) => void | Promise<void>, about: string, savedId?: string) => {
    letGo(held.current);
    const id = newJobId();
    held.current = id;
    rememberJob(userId, { id, text: about, savedId });
    setWorkingSince(Date.now());
    return settle(id, left => runJob(send, id, left), show);
  };

  /** The AI's reading of a photo, to be confirmed, or of a description. */
  const showReading = (result: RecognitionResult | IntentResult) => {
    if (result.stage === "RECOGNITION" || result.stage === "RECOGNITION_FAILED") {
      const read = result as RecognitionResult;
      setRecognition(read);
      setCorrection(read.recognizedText || "");
      setEditingRecognition(false);
    } else {
      setRecognition(null);
      setIntent(result as IntentResult);
      setRevision("");
    }
  };

  const showRevision = (result: IntentResult) => {
    setIntent(result);
    setSimulation(null);
    setLiveTimeline(null);
    setPresentation(null);
    setRunValues({});
    setValues({});
    setLocallyAdjusted(false);
    setRecomputing(false);
    setRenderError("");
    setSaveOpen(false);
    setSavedMessage("");
    setCurrentSimulationId("");
    setValidation(result.validation ?? null);
    setRevision("");
  };

  /** `redrawn`: only the drawing is new, the simulation on screen keeps its slider values; `savedId`: it is in the library. */
  const showSimulation = async (result: GeneratedSimulationResult, redrawn: boolean, savedId?: string) => {
    if (!result.presentation) throw new Error("Máy chủ chưa trả hợp đồng trình bày cho luồng tạo mô phỏng.");
    const parameters = result.parameters ?? [];
    if (new Set(parameters.map((item) => item.name)).size !== parameters.length)
      throw new Error("Mô phỏng được tạo có tên tham số bị trùng.");
    const paramValues = result.presentation.parameters;
    if (
      Object.values(paramValues).some(
        (value) => !Number.isFinite(value),
      )
    )
      throw new Error("Mô phỏng được tạo có tham số vượt quá giới hạn chạy trên thiết bị.");
    if (!result.simulationSpec.solverTimeline?.frames?.length)
      throw new Error("Mô phỏng được tạo thiếu dữ liệu diễn tiến từ máy chủ.");
    if (redrawn && savedId) {
      try {
        await updateSavedSimulationVisual(savedId, result);
      } catch (cause) {
        throw new Error(`Chưa lưu được thiết kế mới; bài đã lưu vẫn giữ cảnh trước đó. ${getError(cause)}`);
      }
      letGo(held.current);
      setSavedMessage("Đã cập nhật hình ảnh trong thư viện. Nếu đang chia sẻ, bài sẽ chờ duyệt lại.");
    }
    setValues(previous => redrawn ? previous : paramValues);
    setRunValues(previous => redrawn ? previous : paramValues);
    setValidation(previous => redrawn ? previous : result.validation);
    setSimulation(result);
    setRenderError("");
    setLiveTimeline(previous => redrawn ? previous : result.simulationSpec.solverTimeline!);
    setPresentation(previous => redrawn ? previous : result.presentation!);
    setLocallyAdjusted(redrawn);
    setRecomputing(redrawn);
    setSandboxKey((key) => key + 1);
  };

  const normalize = async (event: FormEvent) => {
    event.preventDefault();
    if (busy) return;
    if (sourceMode === "IMAGE" && sourceFile) await work(recognizeSimulationImage(sourceFile, text || undefined), showReading, text);
    else await work(understandSimulationText(text), showReading, text);
  };

  const handleRecognition = async (acceptCurrent: boolean) => {
    if (!recognition || busy) return;
    await work(confirmSimulationInput(recognition.sessionId, recognition.recognizedText, acceptCurrent ? undefined : correction),
      showReading, acceptCurrent ? recognition.recognizedText : correction);
  };

  const handleRevision = async (event: FormEvent) => {
    event.preventDefault();
    if (!intent || !revision.trim() || busy) return;
    await work(reviseSimulationIntent(intent, revision), showRevision, intent.description ?? text);
  };

  const generate = async (renderDiagnostics?: { code: string; message: string }) => {
    if (intent?.stage !== "EXPLAIN" || busy) return false;
    const savedId = renderDiagnostics && currentSimulationId ? currentSimulationId : undefined;
    if (!renderDiagnostics) {
      setSaveOpen(false);
      setSavedMessage("");
      setCurrentSimulationId("");
    }
    return work(confirmSimulationExplanation(intent, renderDiagnostics), result => showSimulation(result, Boolean(renderDiagnostics), savedId),
      intent.description ?? text, savedId);
  };

  /** Takes up work found running, or finished, at the server: the page shows the step it belongs to and waits for it. */
  const takeUp = (job: JobState, savedId?: string) => {
    const wait = <T,>(show: (result: T) => void | Promise<void>, about: string) => {
      held.current = job.id;
      rememberJob(userId, { id: job.id, text: about, savedId });
      setWorkingSince(Math.min(Date.now(), Date.parse(job.startedAt)));
      void settle(job.id, left => waitForJob<T>(job.id, left), show);
    };
    if (job.kind === "SIMULATION_REVISE") {
      const asked = job.asked as { intent: IntentResult; text: string };
      setIntent(asked.intent); setText(asked.intent.description ?? ""); setRevision(asked.text);
      wait(showRevision, asked.intent.description ?? "");
    } else if (job.kind === "SIMULATION_GENERATE") {
      const { renderDiagnostics, ...plan } = job.asked as IntentResult & { renderDiagnostics?: unknown };
      setIntent(plan); setText(plan.description ?? "");
      // a new drawing for a simulation this browser does not have is simply that simulation
      wait<GeneratedSimulationResult>(result => showSimulation(result, Boolean(renderDiagnostics && simulation), savedId), plan.description ?? "");
    } else {
      const asked = job.asked as { description?: string | null; recognizedText?: string | null; correctedText?: string | null };
      const about = asked.description || asked.correctedText || asked.recognizedText || "";
      setText(about);
      wait(showReading, about);
    }
  };
  useEffect(() => { resume.current = takeUp; });

  /* A new drawing that fails when it runs goes back to its author with the error, twice at most for one plan; the
     physics is untouched, and after that the error stays on screen with the manual redesign. One from the library
     has run before: opening it never calls the AI by itself. */
  const autoRepairs = useRef({ plan: "", count: 0 });
  const reportRenderError = (message: string) => {
    setRenderError(message);
    if (!simulation) return;
    void reportSimulationRenderFailure(simulation, message, runValues, liveTimeline ?? undefined).catch(cause => setError(getError(cause)));
    const plan = simulation.planSignature ?? "";
    if (autoRepairs.current.plan !== plan) autoRepairs.current = { plan, count: 0 };
    const code = visualSource(simulation);
    if (!message || !code || busy || currentSimulationId || autoRepairs.current.count >= 2) return;
    autoRepairs.current.count += 1;
    void generate({ code, message: "The program failed when the page ran it: " + message + ". Fix exactly this and return the whole corrected program." });
  };

  useEffect(() => {
    if (!simulation || !locallyAdjusted) return;
    const controller = new AbortController();
    const timeout = globalThis.setTimeout(() => {
      void recomputeSimulation(simulation, values, controller.signal).then(result => {
        if (controller.signal.aborted) return;
        if (!result.presentation) throw new Error("Máy chủ chưa trả hợp đồng trình bày cho luồng tạo mô phỏng.");
        setLiveTimeline(result.solverTimeline);
        setPresentation(result.presentation);
        setRunValues(result.presentation.parameters);
        setValidation(result.validation);
        setAdjustError("");
        // New parameters mean a new motion: the scene replays it from t = 0 in place (SvgPixiScene sends "replace").
        setRecomputing(false);
      }).catch((cause: unknown) => {
        if (controller.signal.aborted) return;
        setAdjustError(getError(cause));
        setRecomputing(false);
      });
    }, 100);
    return () => { globalThis.clearTimeout(timeout); controller.abort(); };
  }, [values, simulation, locallyAdjusted]);

  const updateParameter = (parameter: SimulationParameter, numeric: number) => {
    if (!Number.isFinite(numeric)) return;
    setValues((current) => ({
      ...current,
      [parameter.name]: numeric,
    }));
    setLocallyAdjusted(true);
    setRecomputing(true);
  };

  const resetParameters = () => {
    if (!simulation?.parameters) return;
    const initial = Object.fromEntries(
      simulation.parameters.map((p) => [p.name, p.value]),
    );
    setValues(initial);
    setLocallyAdjusted(true);
    setRecomputing(true);
  };

  const recognitionLowConfidence = recognition?.stage === "RECOGNITION_FAILED";


  const restartPreview = () => {
    setSandboxKey(key => key + 1);
  };
  const onFolder = (folder: LibraryFolder) => setFolders(current => [...current, folder]);
  const onSaved = (item: LibraryItem) => {
    dropDraft();
    setLibraryItems(current => [item, ...current.filter(value => value.id !== item.id)]);
    setFolders(current => current.map(folder => folder.id === item.folderId
      ? { ...folder, itemCount: folder.itemCount + 1 } : folder));
    setCurrentSimulationId(item.simulationId);
    setSavedMessage(`Đã lưu: ${item.title}`);
    setSaveOpen(false);
  };

  return {
    canManageLearningContent,
    /** A simulation on screen that only this browser keeps; leaving it for another one loses it. */
    unsavedSimulation: unsaved && Boolean(simulation),
    events: { onPaste, onDrop },
    library: {
      folders, items: libraryItems, loading: libraryLoading, error: libraryError, currentSimulationId, openingId,
      onRetry: retryLibrary, onCreateFolder: createFolder, onOpen: openLibraryItem, onNewSimulation: reset,
      // the Vietnamese name of a topic code, so panes that list saved simulations need no catalogue of their own
      topicName: libraryState.topicName,
    },
    input: {
      sourceMode, setSourceMode, text, setText, sourceFile, previewUrl, busy, error, acceptImage, removeImage,
      recognition, correction, setCorrection, editingRecognition, setEditingRecognition, recognitionLowConfidence,
      workingSince,
      intent, revision, setRevision, normalize, handleRecognition, handleRevision, generate, reset,
      /** A saved simulation being opened from the library or the address, before it can be shown. */
      opening: Boolean(openingId),
    },
    preview: { simulation, liveTimeline, presentation, runValues, sandboxKey, validation, renderError, setRenderError: reportRenderError, restartPreview, recomputing },
    experiment: { simulation, values, validation, adjustError: locallyAdjusted ? adjustError : "", updateParameter, resetParameters },
    explanation: { intent, revision, setRevision, handleRevision },
    save: {
      busy, saveOpen, savedMessage, dismissSaved, renderError, currentSimulationId, canManageLearningContent, folders,
      onBusyChange: setBusy, onFolder, onSaved, onClose: () => setSaveOpen(false),
      onOpen: () => { setSavedMessage(""); setSaveOpen(true); },
    },
  };
}

export type SimulationWorkspaceModel = ReturnType<typeof useSimulationWorkspace>;
