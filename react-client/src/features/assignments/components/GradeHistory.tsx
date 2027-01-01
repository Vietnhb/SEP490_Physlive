import { useState } from "react";
import { useResource } from "../../../shared/hooks/operationsData";
import type { DataPage } from "../../../shared/api/page";
import { gradeText } from "../../../shared/lib/decimal";
import { ShimmerRows } from "../../../shared/ui/Shimmer";
import { GradeTimeline, type GradeMoment } from "./GradeTimeline";
import s from "./GradeHistory.module.css";

type Change = {
  id: string; createdAt: string; actorName: string; eventType: "GRADED" | "AUTO_GRADED" | "REOPENED";
  previousScore: number | null; newScore: number | null; previousFeedback: string | null; newFeedback: string | null;
  previousStatus: string | null; newStatus: string | null; reason: string | null;
};

function titleOf(item: Change) {
  if (item.eventType === "REOPENED") return "Trả bài làm lại";
  if (item.eventType === "AUTO_GRADED") return "Chấm tự động";
  if (item.previousScore == null) return "Chấm điểm";
  if (item.previousScore !== item.newScore) return "Sửa điểm";
  return item.previousStatus === "AI_GRADED" ? "Xác nhận điểm" : "Sửa nhận xét";
}

function scoreOf(item: Change) {
  const before = item.previousScore == null ? "" : gradeText(item.previousScore);
  if (item.newScore == null) return before ? `Điểm cũ ${before}` : undefined;
  const now = gradeText(item.newScore);
  return before && before !== now ? `${before} → ${now} điểm` : `${now} điểm`;
}

/** Only what was given then is said; an earlier comment stands at its own moment. */
function momentOf(item: Change): GradeMoment {
  const newComment = item.newFeedback !== item.previousFeedback;
  return {
    id: item.id, at: item.createdAt, by: item.actorName, returned: item.eventType === "REOPENED", title: titleOf(item), score: scoreOf(item),
    rows: [["Nhận xét", newComment ? item.newFeedback : null], [item.eventType === "GRADED" && item.previousScore == null ? "Ghi chú" : "Lý do", item.reason]],
  };
}

export default function GradeHistory({ assignmentId, submissionId, canvas = false }: Readonly<{ assignmentId: string; submissionId: string; canvas?: boolean }>) {
  const [page, setPage] = useState(0);
  const resource = useResource<DataPage<Change>>("/assignments/" + assignmentId + "/submissions/" + submissionId + "/grade-history?page=" + page + "&size=10");
  // the teacher area has its own buttons
  const button = canvas ? "btn btn-sm" : "secondary";
  const data = resource.data;
  return <section className={canvas ? "grade-history" : s.history} aria-label="Lịch sử chấm và sửa điểm">
    {!canvas && <div className={s.heading}><h3>Lịch sử chấm và sửa điểm</h3></div>}
    {resource.error && <p className={canvas ? "badge b-danger" : undefined} role="alert">{resource.error} <button type="button" className={button} disabled={resource.refreshing} onClick={() => void resource.refresh()}>Thử lại</button></p>}
    {resource.loading && <ShimmerRows rows={2} label="Đang tải lịch sử điểm…" />}
    {data && data.items.length === 0 && <p className={canvas ? "muted" : s.empty}>Bài này chưa được chấm hay trả lại lần nào.</p>}
    {data && data.items.length > 0 && <GradeTimeline moments={data.items.map(momentOf)} />}
    {data && data.totalPages > 1 && <div className={s.paging}><button type="button" className={button} disabled={page === 0 || resource.refreshing} onClick={() => setPage(value => value - 1)}>Trước</button><span>Trang {page + 1}/{data.totalPages}</span><button type="button" className={button} disabled={page + 1 >= data.totalPages || resource.refreshing} onClick={() => setPage(value => value + 1)}>Sau</button></div>}
  </section>;
}
