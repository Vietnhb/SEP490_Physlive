import type { SimulationValidation } from "../api/simulationUnderstandingApi";
import MathFormula from "../../../shared/ui/MathFormula";
import LearningIcon from "../../../shared/ui/LearningIcon";
import { legend, letterTex, relation, relationTex } from "../model/lawFormula";
import { gapText, LAW_VERDICT, lawResults } from "../model/verification";
import s from "../styles/SimulationValidation.module.css";

type Check = NonNullable<SimulationValidation["lawChecks"]>[number];

const ICONS = { PASSED: "check", FAILED: "close", AMBIGUOUS: "info" } as const;
const unitText = (unit: string) => unit.replaceAll(/([A-Za-zµΩ])\^?([23])(?!\d)/g, (_, base: string, power: string) => base + (power === "2" ? "²" : "³"));

/**
 * The laws a run was checked against, each with its evidence: the relation tested, what its letters stood for in this
 * simulation, at how many instants it was computed and how far the two sides drifted apart at worst.
 */
export default function LawCheckList({ checks, labelOf }: Readonly<{ checks: Check[]; labelOf: (id: string) => string | undefined }>) {
  return <ul className={s.laws}>{lawResults(checks).map(({ group, status, gap }) => {
    const first = group.find(check => check.relation) ?? group[0];
    const formula = relation(first.relationKind, first.relation);
    const formulaTex = relationTex(first.relationKind, first.relation);
    const letters = legend(first.symbols, labelOf);
    const samples = group.reduce((sum, check) => sum + (check.samples ?? 0), 0);
    const tolerance = first.tolerance;
    const failure = group.find(check => check.status === "FAILED" && check.message)?.message;
    return <li key={first.law + first.title}><details open={status === "FAILED"}>
      <summary className={s.lawHead}>
        <span className={s.mark} data-status={status}><LearningIcon name={ICONS[status]} /><span className={s.srOnly}>{LAW_VERDICT[status]}</span></span>
        <span className={s.lawName}><span className={s.lawTitle}>{first.title}</span>{first.curriculum && <span className={s.topic}>{first.curriculum}</span>}</span>
        <span className={s.chevron}><LearningIcon name="chevronDown" /></span>
        {formulaTex && <span className={s.formula} title={formula ?? undefined}><MathFormula latex={formulaTex} /></span>}
        {gap != null && status !== "AMBIGUOUS" && <span className={s.gap} data-status={status}>Lệch {gapText(gap)}</span>}
      </summary>
      <div className={s.lawBody}>
        {letters.length > 0 && <dl className={s.letters}>{letters.map((entry, index) => <div key={entry.letter + index}>
          <dt><MathFormula latex={letterTex(entry.name)} /></dt>
          <dd>{entry.many ? "Tổng của " : ""}{entry.quantities.map(quantity => quantity.label + (quantity.unit ? ` (${unitText(quantity.unit)})` : "")).join("; ")}</dd></div>)}</dl>}
        {status === "AMBIGUOUS" && <p>Chưa xác định được đại lượng nào để đối chiếu.</p>}
        {status !== "AMBIGUOUS" && (samples > 0 || gap != null) && <dl className={s.evidence}>
          <div><dt>Thời điểm so sánh</dt><dd>{samples > 0 ? samples.toLocaleString("vi-VN") : "Suốt quá trình"}</dd></div>
          {group.length > 1 && <div><dt>Phạm vi áp dụng</dt><dd>{group.length}</dd></div>}
          {gap != null && <div><dt>Lệch lớn nhất</dt><dd>{gapText(gap)}</dd></div>}
          {tolerance != null && <div><dt>Mức cho phép</dt><dd>{gapText(tolerance)}</dd></div>}
        </dl>}
        {failure && <p className={s.failure}>{failure}</p>}
      </div>
    </details></li>;
  })}</ul>;
}
