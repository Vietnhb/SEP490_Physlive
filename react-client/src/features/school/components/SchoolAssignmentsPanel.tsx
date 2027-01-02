import { Fragment, useState } from "react";
import { Button, TextField } from "@radix-ui/themes";
import type { ExportFormat } from "../../../shared/lib/spreadsheet";
import { apiMessage } from "../../../shared/lib/apiError";
import { matchesSearch } from "../../../shared/lib/searchText";
import ExportMenu from "../../../shared/ui/ExportMenu";
import Figures from "../../../shared/ui/Figures";
import LearningIcon from "../../../shared/ui/LearningIcon";
import { TableLoadingSkeleton } from "../../../shared/ui/LoadingSkeleton";
import { ErrorNotice } from "../../../shared/ui/ManagementUI";
import { ShimmerChart } from "../../../shared/ui/Shimmer";
import { downloadSchoolAssignments, type AssignmentTotals, type SchoolAssignmentReport } from "../api/schoolApi";
import SchoolAssignmentLessonsDialog, { type LessonScope } from "./SchoolAssignmentLessonsDialog";
import s from "./SchoolAssignmentsPanel.module.css";

const PAGE_SIZE = 10;
const number = (value: number) => value.toLocaleString("vi-VN", { maximumFractionDigits: 1 });
/** A count that says nothing where nothing was given. */
const count = (value: number, given: number) => given ? number(value) : "—";
const shortDay = (iso: string) => Number(iso.slice(8, 10)) + "/" + Number(iso.slice(5, 7));
const spanLabel = (span: { from: string; to: string }, yearly: boolean) => {
  if (yearly) return "T" + Number(span.from.slice(5, 7));
  return span.from === span.to ? shortDay(span.from) : Number(span.from.slice(8, 10)) + "–" + shortDay(span.to);
};

/** How much was given in each week of the month or month of the year, and the share handed in. */
function Timeline({ spans, yearly }: Readonly<{ spans: SchoolAssignmentReport["timeline"]; yearly: boolean }>) {
  const most = Math.max(1, ...spans.map(span => span.totals.assignments));
  const rate = (totals: AssignmentTotals) => totals.submissionRate == null ? "" : number(totals.submissionRate) + "% nộp";
  return <figure className={s.timeline} role="img" /* NOSONAR: figure drawn from data, an <img> cannot hold it */ aria-label={spans.map(span => `${spanLabel(span, yearly)}: ${number(span.totals.assignments)} bài ${rate(span.totals)}`).join("; ")}>
    {spans.map(span => <div key={span.from}>
      <b>{span.totals.assignments ? number(span.totals.assignments) : ""}</b>
      <span className={s.column}><i style={{ height: span.totals.assignments / most * 100 + "%" }} /></span>
      <span>{spanLabel(span, yearly)}</span><small>{rate(span.totals)}</small>
    </div>)}
  </figure>;
}

const columnsOf = (head: string) => [head, "Bài đã giao", "Lượt nộp", "Nộp trễ", "Chờ chấm", "Điểm TB"];

type Group = { key: string | number; name: string; note?: string; totals: AssignmentTotals; scope: LessonScope; rooms?: SchoolAssignmentReport["classes"] };

/** The same counts for each class or each teacher, most given first; a row with assignments opens them, a teacher's class opens what that class was given. */
function GroupTable({ title, head, groups, onOpen }: Readonly<{ title: string; head: string; groups: Group[]; onOpen: (scope: LessonScope) => void }>) {
  const [wanted, setWanted] = useState(0);
  const [query, setQuery] = useState("");
  const searchable = groups.length > PAGE_SIZE;
  const sorted = groups.filter(group => !searchable || matchesSearch([group.name, group.note, ...(group.rooms ?? []).map(room => room.name)].join(" "), query)).sort((a, b) => b.totals.assignments - a.totals.assignments || a.name.localeCompare(b.name, "vi", { numeric: true }));
  const pages = Math.max(1, Math.ceil(sorted.length / PAGE_SIZE));
  // another period, or a search, may leave fewer pages than the one being read
  const page = Math.min(wanted, pages - 1);
  if (!groups.length) return null;
  return <section className={s.group}>
    <div className={s.groupHead}><h3>{title}</h3>
      {searchable && <TextField.Root type="search" size="2" maxLength={100} value={query} aria-label={"Tìm " + title.toLocaleLowerCase("vi")} placeholder={head === "Lớp" ? "Tìm lớp…" : "Tìm giáo viên hoặc lớp…"} onChange={event => { setQuery(event.target.value); setWanted(0); }}><TextField.Slot><LearningIcon name="search" /></TextField.Slot></TextField.Root>}</div>
    <div className={s.scroll}><table className={s.table}>
      <thead><tr>{columnsOf(head).map(header => <th key={header} scope="col">{header}</th>)}</tr></thead>
      <tbody>{sorted.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE).map(({ key, name, note, totals, scope, rooms }) => <Fragment key={key}><tr className={rooms?.length ? s.withRooms : undefined}>
        <th scope="row">{totals.assignments ? <button type="button" onClick={() => onOpen(scope)}>{name}</button> : name}{note && <small>{note}</small>}</th>
        <td>{totals.assignments ? number(totals.assignments) : <span className={s.none}>Chưa giao</span>}</td>
        <td>{totals.recipients ? <span className={s.handed}><span>{number(totals.submitted)} / {number(totals.recipients)}</span><span className={s.track}><i style={{ width: (totals.submissionRate ?? 0) + "%" }} /></span><span>{number(totals.submissionRate ?? 0)}%</span></span> : "—"}</td>
        <td>{count(totals.late, totals.assignments)}</td><td>{count(totals.awaitingGrade, totals.assignments)}</td><td>{totals.average10 == null ? "—" : number(totals.average10)}</td>
      </tr>
      {rooms && rooms.length > 0 && <tr><td colSpan={6}><div className={s.rooms}>{rooms.map(room => {
          const label = room.name + (rooms.some(other => other.name === room.name && other.id !== room.id) ? " · " + room.schoolYear : "");
          return room.totals.assignments
            ? <button type="button" key={room.id} title={`${number(room.totals.assignments)} bài đã giao · ${room.schoolYear}`} onClick={() => onOpen({ ...scope, classId: room.id, title: `${name} · Lớp ${label}` })}>{label}</button>
            : <span key={room.id} title={"Chưa giao bài · " + room.schoolYear}>{label}</span>;
      })}</div></td></tr>}</Fragment>)}</tbody>
    </table></div>
    {!sorted.length && <p className={s.empty}>Không tìm thấy “{query.trim()}”.</p>}
    {pages > 1 && <div className={s.paging}><Button size="1" variant="soft" color="gray" disabled={page === 0} onClick={() => setWanted(page - 1)}>Trước</Button><span>Trang {page + 1}/{pages}</span><Button size="1" variant="soft" color="gray" disabled={page + 1 >= pages} onClick={() => setWanted(page + 1)}>Sau</Button></div>}
  </section>;
}

/** What the school's classes were given in the chosen period: when, to which class, by which teacher, and how it was handed in. */
export default function SchoolAssignmentsPanel({ schoolId, period, periodQuery, yearly, report, loading, error, onRetry, teachers }: Readonly<{
  schoolId: string; period: string; periodQuery: string; yearly: boolean; report?: SchoolAssignmentReport; loading: boolean; error?: string; onRetry: () => void; teachers: number;
}>) {
  const [scope, setScope] = useState<LessonScope | null>(null);
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState("");
  const totals = report?.totals;
  const waiting = loading && !report;
  const years = new Set(report?.classes.map(item => item.schoolYear));
  const save = async (format: ExportFormat) => {
    setExporting(true); setExportError("");
    try { await downloadSchoolAssignments(schoolId, periodQuery, format); }
    catch (cause) { setExportError(apiMessage(cause, "Không thể xuất danh sách bài tập.")); }
    finally { setExporting(false); }
  };
  const details = () => {
    if (waiting) return <>
      <section><h3>{yearly ? "Bài giao theo tháng" : "Bài giao theo tuần"}</h3><ShimmerChart height={170} columns={yearly ? 12 : 5} label="Đang tải thống kê giao bài…" /></section>
      {["Lớp", "Giáo viên"].map(head => <section key={head}><h3>Theo {head.toLocaleLowerCase("vi")}</h3>
        <TableLoadingSkeleton headers={columnsOf(head)} rows={3} widths={head === "Lớp" ? [8.5, 14, 42.9, 10.4, 12.9, 11.3] : [19.6, 12.3, 37.7, 9.2, 11.3, 9.9]} head={42} pad={12} rowHeight={50} phone={{ width: 0, rowHeight: head === "Lớp" ? 64 : 90, head: 79, widths: head === "Lớp" ? [15.5, 16.9, 21.8, 13.4, 16.7, 15.7] : [19.1, 15.8, 21.6, 12.7, 15.8, 15] }} label="Đang tải thống kê giao bài…" /></section>)}
    </>;
    if (!report || !totals?.assignments) return <p className={s.empty}>Chưa có bài nào được giao trong {period.toLocaleLowerCase("vi")}.</p>;
    return <>
      <section><h3>{yearly ? "Bài giao theo tháng" : "Bài giao theo tuần"}</h3><Timeline spans={report.timeline} yearly={yearly} /></section>
      <GroupTable title="Theo lớp" head="Lớp" onOpen={setScope} groups={report.classes.map(item => ({ key: item.id, name: item.name, note: years.size > 1 ? item.schoolYear : undefined, totals: item.totals, scope: { classId: item.id, title: "Lớp " + item.name } }))} />
      <GroupTable title="Theo giáo viên" head="Giáo viên" onOpen={setScope} groups={report.teacherList.map(item => ({ key: item.id, name: item.name || "Giáo viên", rooms: item.classList, totals: item.totals, scope: { teacherId: item.id, title: item.name || "Giáo viên" } }))} />
      {totals.missedDeadline > 0 && <p className={s.note}>Điểm trung bình tính cả {number(totals.missedDeadline)} lượt 0 điểm vì quá hạn không nộp.</p>}
    </>;
  };
  return <section className={s.panel} aria-labelledby="report-assignments">
    <header><div><h2 id="report-assignments">Giao bài tập</h2><p>{period} · tính theo ngày giao</p></div>
      <ExportMenu onSelect={format => void save(format)}><Button variant="soft" loading={exporting} disabled={exporting || !totals?.assignments}><LearningIcon name="download" />Xuất danh sách bài</Button></ExportMenu></header>
    {error && <ErrorNotice error={error} onRetry={onRetry} />}
    {exportError && <ErrorNotice error={exportError} />}
    {(!error || report) && <>
      <Figures label={"Giao bài tập " + period} loading={waiting} items={[
        { art: "paper", label: "Bài đã giao", value: totals?.assignments },
        { art: "teacher", label: "Giáo viên đã giao", value: report?.teachers, unit: report && report.teachers <= teachers ? "/ " + number(teachers) : undefined },
        { art: "handed", label: "Lượt nộp", value: totals?.submitted, unit: totals && "/ " + number(totals.recipients), note: totals?.submissionRate == null ? undefined : number(totals.submissionRate) + "%" },
        { art: "wait", label: "Chờ chấm", value: totals?.awaitingGrade, attention: Boolean(totals?.awaitingGrade) },
        { art: "score", label: "Điểm trung bình", value: totals?.average10 },
      ]} />
      <div className={s.details}>{details()}</div>
    </>}
    {scope && <SchoolAssignmentLessonsDialog schoolId={schoolId} period={period} periodQuery={periodQuery} scope={scope} onClose={() => setScope(null)} />}
  </section>;
}
