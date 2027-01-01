import FallbackHeading from "../../../shared/layout/FallbackHeading";
import { useEffect, useEffectEvent, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import LearningHeader from "../../../shared/layout/LearningHeader";
import PageActions from "../../../shared/layout/PageActions";
import { Theme } from "@radix-ui/themes";
import { useEffectiveTheme } from "../../../shared/theme/themeStore";
import { useConfirm } from "../../../shared/ui/useConfirm";
import Icon from "../../../shared/ui/LearningIcon";
import TeacherLibraryPane from "../../library/components/TeacherLibraryPane";
import { useTeacherLibrary } from "../../library/hooks/useTeacherLibrary";
import SimulationEntry from "../components/SimulationEntry";
import SimulationStage from "../components/SimulationStage";
import SimulationInspector from "../components/SimulationInspector";
import { useSimulationWorkspace } from "../hooks/useSimulationWorkspace";
import type { LibraryItem } from "../../../shared/types/physlive";
import "../styles/learning.css";
import "../styles/simulation.css";
import "../styles/teacher-workspace.css";

/** The width under which the library, the stage and the details share one column (the same as in learning.css). */
const oneColumn = () => globalThis.matchMedia?.("(max-width: 850px)").matches ?? false;

export default function SimulationWorkspace({ embedded = false }: Readonly<{ embedded?: boolean }>) {
  const { state, search, pathname } = useLocation();
  const navigate = useNavigate();
  const [confirm, dialog] = useConfirm();
  const appearance = useEffectiveTheme();
  // in one column the open library has the screen to itself and hides the box to describe a problem in, so it starts folded
  const [libraryCollapsed, setLibraryCollapsed] = useState(() => embedded && oneColumn());
  const showStage = () => { if (oneColumn()) { setLibraryCollapsed(true); setMobilePanel("observe"); } };
  const [mobilePanel, setMobilePanel] = useState<"observe" | "inspect">("observe");
  const [readoutsTarget, setReadoutsTarget] = useState<HTMLDivElement | null>(null);
  const libraryState = useTeacherLibrary();
  const { canManageLearningContent, unsavedSimulation, events, library, input, preview, experiment, explanation, save } = useSimulationWorkspace(libraryState);
  /** An unsaved simulation is given up only when the teacher says so. */
  const mayLeave = async () => !unsavedSimulation || await confirm({
    title: "Hủy mô phỏng chưa lưu?", message: "Mô phỏng này chưa có trong thư viện. Nếu hủy, bạn phải dựng lại từ đầu.",
    confirmLabel: "Hủy mô phỏng", cancelLabel: "Giữ lại", danger: true });
  /** "Mô phỏng mới", wherever it is pressed: an empty page, not the last description waiting to be typed after. */
  const startNew = async () => {
    // a description is still being turned into a simulation: leave it alone rather than wipe what the teacher typed
    if (input.busy || !await mayLeave()) return;
    input.reset();
    input.setText("");
    requestAnimationFrame(() => document.getElementById("simulation-input")?.focus());
  };
  // "Mô phỏng mới" in the teacher side bar arrives with a fresh state: start over even when the workspace is already open
  const fresh = (state as { fresh?: number } | null)?.fresh;
  const startFresh = useEffectEvent(() => {
    // answered once: a reload must not start over again
    void navigate(pathname + search, { replace: true, state: null });
    if (input.busy) return;
    void startNew();
    setMobilePanel("observe");
    showStage();
  });
  // an unsaved simulation still being brought back is asked about once it is on screen
  useEffect(() => { if (fresh && !input.opening) startFresh(); }, [fresh, input.opening]);
  const openItem = async (item: LibraryItem) => {
    if (input.busy || !await mayLeave()) return;
    if (embedded) showStage();
    await library.onOpen(item);
  };
  const fillExample = (description: string) => {
    input.reset(); input.setSourceMode("TEXT"); input.setText(description);
    requestAnimationFrame(() => document.getElementById("simulation-input")?.focus());
  };
  // sliders, explanation and details: nothing to put in them before a description is understood
  const inspecting = Boolean(experiment.simulation || explanation.intent || input.opening);
  return (
    <div className="learning-app simulation-workspace-app teacher-workspace-m3" onPaste={events.onPaste} /* NOSONAR: paste and drop target for images; the upload button is the keyboard way */ onDrop={events.onDrop}
      onDragOver={event => { if (event.dataTransfer.types.includes("Files")) event.preventDefault(); }}>
      {/* "Mô phỏng mới" lives in the library pane; the header offers it only when that pane is not on screen */}
      {/* in the teacher shell the library pane folds itself (its own buttons); the top bar keeps only "Mô phỏng mới" for readers without a library */}
      {embedded ? !canManageLearningContent && <PageActions><button type="button" className="btn btn-sm" onClick={() => void startNew()}><svg className="icon" aria-hidden="true"><use href="#i-plus" /></svg>Mô phỏng mới</button></PageActions> : <LearningHeader onNewSimulation={!canManageLearningContent || libraryCollapsed ? () => void startNew() : undefined} libraryCollapsed={libraryCollapsed}
        onToggleLibrary={canManageLearningContent ? () => setLibraryCollapsed(value => !value) : undefined} />}
      {/* this page has no Radix theme around it, and a dialog without one lays itself out as a page */}
      <Theme appearance={appearance} accentColor="indigo" grayColor="slate" radius="large" hasBackground={false} style={{ display: "contents" }}>{dialog}</Theme>
      <main className="learn-workspace" id="learning-workspace">
        <FallbackHeading title="Mô phỏng" />
        <div className="learn-top-area" aria-hidden="true" />
        {inspecting && <nav className="learn-mobile-nav" aria-label="Chuyển vùng học tập">
          <button type="button" aria-pressed={mobilePanel === "observe"} onClick={() => setMobilePanel("observe")}>
            <Icon name="play" /> Quan sát
          </button>
          <button type="button" aria-pressed={mobilePanel === "inspect"} onClick={() => setMobilePanel("inspect")}>
            <Icon name="sliders" /> Thông số & Chi tiết
          </button>
        </nav>}
        <div className="learn-layout" data-mobile-panel={inspecting ? mobilePanel : "observe"} data-inspecting={inspecting} data-library-pane={canManageLearningContent}
          data-library-collapsed={libraryCollapsed}>
          {canManageLearningContent && <TeacherLibraryPane {...library} {...(embedded ? { collapsed: libraryCollapsed, onToggleCollapsed: () => setLibraryCollapsed(value => !value),
          } : {})} onOpen={openItem} onNewSimulation={() => { void startNew(); if (embedded) showStage(); }} />}
          <SimulationStage input={input} preview={preview} readoutsTarget={readoutsTarget}
            entry={<SimulationEntry input={input} library={canManageLearningContent ? library : undefined} onOpen={openItem} onSelectExample={fillExample} />}
            complaint={canManageLearningContent ? { simulationId: save.currentSimulationId || undefined, description: experiment.simulation?.description, parameters: experiment.values } : undefined} />
          {inspecting && <SimulationInspector experiment={experiment} explanation={explanation} save={{ ...save, onDiscard: () => void startNew() }} library={library}
            readoutsRef={setReadoutsTarget} />}
        </div>
      </main>
    </div>
  );
}
