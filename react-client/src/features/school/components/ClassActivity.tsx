import { useState } from "react";
import { useResource } from "../../../shared/hooks/operationsData";
import Figures from "../../../shared/ui/Figures";
import { ErrorNotice } from "../../../shared/ui/ManagementUI";
import { ShimmerRows } from "../../../shared/ui/Shimmer";
import type { SchoolAssignmentLessons, SchoolAssignmentReport } from "../api/schoolApi";
import SchoolAssignmentLessonsDialog from "./SchoolAssignmentLessonsDialog";
import s from "./ClassActivity.module.css";

const SHOWN = 5;
const number = (value: number) => value.toLocaleString("vi-VN", { maximumFractionDigits: 1 });
const day = (value: string) => new Date(value).toLocaleDateString("vi-VN", { day: "2-digit", month: "2-digit", year: "numeric" });
const thisYear = () => {
  const year = new Date().getFullYear();
  return { label: "Năm " + year, query: `?year=${year}` };
};

/** How the class is doing this year: its size, what it was given, what came back and how it scored. */
export function ClassFigures({ schoolId, classId, students }: Readonly<{ schoolId: string; classId: string; students?: number }>) {
  const { label, query } = thisYear();
  const report = useResource<SchoolAssignmentReport>(`/schools/${schoolId}/reports/assignments${query}`);
  const totals = report.data?.classes.find(item => item.id === classId)?.totals;
  const given = totals?.assignments ?? (report.data ? 0 : undefined);
  return <Figures label={"Số liệu của lớp, " + label.toLocaleLowerCase("vi")} loading={students === undefined || report.loading} items={[
    { art: "students", label: "Học sinh", value: students },
    { art: "paper", label: "Bài đã giao " + label.toLocaleLowerCase("vi"), value: given },
    { art: "handed", label: "Lượt nộp", value: given ? totals?.submitted : undefined, unit: given && totals ? "/ " + number(totals.recipients) : undefined },
    { art: "score", label: "Điểm trung bình", value: totals?.average10 },
  ]} />;
}

/** The latest assignments of the class, each with the share handed in; the rest open in a window. */
export function RecentLessons({ schoolId, classId, className }: Readonly<{ schoolId: string; classId: string; className: string }>) {
  const { label, query } = thisYear();
  const [all, setAll] = useState(false);
  const lessons = useResource<SchoolAssignmentLessons>(`/schools/${schoolId}/reports/assignments/lessons${query}&classId=${classId}&page=0`);
  const items = lessons.data?.items ?? [];
  const list = () => {
    if (lessons.error) return <ErrorNotice error={lessons.error} onRetry={() => void lessons.refresh()} />;
    if (!lessons.data) return <ShimmerRows rows={SHOWN} rowHeight={67} label="Đang tải bài đã giao…" />;
    if (!items.length) return <p className={s.empty}>Chưa có bài nào được giao trong năm nay.</p>;
    return <ul className={s.lessons}>{items.slice(0, SHOWN).map(({ row }) => <li key={row.id}>
      <span className={s.title} title={row.title}>{row.title}</span>
      <span className={s.track} aria-hidden="true"><i style={{ width: `${row.recipients ? row.submitted / row.recipients * 100 : 0}%` }} /></span>
      <small><span>{day(row.assignedAt)}</span><span>{number(row.submitted)} / {number(row.recipients)} đã nộp</span></small>
    </li>)}</ul>;
  };
  return <section className={s.card} aria-labelledby="class-lessons">
    <header><h2 id="class-lessons">Bài giao gần đây</h2>{items.length > SHOWN && <button type="button" onClick={() => setAll(true)}>Tất cả</button>}</header>
    {list()}
    {all && <SchoolAssignmentLessonsDialog schoolId={schoolId} period={label} periodQuery={query} scope={{ classId, title: "Lớp " + className }} onClose={() => setAll(false)} />}
  </section>;
}
