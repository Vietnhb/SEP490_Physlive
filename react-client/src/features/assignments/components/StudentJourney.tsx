import { ShimmerBlock, ShimmerText } from "../../../shared/ui/Shimmer";
import { Button } from "@radix-ui/themes";
import type { Assignment } from "../../../shared/types/physlive";
import LearningIcon from "../../../shared/ui/LearningIcon";
import { useAssignmentClock } from "../../../shared/hooks/useAssignmentClock";
import { studentAssignmentState, studentAssignmentSummary } from "../model/studentAssignmentState";
import s from "./StudentHome.module.css";

const SHOWN = 60;
const tone = (item: Assignment, now: number) => {
  const { key, actionable } = studentAssignmentState(item, now);
  if (actionable) return "open";
  return key === "submitted" || key === "provisional" ? "waiting" : key;
};

/** Every assignment as one block, oldest first, so progress is something the student can see grow. */
export function StudentJourney({ assignments, loading, error, onAll }: Readonly<{ assignments: Assignment[]; loading: boolean; error: string; onAll: () => void }>) {
  const now = useAssignmentClock();
  if (loading) return <section className={s.journey}>
    <div className={s.sectionHead}><h2><ShimmerText width="9em" label="Đang tải tiến độ…" /></h2></div><ShimmerBlock height={34} />
    <ul className={s.legend}><li><ShimmerText width="22em" /></li></ul></section>;
  if (error || !assignments.length) return null;
  const summary = studentAssignmentSummary(assignments, now);
  const blocks = [...assignments].sort((a, b) => Date.parse(a.assignedAt) - Date.parse(b.assignedAt)).slice(-SHOWN);
  const legend = [
    { tone: "graded", label: "Đã chấm", count: summary.graded },
    { tone: "waiting", label: "Chờ chấm", count: summary.awaitingGrade },
    { tone: "open", label: "Cần làm", count: summary.pending },
    { tone: "expired", label: "Quá hạn, 0 điểm", count: summary.expired },
    { tone: "closed", label: "Đã đóng", count: summary.closed },
  ].filter(item => item.count > 0);
  return <section className={s.journey} aria-labelledby="student-journey-title">
    <div className={s.sectionHead}><h2 id="student-journey-title">Đã nộp {summary.submitted} trên {summary.total} bài</h2><Button variant="ghost" onClick={onAll}>Tất cả bài tập<LearningIcon name="arrow" /></Button></div>
    <div className={s.blocks} aria-hidden="true">{blocks.map(item => <span key={item.id} data-tone={tone(item, now)} title={item.title} />)}</div>
    <ul className={s.legend}>{legend.map(item => <li key={item.tone}><i data-tone={item.tone} aria-hidden="true" />{item.label} <strong>{item.count}</strong></li>)}</ul>
    {assignments.length > SHOWN && <p className={s.quiet}>Dải ô hiển thị {SHOWN} bài gần nhất.</p>}
  </section>;
}
