import { useEffect, useRef, useState, type ReactNode } from "react";
import { ThrowIllustration } from "./PhysicsGlyph";

export type BuildPhase = "read" | "analyse" | "build" | "open";

const STEPS: { phase: BuildPhase; label: string; title: string }[] = [
  { phase: "read", label: "Đọc đề bài", title: "Đang đọc đề bài…" },
  { phase: "analyse", label: "Phân tích dữ kiện", title: "Đang phân tích dữ kiện…" },
  { phase: "build", label: "Dựng mô phỏng và đối chiếu định luật", title: "Đang dựng mô phỏng… (có thể mất 1–3 phút)" },
];
const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;

/**
 * What the stage shows while the server works on a description — the canvas "đang dựng" frame: the empty stage with a
 * card that says which step is running, how long it has taken, and what is already done. Nothing is left blank.
 */
export default function BuildingProgress({ phase, since }: Readonly<{ phase: BuildPhase; /** When the work began, if before this page was loaded. */ since?: number }>) {
  const card = useRef<HTMLDivElement>(null);
  // under a long list of formulas it would run unseen, above all after a reload
  useEffect(() => { card.current?.scrollIntoView({ block: "nearest" }); }, []);
  const [opened] = useState(() => Date.now());
  const started = since ?? opened;
  const [now, setNow] = useState(opened);
  useEffect(() => {
    const timer = globalThis.setInterval(() => setNow(Date.now()), 1000);
    return () => globalThis.clearInterval(timer);
  }, []);
  // opening a saved simulation is one step of its own, not the three of a new description
  const steps = phase === "open" ? [{ phase, label: "Tải mô phỏng, thông số và kết quả kiểm tra", title: "Đang mở mô phỏng đã lưu…" }] : STEPS;
  const current = steps.findIndex(step => step.phase === phase);
  return <div className="simulation-stage-empty is-building" aria-atomic="true" aria-live="polite" aria-busy="true">
    <div className="building-card" ref={card}>
      <div className="building-card__head">
        <b>{steps[current].title}</b>
        <span className="building-card__clock" aria-label={`Đã chạy ${clock(Math.floor((now - started) / 1000))}`}>{clock(Math.floor((now - started) / 1000))}</span>
      </div>
      <div className="building-card__art"><ThrowIllustration /></div>
      <ol className="building-card__steps">{steps.map((step, index) => {
        let state: "todo" | "done" | "active";
        if (index < current) state = "done";
        else if (index === current) state = "active";
        else state = "todo";
        const renderState2 = () => {
          if (state === "done") return "xong";
          if (state === "active") return "đang chạy";
          return "";
        };
        const renderState = () => {
          if (state === "done") return "✓";
          if (state === "active") return <span className="building-card__spinner" />;
          return index + 1;
        };
        return <li key={step.phase} className={"is-" + state}>
          <span className="building-card__mark" aria-hidden="true">{renderState()}</span>
          <span>{step.label}</span>
          <small>{renderState2()}</small>
        </li>;
      })}</ol>
      {phase !== "open" && <p className="building-card__note">Tải lại hay rời trang, hệ thống vẫn làm tiếp.</p>}
    </div>
  </div>;
}

/** A line that says the drawing on stage is being done again, and for how long: the scene itself stays usable. */
export function RedrawNote({ since, children }: Readonly<{ since: number; children: ReactNode }>) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = globalThis.setInterval(() => setNow(Date.now()), 1000);
    return () => globalThis.clearInterval(timer);
  }, []);
  return <><span className="simulation-recomputing__spinner" aria-hidden="true" /><span>{children}</span><time aria-hidden="true">{clock(Math.max(0, Math.floor((now - since) / 1000)))}</time></>;
}

/** The inspector while nothing is built yet but work is running: the shape of the readings to come, not an empty column. */
export function InspectorSkeleton() {
  return <div className="inspector-skeleton" aria-hidden="true">
    {[["38%", "18%"], ["52%", "14%"], ["44%", "20%"]].map(([label, value]) => <div key={label} className="inspector-skeleton__row">
      <span className="sk-line" style={{ width: label }} /><span className="sk-line" style={{ width: value }} />
      <span className="sk-line sk-track" />
    </div>)}
    <span className="sk-line" style={{ width: "34%", height: 12, marginTop: 8 }} />
    <span className="sk-line" style={{ width: "100%", height: 64, borderRadius: 12 }} />
    <p>Thông số và kết quả kiểm tra sẽ hiện ở đây khi mô phỏng dựng xong.</p>
  </div>;
}
