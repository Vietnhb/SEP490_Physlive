import { useState } from "react";
import { Badge, Button, Dialog } from "@radix-ui/themes";
import { useResource } from "../../../shared/hooks/operationsData";
import { TableLoadingSkeleton } from "../../../shared/ui/LoadingSkeleton";
import { ErrorNotice } from "../../../shared/ui/ManagementUI";
import modal from "../../../shared/ui/ModalScroll.module.css";
import type { SchoolAssignmentLessons } from "../api/schoolApi";
import s from "./SchoolAssignmentsPanel.module.css";
import { dayText } from "../../../shared/lib/dateText";

/** One class's assignments, one teacher's, or what one teacher gave one class. */
export type LessonScope = { title: string; classId?: string; teacherId?: number };

const HEADERS = ["Bài tập", "Ngày giao", "Hạn nộp", "Lượt nộp", "Nộp trễ", "Chờ chấm", "Điểm TB"];
const number = (value: number) => value.toLocaleString("vi-VN", { maximumFractionDigits: 1 });
const day = (value: string | null) => value ? dayText(value) : "—";

export default function SchoolAssignmentLessonsDialog({ schoolId, period, periodQuery, scope, onClose }: Readonly<{ schoolId: string; period: string; periodQuery: string; scope: LessonScope; onClose: () => void }>) {
  const [page, setPage] = useState(0);
  const who = [scope.classId && "classId=" + scope.classId, scope.teacherId && "teacherId=" + scope.teacherId].filter(Boolean).join("&");
  const lessons = useResource<SchoolAssignmentLessons>(`/schools/${schoolId}/reports/assignments/lessons${periodQuery}&${who}&page=${page}`);
  const pages = lessons.data?.totalPages ?? 1;
  const table = () => {
    if (lessons.error) return <ErrorNotice error={lessons.error} onRetry={() => void lessons.refresh()} />;
    if (!lessons.data) return <TableLoadingSkeleton headers={HEADERS} rows={5} label="Đang tải bài tập…" />;
    return <div className={s.scroll}><table className={`${s.table} ${s.lessons}`}>
      <thead><tr>{HEADERS.map(header => <th key={header} scope="col">{header}</th>)}</tr></thead>
      <tbody>{lessons.data.items.map(({ className, row }) => <tr key={row.id}>
        <th scope="row">{row.title}<small>{!scope.teacherId && row.assignedBy}{!scope.classId && "Lớp " + className} <Badge color={row.status === "ACTIVE" ? "green" : "gray"}>{row.status === "ACTIVE" ? "Đang mở" : "Đã đóng"}</Badge></small></th>
        <td>{day(row.assignedAt)}</td><td>{day(row.dueAt)}</td><td>{number(row.submitted)} / {number(row.recipients)}</td>
        <td>{number(row.late)}</td><td>{number(row.awaitingGrade)}</td><td>{row.average10 == null ? "—" : number(row.average10)}</td>
      </tr>)}</tbody>
    </table></div>;
  };
  return <Dialog.Root open onOpenChange={open => { if (!open) onClose(); }}>
    <Dialog.Content className={modal.dialog} maxWidth="980px"><div className={modal.body}>
      <Dialog.Title mb="1">{scope.title}</Dialog.Title><Dialog.Description size="2" color="gray" mb="4">Bài đã giao · {period}</Dialog.Description>
      {table()}
      <div className={s.paging}>{pages > 1 && <><Button size="2" variant="soft" color="gray" disabled={page === 0} onClick={() => setPage(page - 1)}>Trước</Button><span>Trang {page + 1}/{pages}</span><Button size="2" variant="soft" color="gray" disabled={page + 1 >= pages} onClick={() => setPage(page + 1)}>Sau</Button></>}
        <Dialog.Close><Button size="2" variant="soft">Đóng</Button></Dialog.Close></div>
    </div></Dialog.Content>
  </Dialog.Root>;
}
