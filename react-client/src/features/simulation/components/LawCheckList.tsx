import type { SimulationValidation } from "../api/simulationUnderstandingApi";
import MathFormula from "../../../shared/ui/MathFormula";
import LearningIcon from "../../../shared/ui/LearningIcon";
import { legend, letterTex, relation, relationTex } from "../model/lawFormula";
import s from "../styles/SimulationValidation.module.css";

type Check = NonNullable<SimulationValidation["lawChecks"]>[number];

const STATUS = {
  PASSED: { icon: "check", label: "Thoả" }, FAILED: { icon: "close", label: "Không thoả" }, AMBIGUOUS: { icon: "info", label: "Chưa xác định" },
} as const;
const unitText = (unit: string) => unit.replaceAll(/([A-Za-zµΩ])\^?([23])(?!\d)/g, (_, base: string, power: string) => base + (power === "2" ? "²" : "³"));
const percent = (value: number) => value * 100 < 0.01 ? "< 0,01%" : `${(value * 100).toLocaleString("vi-VN", { maximumFractionDigits: 2 })}%`;

/**
 * The laws a run was checked against, each with its evidence: the relation tested, what its letters stood for in this
 * simulation, at how many instants it was computed and how far the two sides drifted apart at worst.
 */
export default function LawCheckList({ checks, labelOf }: Readonly<{ checks: Check[]; labelOf: (id: string) => string | undefined }>) {
  // one law checked for several objects or axes is one entry: every place it was tested, the worst gap among them
  const groups = [...checks.reduce((map, check) => map.set(check.title, [...(map.get(check.title) ?? []), check]), new Map<string, Check[]>()).values()];
  return <ul className={s.laws}>{groups.map(group => {
    const first = group.find(check => check.relation) ?? group[0];
    let status: "AMBIGUOUS" | "FAILED" | "PASSED";
    if (group.some(check => check.status === "FAILED")) status = "FAILED";
    else if (group.some(check => check.status === "AMBIGUOUS")) status = "AMBIGUOUS";
    else status = "PASSED";
    const formula = relation(first.relationKind, first.relation);
    const formulaTex = relationTex(first.relationKind, first.relation);
    const letters = legend(first.symbols, labelOf);
    const samples = group.reduce((sum, check) => sum + (check.samples ?? 0), 0);
    const measured = group.some(check => check.relativeDeviation != null);
    const worst = Math.max(...group.map(check => check.relativeDeviation ?? 0));
    const tolerance = first.tolerance;
    const failure = group.find(check => check.status === "FAILED" && check.message)?.message;
    const { icon, label } = STATUS[status];
    return <li key={first.law + first.title}><details open={status === "FAILED"}>
      <summary className={s.lawHead}>
        <span className={s.mark} data-status={status}><LearningIcon name={icon} /><span className={s.srOnly}>{label}</span></span>
        <span className={s.lawName}><span className={s.lawTitle}>{first.title}</span>{first.curriculum && <span className={s.topic}>{first.curriculum}</span>}</span>
        <span className={s.chevron}><LearningIcon name="chevronDown" /></span>
        {formulaTex && <span className={s.formula} title={formula ?? undefined}><MathFormula latex={formulaTex} /></span>}
        {measured && status !== "AMBIGUOUS" && <span className={s.gap} data-status={status}>Lệch {percent(worst)}</span>}
      </summary>
      <div className={s.lawBody}>
        {letters.length > 0 && <dl className={s.letters}>{letters.map((entry, index) => <div key={entry.letter + index}>
          <dt><MathFormula latex={letterTex(entry.name)} /></dt>
          <dd>{entry.many ? "Tổng của " : ""}{entry.quantities.map(quantity => quantity.label + (quantity.unit ? ` (${unitText(quantity.unit)})` : "")).join("; ")}</dd></div>)}</dl>}
        {status === "AMBIGUOUS" && <p>Chưa xác định được đại lượng nào để đối chiếu.</p>}
        {status !== "AMBIGUOUS" && (samples > 0 || measured) && <dl className={s.evidence}>
          <div><dt>Thời điểm so sánh</dt><dd>{samples > 0 ? samples.toLocaleString("vi-VN") : "Suốt quá trình"}</dd></div>
          {group.length > 1 && <div><dt>Phạm vi áp dụng</dt><dd>{group.length}</dd></div>}
          {measured && <div><dt>Lệch lớn nhất</dt><dd>{percent(worst)}</dd></div>}
          {tolerance != null && <div><dt>Mức cho phép</dt><dd>{percent(tolerance)}</dd></div>}
        </dl>}
        {failure && <p className={s.failure}>{failure}</p>}
      </div>
    </details></li>;
  })}</ul>;
}
