import { CURRICULUM_SOURCE, readVerification } from "../model/verification";
import { useState, type Ref } from "react";
import Icon from "../../../shared/ui/LearningIcon";
import { PhysicsGlyph, type GlyphKind } from "./PhysicsGlyph";
import LawCheckList from "./LawCheckList";
import SavedToast from "./SavedToast";
import { InspectorSkeleton } from "./BuildingProgress";
import SaveSimulationPanel from "../../library/components/SaveSimulationPanel";
import { FormulaReview, SimulationParameterControl } from "./SimulationReview";
import type { SimulationWorkspaceModel } from "../hooks/useSimulationWorkspace";
import type { SimulationParameter } from "../api/simulationUnderstandingApi";

const QUICK_DESCRIPTIONS = [
  { label: "Ba con lắc đơn", glyph: "pendulum", text: "3 con lắc đơn có chiều dài dây 1.5 m, vật nặng 0.5 kg được kéo lệch góc 30 độ so với phương thẳng đứng rồi thả nhẹ không vận tốc đầu." },
  { label: "Ô tô hãm phanh", glyph: "braking", text: "Một ô tô đang chạy với vận tốc 15 m/s thì hãm phanh chuyển động chậm dần đều với gia tốc 2 m/s². Hãy mô phỏng chuyển động của xe cho đến khi dừng lại." },
  { label: "Ném ngang", glyph: "projectile", text: "Ném một vật từ độ cao 20 m theo phương ngang với vận tốc đầu 15 m/s. Lấy gia tốc trọng trường g = 9.8 m/s², bỏ qua sức cản không khí." },
  { label: "Mạch điện nối tiếp và song song", glyph: "circuit", text: "Một nguồn điện có suất điện động 12 V và điện trở trong 1 Ω được nối với mạch ngoài gồm điện trở R1 = 4 Ω mắc nối tiếp với cụm hai điện trở R2 = 6 Ω và R3 = 3 Ω mắc song song với nhau. Hãy mô phỏng cường độ dòng điện trong mạch chính và dòng điện qua từng điện trở R2, R3." },
] satisfies { label: string; glyph: GlyphKind; text: string }[];

/** How a run was checked, in words; and a number too small to matter written as such, not as 4.44e-14. */
const METHODS: Record<string, string> = {
  CURRICULUM_LAWS: "Tính bằng phương pháp số (RK4), rồi đối chiếu từng thời điểm với định luật của chương trình",
  ANALYTICAL: "So sánh nghiệm số với công thức giải tích", NUMERICAL: "Tính lại với bước nhỏ hơn và so sánh",
};
const tiny = (value: number | string) => {
  const number = Number(value);
  if (!Number.isFinite(number)) return String(value);
  if (Math.abs(number) < 1e-9) return "≈ 0 (sai số làm tròn của máy tính)";
  return Math.abs(number) < 1e-3 ? number.toExponential(2).replace("e", " × 10^") : number.toLocaleString("vi-VN", { maximumSignificantDigits: 4 });
};

const savedAt = (iso: string) => new Date(iso).toLocaleString("vi-VN", { hour: "2-digit", minute: "2-digit", day: "2-digit", month: "2-digit", year: "numeric" });

export default function SimulationInspector({ experiment, explanation, save, library, onSelectExample, readoutsRef }: Readonly<Pick<SimulationWorkspaceModel, "experiment" | "explanation" | "save" | "library"> & { onSelectExample: (description: string) => void; readoutsRef?: Ref<HTMLDivElement> }>) {
  const { simulation, values, validation, updateParameter, resetParameters } = experiment;
  // A law the run could not bind (several quantities of the same kind) was never checked: it is neither passed nor
  // failed, so it stays out of the list and the count, and only the technical details mention it.
  const checks = validation?.lawChecks ?? [];
  const decidedChecks = checks.filter(check => check.status !== "AMBIGUOUS");
  const lawCount = (list: typeof checks) => new Set(list.map(check => check.title)).size;
  const checkedLaws = lawCount(decidedChecks);
  const failedLaws = lawCount(decidedChecks.filter(check => check.status === "FAILED"));
  const decidedTitles = new Set(decidedChecks.map(check => check.title));
  const unclearLaws = lawCount(checks.filter(check => check.status === "AMBIGUOUS" && !decidedTitles.has(check.title)));
  const lawSummary = failedLaws > 0
    ? `Đã đối chiếu ${checkedLaws} định luật — ${failedLaws} định luật không thoả`
    : `Đã đối chiếu ${checkedLaws} định luật — tất cả đều thoả`;
  const { intent, revision, setRevision, handleRevision } = explanation;
  const { busy, saveOpen, savedMessage, dismissSaved, renderError, currentSimulationId, canManageLearningContent,
    folders, onBusyChange, onFolder, onSaved, onClose, onOpen } = save;
  const [navigation, setNavigation] = useState({
    simulation,
    tab: "experiment" as "experiment" | "understand" | "details" | "readouts",
  });
  // while a new simulation is still being described there is nothing to switch between: no tabs, only the examples
  const hasTabs = Boolean(simulation || intent);
  // a newly opened simulation starts on the experiment tab instead of keeping the previous one's tab
  const newSimulation = navigation.simulation !== simulation && Boolean(simulation);
  const inspectorTab = hasTabs && !newSimulation ? navigation.tab : "experiment";
  if (navigation.simulation !== simulation) setNavigation({ simulation, tab: inspectorTab });
  const setInspectorTab = (tab: typeof navigation.tab) => setNavigation({ simulation, tab });
  const recentItems = [...library.items].sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .filter((item, index, items) => items.findIndex(value => value.simulationId === item.simulationId) === index).slice(0, 5);
  const renderLoading = () => {
    if (library.loading) return <p aria-live="polite" aria-atomic="true" className="simulation-muted">Đang tải mô phỏng…</p>;
    if (library.error) return <div><p role="alert" className="simulation-muted">{library.error}</p>
                  <button type="button" className="simulation-reset" onClick={library.onRetry}>Thử lại</button></div>;
    if (recentItems.length) return <div className="simulation-shortcut-list">
                  {recentItems.map(item => <button key={item.id} type="button" className="simulation-shortcut"
                    disabled={busy || Boolean(library.openingId)} aria-current={currentSimulationId === item.simulationId ? "true" : undefined}
                    onClick={() => void library.onOpen(item)}>
                    <Icon name="play" /><span><strong>{item.title}</strong>
                      <small>{library.openingId === item.id ? "Đang mở…" : <>{library.topicName?.(item.topic) || "Mở mô phỏng đã lưu"} · <time dateTime={item.createdAt}>{savedAt(item.createdAt)}</time></>}</small></span>
                  </button>)}
                </div>;
    return <p className="simulation-muted">Chưa có mô phỏng đã lưu. Các bài mới sẽ xuất hiện ở đây sau khi lưu.</p>;
  };
  const renderSimulation = () => {
    if (simulation) return "Mô phỏng này không có biến số điều chỉnh.";
    if (busy || library.openingId) return <InspectorSkeleton />;
    return <div>
                      <p>Mô tả một tình huống để xem và điều chỉnh các thông số mô phỏng tại đây.</p>
                    </div>;
  };
  return (
    <aside className="learn-inspector" aria-label="Thông số và giải thích">
      {hasTabs && <div className="learn-inspector-nav">
        <div className="learn-tabs" role="tablist">
          <button
            role="tab"
            type="button"
            aria-selected={!saveOpen && inspectorTab === "experiment"}
            disabled={saveOpen && busy}
            onClick={() => { onClose(); setInspectorTab("experiment"); }}
          >
            Thử nghiệm
          </button>
          {simulation && <button role="tab" type="button" id="simulation-readouts-tab"
            aria-controls="simulation-readouts-panel"
            aria-selected={!saveOpen && inspectorTab === "readouts"}
            disabled={saveOpen && busy}
            onClick={() => { onClose(); setInspectorTab("readouts"); }}>
            Số liệu
          </button>}
          <button
            role="tab"
            type="button"
            aria-selected={!saveOpen && inspectorTab === "understand"}
            disabled={saveOpen && busy}
            onClick={() => { onClose(); setInspectorTab("understand"); }}
          >
            Giải thích
          </button>
          <button
            role="tab"
            type="button"
            aria-selected={!saveOpen && inspectorTab === "details"}
            disabled={saveOpen && busy}
            onClick={() => { onClose(); setInspectorTab("details"); }}
          >
            Chi tiết
          </button>
        </div>
        {simulation && canManageLearningContent && !currentSimulationId && (
          <button type="button" className="learn-save-button"
            disabled={busy || Boolean(renderError) || saveOpen}
            onClick={onOpen}>
            Lưu mô phỏng
          </button>
        )}
      </div>}

      <div className="learn-inspector-body">
        <div id="simulation-readouts-panel" role="tabpanel" aria-labelledby="simulation-readouts-tab"
          hidden={!simulation || saveOpen || inspectorTab !== "readouts"}>
          <div ref={readoutsRef} />
        </div>
        {canManageLearningContent && <SavedToast message={savedMessage} onClose={dismissSaved} />}
        {simulation && saveOpen && <SaveSimulationPanel simulation={{ ...simulation, formulas: intent?.formulas, explanation: intent?.explanation }} parameters={{ ...values }} folders={folders}
          onBusyChange={onBusyChange}
          onFolder={onFolder}
          onClose={onClose}
          onSaved={onSaved} />}
        {/* Tab 1: Parameters / Controls */}
        {!saveOpen && inspectorTab === "experiment" && (
          <div>
            {simulation && <>
            <div className="learn-section-title">
              <h3>Thông số mô phỏng</h3>
              {simulation?.parameters?.length ? (
                <button
                  type="button"
                  className="simulation-reset"
                  onClick={resetParameters}
                  title="Khôi phục thông số mặc định"
                >
                  <Icon name="reset" /> Mặc định
                </button>
              ) : null}
            </div>

            {simulation?.parameters?.length ? (
              <ParameterControls
                key={simulation.planSignature ?? simulation.sessionId}
                parameters={simulation.parameters}
                values={values}
                onChange={updateParameter}
              />
            ) : (
              <div className="simulation-empty">
                {renderSimulation()}
              </div>
            )}

            {/* Trạng thái kiểm chứng */}
            <div className={`simulation-validation is-${readVerification(validation?.status).tone}`} aria-atomic="true" aria-live="polite" style={{ marginTop: 20 }}>
              <span className="simulation-validation__badge">{readVerification(validation?.status).badge}</span>
              <strong>{readVerification(validation?.status).sentence}</strong>
              {decidedChecks.length > 0 && (
                <details>
                  <summary>{lawSummary}</summary>
                  <LawCheckList checks={decidedChecks} labelOf={id => simulation?.simulationSpec?.model?.quantities.find(quantity => quantity.id === id)?.label} />
                  <p className="simulation-validation__source">Nguồn: <a href={CURRICULUM_SOURCE.url} target="_blank" rel="noopener noreferrer">{CURRICULUM_SOURCE.label}</a></p>
                </details>
              )}
              {!!validation?.derivedQuantities?.length && (
                <p>Đối chiếu với kết quả mô phỏng: {validation.derivedQuantities.map(item =>
                  `${simulation?.simulationSpec?.model?.quantities.find(quantity => quantity.id === item.id)?.label || item.id} ${item.how}`).join("; ")}</p>
              )}
              {!!validation?.uncheckedQuantities?.length && (
                <p>Chưa có định luật để đối chiếu: {validation.uncheckedQuantities.map(id =>
                  simulation?.simulationSpec?.model?.quantities.find(quantity => quantity.id === id)?.label || id).join("; ")}</p>
              )}
              {!!validation?.assumptions?.length && (
                <p>Giả định: {validation.assumptions.join("; ")}</p>
              )}
              {(validation?.verificationScope || validation?.verificationMethod || validation?.absoluteError != null || !!validation?.flags?.length || unclearLaws > 0) && (
                <details className="simulation-validation__technical">
                  <summary>Chi tiết kiểm tra</summary>
                  {validation?.verificationScope && <p>Phạm vi: {validation.verificationScope}</p>}
                  {unclearLaws > 0 && <p>Không áp dụng: {unclearLaws} định luật khác vì tình huống có nhiều đại lượng cùng loại, chưa chọn được đại lượng ứng với định luật.</p>}
                  {validation?.verificationMethod && <p>Phương pháp: {METHODS[validation.verificationMethod] ?? validation.verificationMethod}</p>}
                  {validation?.absoluteError != null && <p>Sai số số học lớn nhất: {tiny(validation.absoluteError)}{validation.relativeError != null && Math.abs(Number(validation.absoluteError)) >= 1e-9 && <> (tương đối {tiny(validation.relativeError)})</>}</p>}
                  {validation?.flags?.map((flag, index) => <p key={index} /* NOSONAR: read-only list rebuilt from the same data on every render and never reordered; its position is its identity */>{flag}</p>)}
                </details>
              )}
            </div>
            </>}
            {!hasTabs && (busy || library.openingId) && <InspectorSkeleton />}
            {!hasTabs && !busy && !library.openingId && <section className="simulation-shortcuts" aria-labelledby="simulation-examples-heading">
              <h3 id="simulation-examples-heading">Ví dụ mô tả nhanh</h3>
              <p className="simulation-muted">Chọn một ví dụ để điền sẵn mô tả, rồi chỉnh sửa theo ý bạn.</p>
              <div className="simulation-shortcut-list">
                {QUICK_DESCRIPTIONS.map(example => <button key={example.label} type="button"
                  className="simulation-shortcut" disabled={busy || Boolean(library.openingId)}
                  onClick={() => onSelectExample(example.text)}>
                  <span className="simulation-shortcut-glyph"><PhysicsGlyph kind={example.glyph} /></span><span><strong>{example.label}</strong><small>{example.text}</small></span>
                </button>)}
              </div>
            </section>}
            {!hasTabs && !busy && !library.openingId && canManageLearningContent && <section className="simulation-shortcuts" aria-labelledby="simulation-recent-heading">
              <h3 id="simulation-recent-heading">Mô phỏng gần đây</h3>
              <p className="simulation-muted">Các mô phỏng bạn đã tạo và lưu gần nhất.</p>
              {renderLoading()}
            </section>}
          </div>
        )}

        {/* Tab 2: Physics Explanation */}
        {!saveOpen && inspectorTab === "understand" && (
          <div>
            <h3>Giải thích hiện tượng vật lý</h3>
            {intent?.explanation ? (
              <div style={{ marginTop: 10 }}>
                <p className="simulation-explanation">{intent.explanation}</p>
                <FormulaReview intent={intent} />
              </div>
            ) : (
              <p className="simulation-muted" style={{ padding: "12px 0" }}>
                Phần giải thích hiện tượng và lý thuyết vật lý sẽ xuất hiện ở đây sau khi hệ thống hiểu tình huống bạn mô tả.
              </p>
            )}

            {!!intent?.defaults?.length && (
              <div className="simulation-defaults" style={{ marginTop: 14 }}>
                <strong>Giả định mặc định</strong>
                <ul>
                  {intent.defaults.map((item, index) => (
                    <li key={index} /* NOSONAR: read-only list rebuilt from the same data on every render and never reordered; its position is its identity */>{item}</li>
                  ))}
                </ul>
              </div>
            )}

            {intent && (
              <form className="simulation-revision-form" onSubmit={handleRevision}>
                <label htmlFor="inspector-simulation-change">Cần điều chỉnh gì?</label>
                <textarea
                  id="inspector-simulation-change"
                  rows={2}
                  value={revision}
                  onChange={(event) => setRevision(event.target.value)}
                  placeholder="Ví dụ: Thay đổi vận tốc hoặc góc ném..."
                />
                <button type="submit" disabled={busy || !revision.trim()}>Cập nhật giải thích</button>
              </form>
            )}
          </div>
        )}

        {/* Tab 3: Details & Scene Inventory */}
        {!saveOpen && inspectorTab === "details" && (
          <div>
            <h3>Chi tiết mô hình</h3>

            {intent?.simulationSpec?.requiredObjects?.length ? (
              <div className="simulation-requirement-review" style={{ marginTop: 12 }}>
                <h4>Thành phần AI nhận diện ({intent.simulationSpec.requiredObjects.length})</h4>
                <ul>
                  {intent.simulationSpec.requiredObjects.map((object, index) => (
                    <li key={index} /* NOSONAR: read-only list rebuilt from the same data on every render and never reordered; its position is its identity */>
                      <strong>
                        {object.count} × {object.label}
                      </strong>
                      {object.shape && object.shape !== "unspecified" && <span> ({object.shape})</span>}
                    </li>
                  ))}
                </ul>
              </div>
            ) : (
              !simulation && (
                <p className="simulation-muted" style={{ padding: "12px 0" }}>
                  AI sẽ chọn các thành phần trực quan theo ngữ cảnh mô tả.
                </p>
              )
            )}
          </div>
        )}
      </div>

      <footer className="learn-inspector-footer">
        <Icon name="atom" />
        <span>PhysLive · Kết quả được kiểm tra bằng hai phương pháp</span>
      </footer>
    </aside>
  );
}

/** Each declared parameter is edited independently; relationships belong to the backend plan. */
function ParameterControls({ parameters, values, onChange }: Readonly<{
  parameters: SimulationParameter[];
  values: Record<string, number>;
  onChange: (parameter: SimulationParameter, value: number) => void;
}>) {
  return <div className="simulation-controls">{parameters.map(parameter =>
    <SimulationParameterControl key={parameter.name} parameter={parameter}
      value={values[parameter.name] ?? parameter.value}
      onChange={value => onChange(parameter, value)} />
  )}</div>;
}
