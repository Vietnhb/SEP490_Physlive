import { useState } from "react";
import { Button } from "@radix-ui/themes";
import LearningIcon from "../../../shared/ui/LearningIcon";
import type { GeneratedSimulationResult } from "../api/simulationUnderstandingApi";
import { useSceneSliders } from "../hooks/useSceneSliders";
import type { SolveScene } from "../model/sceneReview";
import SavedScene from "./SavedScene";
import { FormulaReview, SimulationParameterControl } from "./SimulationReview";
import s from "./SceneExplorer.module.css";

/** A shared simulation to try out: the scene with its sliders and readings beside it, then the charts, the problem and the formulas. */
export default function SceneExplorer({ scene, solve, lockedNote }: Readonly<{ scene: GeneratedSimulationResult; solve: SolveScene; /** Why this reader cannot move the sliders; absent when they can. */ lockedNote?: string }>) {
  const sliders = useSceneSliders(scene, solve);
  const [readouts, setReadouts] = useState<HTMLDivElement | null>(null);
  const [charts, setCharts] = useState<HTMLDivElement | null>(null);
  const formulas = Boolean(scene.formulas?.length);
  return <div className={s.explorer}>
    <div className={s.top}>
      <div className={s.scene} aria-busy={sliders.busy}>
        <SavedScene scene={scene} run={sliders.run} readoutsTarget={readouts} chartsTarget={charts} />
        {sliders.busy && <span className={s.busy} role="status">Đang tính lại…</span>}
      </div>
      <aside className={s.side} aria-label="Thông số và số liệu"><div className={s.sideScroll}>
        {scene.parameters.length > 0 && <section>
          <header className={s.head}><h3>Thông số</h3>
            {sliders.changed && <Button type="button" size="1" variant="ghost" onClick={sliders.reset}><LearningIcon name="reset" />Về ban đầu</Button>}</header>
          {lockedNote && <p className={s.note}>{lockedNote}</p>}
          <fieldset className={s.sliders} disabled={Boolean(lockedNote)}>{scene.parameters.map(parameter => <SimulationParameterControl key={parameter.name} parameter={parameter}
            value={sliders.values[parameter.name] ?? parameter.value} onChange={value => sliders.update(parameter, value)} />)}</fieldset>
          {sliders.error && <p className={s.error} role="alert">{sliders.error} Hình và số liệu đang là của lần tính trước.</p>}
        </section>}
        <section><header className={s.head}><h3>Số liệu</h3></header><div className="learn-readouts" ref={setReadouts} /></section>
      </div></aside>
    </div>
    <div ref={setCharts} />
    <div className={s.about}>
      <section><header className={s.head}><h3>Đề bài</h3></header>
        <p className={s.text}>{scene.description}</p>
        {scene.explanation && <><header className={s.head}><h3>Giải thích</h3></header><p className={s.text}>{scene.explanation}</p></>}
      </section>
      {formulas && <details className={s.fold}><summary><h3>Công thức áp dụng</h3></summary><div className={s.formulas}><FormulaReview intent={scene} values={sliders.values} /></div></details>}
    </div>
  </div>;
}
