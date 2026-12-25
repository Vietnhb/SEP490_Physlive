import { useState } from "react";
import { Button } from "@radix-ui/themes";
import Figures from "../../../shared/ui/Figures";
import { TableLoadingSkeleton } from "../../../shared/ui/LoadingSkeleton";
import { ErrorNotice } from "../../../shared/ui/ManagementUI";
import type { SchoolAssignmentReport } from "../api/schoolApi";
import s from "./SchoolAssignmentsPanel.module.css";

const PAGE_SIZE = 10;
const HEADERS = ["Lớp", "Bài đã giao", "Lượt nộp", "Nộp trễ", "Chờ chấm", "Điểm TB"];
const number = (value: number) => value.toLocaleString("vi-VN", { maximumFractionDigits: 1 });
/** A count that says nothing where the class was given nothing. */
const count = (value: number, given: number) => given ? number(value) : "—";

/** What the school's classes were given in the chosen period and how it was handed in; classes given the most come first. */
export default function SchoolAssignmentsPanel({ period, report, loading, error, onRetry, teachers }: Readonly<{
  period: string; report?: SchoolAssignmentReport; loading: boolean; error?: string; onRetry: () => void; teachers: number;
}>) {
  const [page, setPage] = useState(0);
  const totals = report?.totals;
  const given = totals?.assignments ?? 0;
  const classes = [...(report?.classes ?? [])].sort((a, b) => b.totals.assignments - a.totals.assignments || a.name.localeCompare(b.name, "vi", { numeric: true }));
  const pages = Math.max(1, Math.ceil(classes.length / PAGE_SIZE));
  const years = new Set(classes.map(item => item.schoolYear));
  const table = () => {
    if (loading && !report) return <TableLoadingSkeleton headers={HEADERS} rows={3} label="Đang tải thống kê giao bài…" />;
    if (!classes.length) return <p className={s.empty}>Trường chưa có lớp nào.</p>;
    return <div className={s.scroll}><table className={s.table}>
      <thead><tr>{HEADERS.map(header => <th key={header} scope="col">{header}</th>)}</tr></thead>
      <tbody>{classes.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE).map(({ id, name, schoolYear, totals: row }) => <tr key={id}>
        <th scope="row">{name}{years.size > 1 && <small>{schoolYear}</small>}</th>
        <td>{row.assignments ? number(row.assignments) : <span className={s.none}>Chưa giao</span>}</td>
        <td>{row.recipients ? <span className={s.handed}><span>{number(row.submitted)} / {number(row.recipients)}</span><span className={s.track}><i style={{ width: (row.submissionRate ?? 0) + "%" }} /></span><span>{number(row.submissionRate ?? 0)}%</span></span> : "—"}</td>
        <td>{count(row.late, row.assignments)}</td><td>{count(row.awaitingGrade, row.assignments)}</td><td>{row.average10 == null ? "—" : number(row.average10)}</td>
      </tr>)}</tbody>
    </table></div>;
  };
  return <section className={s.panel} aria-labelledby="report-assignments">
    <header><h2 id="report-assignments">Giao bài tập</h2><p>{period} · tính theo ngày giao</p></header>
    {error && <ErrorNotice error={error} onRetry={onRetry} />}
    {(!error || report) && <>
      <Figures label={"Giao bài tập " + period} loading={loading && !report} items={[
        { art: "paper", label: "Bài đã giao", value: totals?.assignments },
        { art: "teacher", label: "Giáo viên đã giao", value: report?.teachers, unit: report && report.teachers <= teachers ? "/ " + number(teachers) : undefined },
        { art: "handed", label: "Lượt nộp", value: totals?.submitted, unit: totals && "/ " + number(totals.recipients), note: totals?.submissionRate == null ? undefined : number(totals.submissionRate) + "%" },
        { art: "wait", label: "Chờ chấm", value: totals?.awaitingGrade, attention: Boolean(totals?.awaitingGrade) },
        { art: "score", label: "Điểm trung bình", value: totals?.average10 },
      ]} />
      {report && !given && <p className={s.empty}>Chưa có bài nào được giao trong {period.toLocaleLowerCase("vi")}.</p>}
      {(given > 0 || !report) && table()}
      {Boolean(totals?.missedDeadline) && <p className={s.note}>Điểm trung bình tính cả {number(totals!.missedDeadline)} lượt 0 điểm vì quá hạn không nộp.</p>}
      {given > 0 && pages > 1 && <div className={s.paging}><Button size="1" variant="soft" color="gray" disabled={page === 0} onClick={() => setPage(page - 1)}>Trước</Button><span>Trang {page + 1}/{pages}</span><Button size="1" variant="soft" color="gray" disabled={page + 1 >= pages} onClick={() => setPage(page + 1)}>Sau</Button></div>}
    </>}
  </section>;
}
