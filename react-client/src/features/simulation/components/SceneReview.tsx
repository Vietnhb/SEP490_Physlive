import { useEffect, useRef, useState, type ReactNode } from "react";
import { Button } from "@radix-ui/themes";
import LearningIcon from "../../../shared/ui/LearningIcon";
import type { GeneratedSimulationResult } from "../api/simulationUnderstandingApi";
import { useSceneSliders } from "../hooks/useSceneSliders";
import { reviewPartId, type ReviewPart, type SolveScene } from "../model/sceneReview";
import SavedScene from "./SavedScene";
import { FormulaReview, SimulationParameterControl } from "./SimulationReview";
import SimulationValidationPanel from "./SimulationValidationPanel";
import s from "../styles/SceneReview.module.css";

/** One part of the simulation; it counts as read once its end has been on screen. */
function Part({ part, title, action, onRead, children }: Readonly<{ part: ReviewPart; title: string; action?: ReactNode; onRead?: (part: ReviewPart) => void; children: ReactNode }>) {
  const end = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (!onRead || !end.current) return;
    const observer = new IntersectionObserver(entries => {
      if (entries.some(entry => entry.isIntersecting)) { onRead(part); observer.disconnect(); }
    });
    observer.observe(end.current);
    return () => observer.disconnect();
  }, [part, onRead]);
  return <section className={s.part} id={reviewPartId(part)} aria-label={title}>
    <header className={s.head}><h3>{title}</h3>{action}</header>
    {children}
    <span ref={end} className={s.end} aria-hidden="true" />
  </section>;
}

/** Everything a shared simulation carries, on one page: the scene with working sliders, the problem and its explanation, the formulas with their values, the laws it was checked against. */
export default function SceneReview({ scene, solve, start, onPart }: Readonly<{ scene: GeneratedSimulationResult; solve: SolveScene; /** The slider values to open with, when they are not the stored ones. */ start?: Record<string, number> | null; onPart?: (part: ReviewPart) => void }>) {
  const sliders = useSceneSliders(scene, solve, start);
  // the tables wait below the sliders, so the picture stays in view while a slider moves
  const [tables, setTables] = useState<HTMLDivElement | null>(null);
  return <div className={s.review}>
    <div className="reviewer-preview" aria-busy={sliders.busy}><SavedScene scene={scene} run={sliders.run} readoutsTarget={tables} chartsTarget={tables} /></div>
    {scene.parameters.length > 0 && <Part part="sliders" title={`Thanh trượt (${scene.parameters.length})`}
      action={sliders.changed && <Button type="button" size="1" variant="soft" onClick={sliders.reset}><LearningIcon name="reset" />Về giá trị giáo viên gửi</Button>}>
      <p className={s.note}>Kéo để thử giá trị khác, hình sẽ tính lại và chạy từ đầu. Bản giáo viên gửi không bị thay đổi.</p>
      <div className={s.sliders}>{scene.parameters.map(parameter => <SimulationParameterControl key={parameter.name} parameter={parameter}
        value={sliders.values[parameter.name] ?? parameter.value} onChange={value => { sliders.update(parameter, value); onPart?.("sliders"); }} />)}</div>
      {sliders.error && <p className={s.error} role="alert">{sliders.error}</p>}
    </Part>}
    <section className={s.part} aria-label="Số liệu và đồ thị"><header className={s.head}><h3>Số liệu và đồ thị</h3></header><div ref={setTables} /></section>
    <Part part="content" title="Đề bài và giải thích" onRead={onPart}>
      <p className={s.problem}>{scene.description}</p>
      <p className={s.text}>{scene.explanation || "Mô phỏng này không có lời giải thích."}</p>
    </Part>
    <Part part="formulas" title="Công thức áp dụng" onRead={onPart}><div className={s.formulas}><FormulaReview intent={scene} values={sliders.values} /></div></Part>
    <Part part="checks" title={sliders.run ? "Đối chiếu định luật với giá trị đang thử" : "Đối chiếu định luật"} onRead={onPart}>
      <SimulationValidationPanel validation={sliders.run?.validation ?? scene.validation} quantities={scene.simulationSpec.model?.quantities} open />
    </Part>
  </div>;
}
