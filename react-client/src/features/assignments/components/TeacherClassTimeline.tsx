import { useMemo, useState } from "react";
import { useResource } from "../../../shared/hooks/operationsData";
import type { Assignment, TeacherClassOption } from "../../../shared/types/physlive";

type TimelineEvent = {
  id: string;
  occurredAt: string;
  action: string;
  payload?: Record<string, unknown> | null;
  studentId: number | null;
  studentName: string;
  assignmentId: string;
  assignmentTitle: string;
  actorId: number | null;
  actorName: string;
};

type TimelinePage = {
  classId: string;
  items: TimelineEvent[];
  page: number;
  size: number;
  totalPages: number;
  totalElements: number;
};

const TIMELINE_SYNC_FALLBACK_MS = 5_000;

const EVENT_LABELS: Record<string, string> = {
  ASSIGNMENT_ASSIGNED: "Đã giao bài",
  ASSIGNMENT_UPDATED: "Đã cập nhật bài tập",
  ASSIGNMENT_OPENED: "Học sinh mở bài",
  SIMULATION_STARTED: "Bắt đầu mô phỏng",
  PARAMETER_TRIAL_COMPLETED: "Hoàn thành một lần thử tham số",
  PREDICTION_SUBMITTED: "Đã gửi dự đoán",
  ASSIGNMENT_SUBMITTED: "Đã nộp bài",
  MISSED_DEADLINE: "Quá hạn chưa nộp – 0 điểm",
  GRADED: "Giáo viên đã chấm điểm",
  RETURNED_FOR_RETRY: "Đã trả bài để làm lại",
  ASSIGNMENT_CLOSED: "Đã đóng bài",
  ASSIGNMENT_OPENED_BY_TEACHER: "Đã mở lại bài",
};

const EVENT_TONES: Record<string, string> = {
  ASSIGNMENT_ASSIGNED: "b-success",
  ASSIGNMENT_SUBMITTED: "b-success",
  GRADED: "b-success",
  MISSED_DEADLINE: "b-danger",
  RETURNED_FOR_RETRY: "b-warn",
  ASSIGNMENT_CLOSED: "b-warn",
};

function formatValue(value: unknown): string {
  if (typeof value === "number") return value.toLocaleString("vi-VN");
  if (typeof value === "boolean") return value ? "Có" : "Không";
  if (typeof value === "string") return value;
  return "";
}

function eventDetail(event: TimelineEvent): string {
  const payload = event.payload ?? {};
  if (event.action === "GRADED" && payload.score != null) {
    return `Điểm ${formatValue(payload.score)}/${formatValue(payload.maxScore)}`;
  }
  if (event.action === "ASSIGNMENT_ASSIGNED" && payload.recipients != null) {
    return `Giao cho ${formatValue(payload.recipients)} học sinh`;
  }
  if (event.action === "ASSIGNMENT_UPDATED" && payload.dueAt) {
    return `Hạn nộp mới: ${new Date(String(payload.dueAt)).toLocaleString("vi-VN")}`;
  }
  if (event.action === "PARAMETER_TRIAL_COMPLETED" && payload.parameters && typeof payload.parameters === "object") {
    return Object.entries(payload.parameters as Record<string, unknown>)
      .map(([key, value]) => `${key} = ${formatValue(value)}`)
      .join(" · ");
  }
  if (payload.reason) return String(payload.reason);
  return "";
}

export default function TeacherClassTimeline({ classroom, assignments }: Readonly<{
  classroom: TeacherClassOption;
  assignments: Assignment[];
}>) {
  const [assignmentId, setAssignmentId] = useState("");
  const [studentId, setStudentId] = useState("");
  const [page, setPage] = useState(0);
  const url = useMemo(() => {
    const query = new URLSearchParams({ page: String(page), size: "50" });
    if (assignmentId) query.set("assignmentId", assignmentId);
    if (studentId) query.set("studentId", studentId);
    return `/assignments/mine/teacher/classes/${classroom.id}/timeline?${query}`;
  }, [assignmentId, classroom.id, page, studentId]);
  const timeline = useResource<TimelinePage>(url, true, TIMELINE_SYNC_FALLBACK_MS);
  const items = timeline.data?.items ?? [];

  const changeAssignment = (value: string) => { setAssignmentId(value); setPage(0); };
  const changeStudent = (value: string) => { setStudentId(value); setPage(0); };

  return <section className="card" aria-label={`Timeline dạy và học ${classroom.name}`}>
    <div className="card-h" style={{ alignItems: "flex-start", gap: 12 }}>
      <div><h2 className="h2">Timeline quá trình dạy và học</h2>
        <p className="muted" style={{ margin: "6px 0 0", fontSize: 13 }}>Theo dõi từ lúc giao bài, học sinh thực hành, nộp bài đến khi chấm điểm.</p></div>
      <button type="button" className="btn btn-sm btn-ghost" disabled={timeline.refreshing} onClick={() => void timeline.refresh()}>
        {timeline.refreshing ? "Đang làm mới…" : "Làm mới"}
      </button>
    </div>
    <div className="toolbar" style={{ justifyContent: "flex-start", flexWrap: "wrap" }}>
      <label className="field" style={{ minWidth: 240, flex: "1 1 280px" }}><span>Bài tập</span>
        <select className="input" value={assignmentId} onChange={event => changeAssignment(event.target.value)}>
          <option value="">Tất cả bài tập</option>
          {assignments.map(item => <option key={item.id} value={item.id}>{item.title}</option>)}
        </select>
      </label>
      <label className="field" style={{ minWidth: 220, flex: "1 1 240px" }}><span>Học sinh</span>
        <select className="input" value={studentId} onChange={event => changeStudent(event.target.value)}>
          <option value="">Tất cả học sinh</option>
          {classroom.students.map(student => <option key={student.id} value={student.id}>{student.fullName}</option>)}
        </select>
      </label>
    </div>
    {timeline.loading && <p className="muted" style={{ padding: 20, margin: 0 }}>Đang tải timeline…</p>}
    {timeline.error && <div className="card-b" role="alert"><span className="badge b-danger">{timeline.error}</span></div>}
    {!timeline.loading && !timeline.error && items.length === 0 && <p className="muted" style={{ padding: 20, margin: 0 }}>Chưa có hoạt động phù hợp với bộ lọc.</p>}
    {!timeline.loading && !timeline.error && items.length > 0 && <ol className="rows" style={{ listStyle: "none", margin: 0, padding: 0 }}>
      {items.map(event => {
        const detail = eventDetail(event);
        return <li key={event.id} className="row" style={{ alignItems: "flex-start", gap: 14, padding: "14px 18px" }}>
          <time dateTime={event.occurredAt} className="muted" style={{ width: 128, flex: "0 0 128px", fontSize: 12 }}>
            {new Date(event.occurredAt).toLocaleString("vi-VN", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" })}
          </time>
          <span className="row-t" style={{ minWidth: 0, flex: 1 }}>
            <span style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
              <span className={`badge ${EVENT_TONES[event.action] ?? ""}`}>{EVENT_LABELS[event.action] ?? event.action}</span>
              <b>{event.studentName}</b>
            </span>
            <small style={{ marginTop: 5 }}>{event.assignmentTitle}{detail ? ` · ${detail}` : ""}</small>
            <small>Thực hiện bởi: {event.actorName}</small>
          </span>
        </li>;
      })}
    </ol>}
    {(timeline.data?.totalPages ?? 0) > 1 && <div className="pager">
      <span>{timeline.data?.totalElements.toLocaleString("vi-VN")} sự kiện</span>
      <span className="actions" style={{ gap: 8, alignItems: "center" }}>
        <button type="button" className="btn btn-sm" disabled={page === 0} onClick={() => setPage(value => value - 1)}>Trước</button>
        <span>Trang {page + 1} / {timeline.data?.totalPages}</span>
        <button type="button" className="btn btn-sm" disabled={page + 1 >= (timeline.data?.totalPages ?? 1)} onClick={() => setPage(value => value + 1)}>Sau</button>
      </span>
    </div>}
  </section>;
}
