import { ShimmerRows } from "../../../shared/ui/Shimmer";
import { Badge } from "@radix-ui/themes";
import { gradeText } from "../../../shared/lib/decimal";
import type { Assignment } from "../../../shared/types/physlive";
import { PhysicsPoster } from "../../library/components/PhysicsPoster";
import { useAssignmentClock } from "../../../shared/hooks/useAssignmentClock";
import { assignmentKind } from "../model/assignmentPresentation";
import { studentAssignmentState } from "../model/studentAssignmentState";
import s from "./StudentHome.module.css";
import { dayText } from "../../../shared/lib/dateText";

const SHOWN = 6;
type Props = { assignments: Assignment[]; loading: boolean; error: string; onSelect: (item: Assignment) => void };

/** The latest work handed in, with its score and what the teacher said about it. */
export function StudentRecentResults({ assignments, loading, error, onSelect }: Readonly<Props>) {
  const now = useAssignmentClock();
  if (loading) return <section className={s.panel}><h2>Kết quả và nhận xét</h2><div className={s.waiting}><ShimmerRows rows={SHOWN} thumb={{ width: 96, height: 64 }} rowHeight={86} label="Đang tải kết quả…" /></div></section>;
  if (error) return null;
  const results = assignments.filter(item => item.submissionCompleted && !item.retryAllowed && studentAssignmentState(item, now).key !== "expired")
    .sort((a, b) => Date.parse(b.completedAt || b.assignedAt) - Date.parse(a.completedAt || a.assignedAt)).slice(0, SHOWN);
  return <section className={s.panel} aria-labelledby="student-results-title">
    <h2 id="student-results-title">Kết quả và nhận xét</h2>
    {results.length === 0 ? <p className={s.quiet}>Bài bạn nộp sẽ hiện ở đây cùng điểm và nhận xét của giáo viên.</p>
      : <ul className={s.results}>{results.map(item => {
        const state = studentAssignmentState(item, now);
        return <li key={item.id}><button type="button" onClick={() => onSelect(item)} aria-label={`Xem bài: ${item.title}`}>
          <span className={s.resultPoster}><PhysicsPoster kind={assignmentKind(item)} /></span>
          <span className={s.resultText}>
            <strong title={item.title}>{item.title}</strong>
            <small>{[item.className, item.completedAt && `Nộp ${dayText(item.completedAt)}`].filter(Boolean).join(" · ")}</small>
            {item.feedback && <q title={item.feedback}>{item.feedback}</q>}
          </span>
          <span className={s.resultScore}>{item.score != null && <span><strong>{gradeText(item.score)}</strong>/{gradeText(item.maxScore ?? 10)}</span>}
            {state.key !== "graded" && <Badge color={state.color}>{state.label}</Badge>}</span>
        </button></li>;
      })}</ul>}
  </section>;
}
