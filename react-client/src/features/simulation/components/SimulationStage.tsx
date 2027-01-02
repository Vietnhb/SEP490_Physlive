import { usePlanEnded } from "../../../shared/hooks/useSchoolPlan";
import BuildingProgress, { RedrawNote, type BuildPhase } from "./BuildingProgress";
import { useState, type ReactNode } from "react";
import Icon from "../../../shared/ui/LearningIcon";
import SimulationComplaintDialog from "../../support/components/SimulationComplaintDialog";
import SvgPixiScene from "./SvgPixiScene";
import SimulationExport from "./SimulationExport";
import ClarifyQuestion from "./ClarifyQuestion";
import { ChosenValues, RecognitionDisplay, FormulaReview } from "./SimulationReview";
import { visualSource, type SimulationWorkspaceModel } from "../hooks/useSimulationWorkspace";

/** What a complaint about the simulation on screen should carry; absent for accounts that cannot file one. */
type ComplaintContext = { simulationId?: string; description?: string; parameters?: Record<string, number> };

function stepClass(step: number, currentStep: number) {
  if (currentStep === step) return "active";
  return currentStep > step ? "done" : "";
}

export default function SimulationStage({ input, preview, complaint, readoutsTarget, entry }: Readonly<Pick<SimulationWorkspaceModel, "input" | "preview"> & { /** Shown until a description has been read. */ entry: ReactNode; complaint?: ComplaintContext; readoutsTarget?: HTMLElement | null }>) {
  const [complaintOpen, setComplaintOpen] = useState(false);
  const [visualFeedback, setVisualFeedback] = useState("");
  /** The words sent with the redraw now running; they come back to the box only if it fails. */
  const [askedFor, setAskedFor] = useState("");
  const {
    busy, error, workingSince,
    recognition, correction, setCorrection, editingRecognition, setEditingRecognition, recognitionLowConfidence,
    intent, revision, setRevision, handleRecognition, handleRevision, generate, reset,
  } = input;
  const planEnded = usePlanEnded();
  const { simulation, liveTimeline, presentation, runValues, sandboxKey, validation, renderError, setRenderError, restartPreview, recomputing } = preview;
  let currentStep: 1 | 2 | 3;
  if (intent?.stage === "EXPLAIN") currentStep = 3;
  else if (recognition || intent?.stage === "CLARIFY") currentStep = 2;
  else currentStep = 1;
  // the step the server is working on while busy; reading the description is shown by the entry itself
  const phase: BuildPhase = intent?.stage === "EXPLAIN" ? "build" : "analyse";
  // "Báo lỗi" and "Dựng lại" live in the authored player's toolbar.
  const stageActions = <>
    <SimulationExport preview={preview} intent={intent} />
    {complaint && <button type="button" className="sim-action" title="Báo lỗi khi mô phỏng sai" onClick={() => setComplaintOpen(true)}><Icon name="message" />Báo lỗi</button>}
    <button type="button" className="sim-action" title="Dựng lại cảnh và phát từ đầu" onClick={restartPreview}><Icon name="reset" />Dựng lại</button>
    <button type="button" className="sim-action" title="Phóng to mô phỏng (Esc để thoát)" aria-label="Phóng to mô phỏng toàn màn hình"
      onClick={event => {
        // full screen is for this player only, never the whole page
        if (document.fullscreenElement) void document.exitFullscreen();
        else void event.currentTarget.closest<HTMLElement>(".sim-player")?.requestFullscreen();
      }}><Icon name="fullscreen" /></button>
  </>;
  const redrawingSince = busy ? workingSince : undefined;
  const redraw = async (shown: NonNullable<typeof simulation>, problem?: string) => {
    const wish = visualFeedback.trim();
    setAskedFor(wish);
    setVisualFeedback("");
    const drawn = await generate({ code: visualSource(shown), message: [problem, wish].filter(Boolean).join("\n") });
    if (!drawn) setVisualFeedback(current => current || wish);
    setAskedFor("");
  };
  // Each step and each simulation is an element of its own (key): reused, it would keep how far the last one was scrolled.
  const renderPlayer = (shown: NonNullable<typeof simulation>) => (
    <div key={shown.planSignature} className="simulation-stage-container">
      {complaintOpen && complaint && <SimulationComplaintDialog {...complaint} simulationSnapshot={complaint.simulationId ? undefined : shown} onClose={() => setComplaintOpen(false)} />}
      {liveTimeline && presentation ? (
        <div className="simulation-scene-frame" aria-busy={recomputing}>
        <SvgPixiScene
          key={sandboxKey}
          program={shown.simulationSpec.visualProgram ?? { code: "" }}
          timeline={liveTimeline}
          presentation={presentation}
          reference={shown.parameters.some(item => runValues[item.name] !== (shown.savedParameters?.[item.name] ?? item.value)) ? shown.simulationSpec.solverTimeline : undefined}
          parameters={runValues}
          parameterInfo={shown.parameters}
          models={shown.simulationSpec.physicsModels}
          fieldMeta={shown.simulationSpec.solverFieldMeta as Record<string, { unit?: string; label?: string }> | undefined}
          observables={shown.simulationSpec.observables}
          verificationStatus={validation?.status ?? "UNKNOWN"}
          onRenderError={setRenderError}
          toolbarActions={stageActions}
          readoutsTarget={readoutsTarget}
        />
        {recomputing && <div className="simulation-recomputing" aria-live="polite" aria-atomic="true"><span className="simulation-recomputing__spinner" aria-hidden="true" />Đang tính lại với thông số mới…</div>}
        {redrawingSince !== undefined && !recomputing && <div className="simulation-recomputing" role="status"><RedrawNote since={redrawingSince}>AI đang vẽ lại hình</RedrawNote></div>}
        </div>
      ) : (
        <><div className="sim-player__actions">{stageActions}</div><p className="simulation-muted">Chưa có dữ liệu chuyển động để hiển thị. Hãy thử dựng lại mô phỏng.</p></>
      )}
      {renderError && <div className="simulation-warning" role="alert">
        <p>{busy ? "AI đang tự vẽ lại hình minh họa. Bạn vẫn xem được số liệu và đồ thị bên dưới."
          : "Hình minh họa chưa hiển thị được. Số liệu vật lý vẫn đúng; bạn có thể nhờ AI vẽ lại hình."}</p>
        <button type="button" className="simulation-restart-button" disabled={busy}
          onClick={() => void redraw(shown, renderError)}>
          {busy ? "AI đang vẽ lại…" : "Vẽ lại hình minh họa"}
        </button>
      </div>}
      <p className="simulation-muted">
        Kéo thanh trượt để đổi thông số. Chuyển động, số liệu và đồ thị được tính từ mô hình vật lý; hình vẽ chỉ để minh họa.
      </p>
      {!renderError && <details className="simulation-visual-edit">
        <summary>Chưa ưng hình minh họa? Nhờ AI vẽ lại</summary>
        {redrawingSince === undefined ? <form className="simulation-visual-edit__form" onSubmit={event => { event.preventDefault(); void redraw(shown); }}>
          <label htmlFor="simulation-visual-feedback">Bạn muốn hình thay đổi thế nào?</label>
          <textarea id="simulation-visual-feedback" value={visualFeedback} disabled={busy} rows={3} maxLength={3000}
            placeholder="Ví dụ: vẽ rõ ròng rọc hơn, nhãn đang che vật, đổi sang bối cảnh phòng thí nghiệm…"
            onChange={event => setVisualFeedback(event.target.value)} />
          <div className="simulation-visual-edit__send">
            <button type="submit" className="simulation-restart-button" disabled={busy || planEnded || !visualFeedback.trim()}>Vẽ lại hình minh họa</button>
            <small className="simulation-muted">Chỉ hình vẽ thay đổi; số liệu vật lý giữ nguyên.</small>
          </div>
        </form> : <div className="simulation-visual-edit__form">
          <p className="simulation-visual-edit__running"><RedrawNote since={redrawingSince}>AI đang vẽ lại, thường mất khoảng 1 phút</RedrawNote></p>
          {askedFor && <p className="simulation-visual-edit__asked">Yêu cầu: “{askedFor}”</p>}
          <small className="simulation-muted">Mô phỏng hiện tại vẫn dùng được; hình mới sẽ tự thay vào.</small>
        </div>}
      </details>}
      {error && <p className="simulation-error" role="alert">{error}</p>}
    </div>
  );

  const renderReview = () => (
    <div key={intent?.stage ?? "recognition"} className="simulation-stage-input-container">
      <ol className="simulation-steps" aria-label="Tiến trình dựng mô phỏng">
        {[
          { title: "Mô tả tình huống", detail: "Văn bản hoặc ảnh đề bài" },
          { title: "Xác nhận", detail: "Kiểm tra nội dung đã hiểu" },
          { title: "Dựng mô phỏng", detail: "Khám phá và điều chỉnh" },
        ].map((step, index) => <li key={step.title} className={stepClass(index + 1, currentStep)} aria-current={currentStep === index + 1 ? "step" : undefined}>
          <span className="simulation-step-number" aria-hidden="true">{currentStep > index + 1 ? <Icon name="check" /> : index + 1}</span><span className="simulation-step-label"><strong>{step.title}</strong><small>{step.detail}</small></span>
        </li>)}
      </ol>

      {error && (
        <div className="simulation-error" role="alert">
          {error}
        </div>
      )}

      {recognition && (
        <section className="simulation-card">
          <span className="simulation-eyebrow">Xác nhận</span>
          <h2>Hệ thống hiểu mô tả của bạn như sau, đúng chưa?</h2>
          {recognitionLowConfidence && (
            <p className="simulation-warning" aria-live="polite" aria-atomic="true">
              Hệ thống chưa chắc chắn về kết quả nhận diện. Hãy sửa lại nội dung trước khi tiếp tục.
            </p>
          )}
          {recognition.message && <p className="simulation-muted">{recognition.message}</p>}
          <RecognitionDisplay recognition={recognition} />
          {editingRecognition ? (
            <div className="simulation-correction">
              <label htmlFor="simulation-correction">Sửa nội dung đã nhận diện</label>
              <textarea maxLength={20000}
                id="simulation-correction"
                rows={5}
                value={correction}
                onChange={(event) => setCorrection(event.target.value)}
              />
              <div className="simulation-actions">
                <button
                  type="button"
                  className="simulation-primary-button"
                  disabled={busy || !correction.trim()}
                  onClick={() => void handleRecognition(false)}
                >
                  {busy ? "Đang cập nhật…" : "Kiểm tra lại"}
                </button>
                {!recognitionLowConfidence && (
                  <button type="button" onClick={() => setEditingRecognition(false)}>
                    Huỷ sửa
                  </button>
                )}
              </div>
            </div>
          ) : (
            <div className="simulation-actions">
              <button
                type="button"
                className="simulation-primary-button"
                disabled={busy || recognition.stage !== "RECOGNITION"}
                onClick={() => void handleRecognition(true)}
              >
                {busy ? "Đang phân tích…" : "Đúng, tiếp tục"}
              </button>
              <button
                type="button"
                onClick={() => setEditingRecognition(true)}
                disabled={busy}
              >
                Sửa lại
              </button>
              <button type="button" onClick={reset} disabled={busy}>
                Làm lại từ đầu
              </button>
            </div>
          )}
        </section>
      )}

      {intent && !simulation && (
        <section className="simulation-card">
          <span className="simulation-eyebrow">Trước khi dựng</span>
          {intent.stage === "CLARIFY" && (
            <>
              <h2>Cần làm rõ một chút</h2>
              <ClarifyQuestion question={intent.question || intent.message || ""} choices={intent.choices ?? []} answer={revision}
                onAnswerChange={setRevision} onSubmit={handleRevision} onRestart={reset} busy={busy} />
            </>
          )}
          {intent.stage === "UNSUPPORTED" && (
            <>
              <h2>Nội dung này chưa phải một tình huống vật lý</h2>
              <p className="simulation-explanation">
                {intent.message || intent.explanation}
              </p>
              <form onSubmit={handleRevision}>
                <label htmlFor="simulation-revision">Mô tả lại tình huống</label>
                <textarea maxLength={20000}
                  id="simulation-revision"
                  rows={3}
                  value={revision}
                  onChange={(event) => setRevision(event.target.value)}
                />
                <div className="simulation-actions">
                  <button
                    type="submit"
                    className="simulation-primary-button"
                    disabled={busy || planEnded || !revision.trim()}
                  >
                    Gửi mô tả mới
                  </button>
                  <button type="button" onClick={reset} disabled={busy}>Sửa lại mô tả</button>
                </div>
              </form>
            </>
          )}
          {intent.stage === "EXPLAIN" && (
            <>
              <h2>Xem lại mô phỏng sẽ dựng</h2>
              <p className="simulation-explanation">{intent.explanation}</p>
              <ChosenValues values={intent.defaults} />
              <FormulaReview intent={intent} />
              <p className="simulation-muted">
                Số liệu chính xác sẽ có sau khi mô phỏng được tính và kiểm tra theo định luật.
              </p>
              <div className="simulation-actions">
                <button
                  type="button"
                  className="simulation-primary-button"
                  disabled={busy}
                  onClick={() => void generate()}
                >
                  {busy ? "Đang dựng mô phỏng… (có thể mất 1–3 phút)" : "Dựng mô phỏng"}
                </button>
                <button type="button" onClick={reset} disabled={busy}>
                  Làm lại từ đầu
                </button>
              </div>
              {!busy && <form className="simulation-revision-form" onSubmit={handleRevision}>
                <label htmlFor="simulation-change">Muốn chỉnh gì trước khi dựng? (không bắt buộc)</label>
                <textarea maxLength={20000}
                  id="simulation-change"
                  rows={2}
                  value={revision}
                  onChange={(event) => setRevision(event.target.value)}
                />
                <button type="submit" disabled={planEnded || !revision.trim()}>Cập nhật</button>
              </form>}
            </>
          )}
        </section>
      )}
      {busy && <BuildingProgress key={phase} phase={phase} since={workingSince} />}
    </div>
  );

  const renderStage = () => {
    if (simulation) return renderPlayer(simulation);
    return recognition || intent ? renderReview() : entry;
  };

  return (
    <section className="learn-exploration" aria-label="Quan sát và khám phá">
      <section className="learn-stage" aria-label="Mô phỏng tương tác">
        {renderStage()}
      </section>
    </section>
  );
}
