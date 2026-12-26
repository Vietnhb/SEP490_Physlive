import type { PersonalVersion } from "../../../shared/types/physlive";
import { viNumber } from "../model/personalVersions";
import { inSentence, prettyUnit, sentenceCase, taskName } from "../../simulation/model/sceneModel";
import { PersonalIcon } from "./PersonalIcon";
import s from "./StudentWorkbench.module.css";

/**
 * The student's own version at the head of their worksheet: its number, their values and, for an investigation, the
 * mystery value the simulation keeps locked. Classmates have other numbers, so the answer cannot be copied.
 */
export function PersonalTicket({ version }: Readonly<{ version: PersonalVersion }>) {
  const code = String(version.code).padStart(2, "0");
  const challenge = version.challenge;
  return <section className={`${s.part} ${s.ticket}`} aria-label={`Đề riêng số ${code}`}>
    <div className={s.partHead}><h3>Đề riêng của bạn</h3><span className={s.code}>#{code}</span></div>
    {version.varied.length > 0 && <dl className={s.own}>{version.varied.map(range => <div key={range.name}>
      <dt>{sentenceCase(range.label)}</dt><dd>{viNumber(version.values[range.name], 6)}{range.unit && <small> {prettyUnit(range.unit)}</small>}</dd></div>)}</dl>}
    {!challenge && version.grading && <small>Đáp số đúng khi lệch không quá {viNumber(version.grading.tolerancePercent, 3)}% so với đáp án đề của bạn.</small>}
    {challenge && typeof challenge.value === "number" && <div className={s.mystery}>
      <PersonalIcon name="mystery" size={30} />
      <p>Khi <b>{inSentence(challenge.label)} = {viNumber(challenge.value, 6)} {prettyUnit(challenge.unit)}</b>, {challenge.outcomeLabel ? <b>{inSentence(taskName(challenge.outcomeLabel))}</b> : "đại lượng quan sát"} lúc kết thúc bằng bao nhiêu?</p>
      <small>Mô phỏng khóa từ {viNumber(challenge.value - challenge.window)} đến {viNumber(challenge.value + challenge.window)} {prettyUnit(challenge.unit)}. Thử các giá trị khác, tìm quy luật rồi suy ra; sai số cho phép ±{viNumber(version.grading?.tolerancePercent ?? challenge.tolerancePercent, 3)}%.</small>
    </div>}
  </section>;
}
