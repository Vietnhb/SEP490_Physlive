import type { ReactNode } from "react";
import { useResource } from "../../../shared/hooks/operationsData";
import { gradeText } from "../../../shared/lib/decimal";
import { GradeTimeline } from "./GradeTimeline";

type Reply = { id: string; createdAt: string; returned: boolean; score: number | null; feedback: string | null; reason: string | null };

/**
 * Every time the work was graded or handed back: the score, the comment, why. A student's own by default; a
 * teacher names the student. `round` changes with the state of the work, so the list is read again then.
 */
export function TeacherReplies({ assignmentId, studentId, round, maxScore, wrap }: Readonly<{
  assignmentId: string; studentId?: number; round: string; maxScore: number; wrap: (list: ReactNode) => ReactNode;
}>) {
  const query = new URLSearchParams({ round });
  if (studentId != null) query.set("studentId", String(studentId));
  const { data } = useResource<Reply[]>(`/assignments/${assignmentId}/replies?${query}`);
  if (!data?.length) return null;
  return wrap(<GradeTimeline moments={data.map(item => ({
    id: item.id, at: item.createdAt, returned: item.returned, title: item.returned ? "Trả bài làm lại" : "Chấm điểm",
    score: item.returned || item.score == null ? undefined : `${gradeText(item.score)}/${gradeText(maxScore)}`,
    rows: [["Nhận xét", item.feedback], ["Lý do", item.reason]],
  }))} />);
}
