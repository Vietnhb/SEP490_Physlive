import { useCallback, useEffect, useMemo, useState } from "react";
import { dayText } from "../../../shared/lib/dateText";
import Icon from "../../../shared/ui/LearningIcon";
import { ChosenValues, FormulaReview, SimulationParameterControl } from "../components/SimulationReview";
import SimulationValidationPanel from "../components/SimulationValidationPanel";
import SvgPixiScene from "../components/SvgPixiScene";
import type { OfflineData } from "../model/offlineData";
import { offlineKey, offlineMove, unpackRun } from "../model/offlineRuns";
import type { BackendFieldMeta } from "../model/sceneModel";
import "../styles/learning.css";
import "../styles/simulation.css";
import "../styles/teacher-workspace.css";
import "../styles/offline.css";

const TABS = [["experiment", "Thử nghiệm"], ["understand", "Giải thích"], ["details", "Chi tiết"]] as const;

/** A page whose scene cannot be drawn is still worth printing. */
const NO_PICTURE_MS = 3000;

/** The teacher's workspace as one file: the same scene, sliders, tables and laws, with every run already solved. */
export default function OfflineSimulation({ data }: Readonly<{ data: OfflineData }>) {
  const { simulation, plan, runs, explanation, formulas } = data;
  const [values, setValues] = useState(plan.start);
  const [missing, setMissing] = useState("");
  const [tab, setTab] = useState<(typeof TABS)[number][0]>("experiment");
  const [panel, setPanel] = useState<"observe" | "inspect">("observe");
  const [readouts, setReadouts] = useState<HTMLDivElement | null>(null);
  const spec = simulation.simulationSpec;
  const first = useMemo(() => unpackRun(runs[offlineKey(plan.levels, plan.start)]), [runs, plan]);
  const key = offlineKey(plan.levels, values);
  const run = useMemo(() => key === offlineKey(plan.levels, plan.start) ? first : unpackRun(runs[key]), [key, runs, plan, first]);
  const move = (name: string, value: number) => {
    const next = offlineMove(plan, values, name, value);
    if (!runs[offlineKey(plan.levels, next)]) { setMissing("Không có kết quả tính cho giá trị này. Hãy thử giá trị khác."); return; }
    setMissing(""); setValues(next);
  };
  // what is printed is a picture of the scene: the live one is drawn for the screen's width and would come out squeezed
  const [asked, setAsked] = useState(0);
  const [picture, setPicture] = useState("");
  const [printing, setPrinting] = useState(false);
  const askPrint = useCallback(() => { setPrinting(true); setAsked(count => count + 1); }, []);
  useEffect(() => {
    const shortcut = (event: KeyboardEvent) => { if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "p") { event.preventDefault(); askPrint(); } };
    const finished = () => { setPrinting(false); setPicture(""); };
    addEventListener("keydown", shortcut); addEventListener("afterprint", finished);
    return () => { removeEventListener("keydown", shortcut); removeEventListener("afterprint", finished); };
  }, [askPrint]);
  useEffect(() => {
    if (!printing || picture) return;
    const timer = setTimeout(print, NO_PICTURE_MS);
    return () => clearTimeout(timer);
  }, [printing, picture]);
  useEffect(() => () => { if (picture) URL.revokeObjectURL(picture); }, [picture]);
  const changed = key !== offlineKey(plan.levels, plan.start);
  return <div className="learning-app simulation-workspace-app teacher-workspace-m3 offline-page">
    <header className="offline-head">
      <div><h1 title={simulation.description}>{simulation.description}</h1><p>PhysLive · {dayText(data.exportedAt)}</p></div>
      <button type="button" className="sim-action" disabled={printing} onClick={askPrint}>In / Lưu PDF</button>
    </header>
    <main className="learn-workspace">
      <nav className="learn-mobile-nav" aria-label="Chuyển vùng học tập">
        <button type="button" aria-pressed={panel === "observe"} onClick={() => setPanel("observe")}><Icon name="play" /> Quan sát</button>
        <button type="button" aria-pressed={panel === "inspect"} onClick={() => setPanel("inspect")}><Icon name="sliders" /> Thông số & Chi tiết</button>
      </nav>
      <div className="learn-layout" data-mobile-panel={panel} data-inspecting="true">
        <section className="learn-exploration" aria-label="Mô phỏng"><div className="learn-stage"><div className="simulation-stage-container">
          {picture && <img className="offline-picture" src={picture} alt="Hình mô phỏng" onLoad={() => requestAnimationFrame(() => print())} />}
          <SvgPixiScene program={spec.visualProgram ?? { code: "" }} timeline={run.solverTimeline} presentation={run.presentation}
            reference={changed ? first.solverTimeline : undefined} parameters={values} parameterInfo={simulation.parameters} models={spec.physicsModels}
            fieldMeta={spec.solverFieldMeta as BackendFieldMeta | undefined} observables={spec.observables}
            verificationStatus={run.validation.status} readoutsTarget={readouts}
            pictureAsked={asked} onStill={blob => setPicture(URL.createObjectURL(blob))} />
        </div></div></section>
        <aside className="learn-inspector" aria-label="Thông số và giải thích">
          <div className="learn-inspector-nav"><div className="learn-tabs" role="tablist">
            {TABS.map(([id, name]) => <button key={id} type="button" role="tab" aria-selected={tab === id} onClick={() => setTab(id)}>{name}</button>)}
          </div></div>
          <div className="learn-inspector-body">
            {/* the parts stay in the page, so a print has them too; the readings also need their place at all times */}
            <div hidden={tab !== "experiment"} className="offline-part">
              <div className="learn-section-title"><h3>Thông số mô phỏng</h3>
                {changed && <button type="button" className="simulation-reset" onClick={() => { setMissing(""); setValues(plan.start); }}><Icon name="reset" /> Về ban đầu</button>}</div>
              {simulation.parameters.length > 0 ? <div className="simulation-controls">{simulation.parameters.map(parameter =>
                <SimulationParameterControl key={parameter.name} parameter={parameter} stops={plan.levels[parameter.name]}
                  value={values[parameter.name] ?? parameter.value} onChange={value => move(parameter.name, value)} />)}</div>
                : <p className="simulation-muted">Mô phỏng này không có biến số điều chỉnh.</p>}
              {missing && <p className="simulation-error" role="alert">{missing}</p>}
              {simulation.parameters.length > 0 && <p className="simulation-muted offline-hint">Mỗi thanh trượt dừng ở các mức đã tính sẵn.
                {!plan.together && " Khi đổi một thông số, các thông số khác trở về giá trị ban đầu."}</p>}
              <div className="learn-readouts" ref={setReadouts} style={{ marginTop: 20 }} />
              <div style={{ marginTop: 20 }}><SimulationValidationPanel validation={run.validation} quantities={spec.model?.quantities} open={printing} /></div>
            </div>
            <div hidden={tab !== "understand"} className="offline-part">
              <h3>Giải thích hiện tượng vật lý</h3>
              {explanation && <p className="simulation-explanation">{explanation}</p>}
              {Boolean(formulas?.length) && <FormulaReview intent={{ formulas, simulationSpec: spec }} values={values} />}
              {!explanation && !formulas?.length && <p className="simulation-muted">Mô phỏng này được lưu không kèm lời giải thích và công thức.</p>}
              <ChosenValues values={data.defaults} />
            </div>
            <div hidden={tab !== "details"} className="offline-part offline-hint">
              <h3>Chi tiết mô hình</h3>
              <section className="simulation-facts"><h4>Đề bài</h4><p>{simulation.description}</p></section>
              {Boolean(spec.requiredObjects?.length) && <section className="simulation-facts"><h4>Thành phần trong hình</h4>
                <ul>{spec.requiredObjects!.map(object => <li key={object.label}>{object.label}{(object.count ?? 1) > 1 && <strong> × {object.count}</strong>}</li>)}</ul></section>}
            </div>
          </div>
        </aside>
      </div>
    </main>
  </div>;
}
