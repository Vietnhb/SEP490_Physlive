import { CURRICULUM_SOURCE, readVerification } from "../model/verification";
import type { SimulationValidation } from "../api/simulationUnderstandingApi";
import LearningIcon from "../../../shared/ui/LearningIcon";
import PhysicsMark from "../../../shared/ui/PhysicsMark";
import LawCheckList from "./LawCheckList";
import s from "../styles/SimulationValidation.module.css";

const TONE_DRAWINGS = { ok: "balance", partial: "balance", info: "wave", warn: "tilted", pending: "pendulum" } as const;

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

/** What a run was checked against and with what result: the verdict, each law, what no law covers and how it was computed. */
export default function SimulationValidationPanel({ validation, quantities, open = false }: Readonly<{
  validation?: SimulationValidation | null; quantities?: ReadonlyArray<{ id: string; label?: string }>; open?: boolean;
}>) {
  // A law the run could not bind (several quantities of the same kind) was never checked: it is neither passed nor
  // failed, so it stays out of the list and the count, and only the technical details mention it.
  const checks = validation?.lawChecks ?? [];
  const decidedChecks = checks.filter(check => check.status !== "AMBIGUOUS");
  const lawCount = (list: typeof checks) => new Set(list.map(check => check.title)).size;
  const checkedLaws = lawCount(decidedChecks);
  const failedLaws = lawCount(decidedChecks.filter(check => check.status === "FAILED"));
  const decidedTitles = new Set(decidedChecks.map(check => check.title));
  const unclearLaws = lawCount(checks.filter(check => check.status === "AMBIGUOUS" && !decidedTitles.has(check.title)));
  const reading = readVerification(validation?.status);
  const labelOf = (id: string) => quantities?.find(quantity => quantity.id === id)?.label;
  const notes = [
    { title: "Xác nhận từ chính kết quả mô phỏng", items: validation?.derivedQuantities?.map(item => `${labelOf(item.id) || item.id} ${item.how}`) ?? [] },
    { title: "Chưa có định luật để đối chiếu", items: validation?.uncheckedQuantities?.map(id => labelOf(id) || id) ?? [] },
    { title: "Giả định của mô hình", items: validation?.assumptions?.map(item => item.replace(/\.$/, "")) ?? [] },
    // things of one kind (three pendulums) each bring the same assumption: said once
  ].map(note => ({ ...note, items: [...new Set(note.items)] })).filter(note => note.items.length > 0);
  return (
    <div className={s.panel}>
      <div className={s.verdict} data-tone={reading.tone} aria-atomic="true" aria-live="polite">
        <PhysicsMark drawing={TONE_DRAWINGS[reading.tone]} />
        <div><strong>{reading.badge}</strong>{reading.sentence !== reading.badge && <p>{reading.sentence}</p>}</div>
      </div>
      {decidedChecks.length > 0 && (
        <details className={s.section} open={open}>
          <summary className={s.sectionHead}><span>Định luật đã đối chiếu</span><span className={s.count}>{checkedLaws - failedLaws}/{checkedLaws} thoả</span><span className={s.chevron}><LearningIcon name="chevronDown" /></span></summary>
          <LawCheckList checks={decidedChecks} labelOf={labelOf} />
        </details>
      )}
      {notes.map(note => <div className={s.note} key={note.title}>
        <h4>{note.title}</h4>
        <ul>{note.items.map(item => <li key={item}>{item}</li>)}</ul>
      </div>)}
      {(validation?.verificationScope || validation?.verificationMethod || validation?.absoluteError != null || !!validation?.flags?.length || unclearLaws > 0) && (
        <details className={s.section}>
          <summary className={s.sectionHead}>Cách kiểm tra<span className={s.chevron}><LearningIcon name="chevronDown" /></span></summary>
          <div className={s.technical}>
            {validation?.verificationScope && <p>Phạm vi: {validation.verificationScope}</p>}
            {unclearLaws > 0 && <p>Không áp dụng: {unclearLaws} định luật khác vì tình huống có nhiều đại lượng cùng loại, chưa chọn được đại lượng ứng với định luật.</p>}
            {validation?.verificationMethod && <p>Phương pháp: {METHODS[validation.verificationMethod] ?? validation.verificationMethod}</p>}
            {validation?.absoluteError != null && <p>Sai số số học lớn nhất: {tiny(validation.absoluteError)}{validation.relativeError != null && Math.abs(Number(validation.absoluteError)) >= 1e-9 && <> (tương đối {tiny(validation.relativeError)})</>}</p>}
            {validation?.flags?.map((flag, index) => <p key={index} /* NOSONAR: read-only list rebuilt from the same data on every render and never reordered; its position is its identity */>{flag}</p>)}
          </div>
        </details>
      )}
      {decidedChecks.length > 0 && <p className={s.source}>Nguồn định luật: <a href={CURRICULUM_SOURCE.url} target="_blank" rel="noopener noreferrer">{CURRICULUM_SOURCE.label}</a></p>}
    </div>
  );
}
