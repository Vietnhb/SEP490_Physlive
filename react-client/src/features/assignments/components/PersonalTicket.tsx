import { Card, Text } from "@radix-ui/themes";
import { motion, useReducedMotion } from "motion/react";
import type { PersonalVersion } from "../../../shared/types/physlive";
import { viNumber } from "../model/personalVersions";
import { inSentence, prettyUnit, sentenceCase, taskName } from "../../simulation/model/sceneModel";
import { PersonalIcon } from "./PersonalIcon";

/**
 * The student's own version as a lab ticket: its number, their values and, for an investigation, the mystery value
 * the simulation keeps locked. Classmates have other numbers, so the answer cannot be copied.
 */
export function PersonalTicket({ version }: Readonly<{ version: PersonalVersion }>) {
  const reducedMotion = useReducedMotion();
  const code = String(version.code).padStart(2, "0");
  const challenge = version.challenge;
  return <motion.div initial={reducedMotion ? false : { opacity: 0, y: -10, rotate: -1.5 }} animate={{ opacity: 1, y: 0, rotate: 0 }} transition={{ type: "spring", stiffness: 240, damping: 18 }}>
    <Card className="student-panel student-ticket" size="3" aria-label={`Đề riêng số ${code}`}>
      <div className="student-ticket-top"><span><PersonalIcon name="ticket" size={22} />Đề riêng của bạn</span><strong>#{code}</strong></div>
      <Text as="p" size="2" color="gray" className="student-ticket-lead">Cả lớp làm cùng một thí nghiệm nhưng mỗi bạn một bộ số — đáp số của bạn là duy nhất.</Text>
      {version.varied.length > 0 && <dl className="student-ticket-values">{version.varied.map(range => <div key={range.name}>
        <dt>{sentenceCase(range.label)}</dt><dd>{viNumber(version.values[range.name], 6)}{range.unit && <small> {prettyUnit(range.unit)}</small>}</dd></div>)}</dl>}
      {!challenge && version.grading && <Text as="p" size="2" color="gray" className="student-ticket-lead">Đáp số được tính đúng khi lệch không quá {viNumber(version.grading.tolerancePercent, 3)}% so với đáp án đề của bạn.</Text>}
      {challenge && typeof challenge.value === "number" && <div className="student-mystery">
        <motion.span className="student-mystery-lock" aria-hidden="true" animate={reducedMotion ? undefined : { rotate: [0, -12, 12, -6, 0] }} transition={{ duration: 1.2, repeat: Infinity, repeatDelay: 3 }}><PersonalIcon name="mystery" size={40} /></motion.span>
        <div>
          <strong>Thử thách giá trị bí ẩn</strong>
          <p>Khi <b>{inSentence(challenge.label)} = {viNumber(challenge.value, 6)} {prettyUnit(challenge.unit)}</b>, {challenge.outcomeLabel ? <b>{inSentence(taskName(challenge.outcomeLabel))}</b> : "đại lượng quan sát"} lúc kết thúc bằng bao nhiêu?</p>
          <small>Mô phỏng khoá vùng {viNumber(challenge.value - challenge.window)}–{viNumber(challenge.value + challenge.window)} {prettyUnit(challenge.unit)}. Ghi ít nhất 3 lần thử ở giá trị khác vào sổ thí nghiệm, tìm quy luật rồi suy ra đáp số (sai số cho phép ±{viNumber(version.grading?.tolerancePercent ?? challenge.tolerancePercent, 3)}%).</small>
        </div>
      </div>}
    </Card>
  </motion.div>;
}
