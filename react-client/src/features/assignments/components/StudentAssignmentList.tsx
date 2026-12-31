import LoadFailed from "../../../shared/ui/LoadFailed";
import { ShimmerBar, ShimmerText } from "../../../shared/ui/Shimmer";
import { gradeText } from "../../../shared/lib/decimal";
import s from "./StudentAssignmentList.module.css";
import { PhysicsPoster } from "../../library/components/PhysicsPoster";
import { AssignmentCover } from "./AssignmentCover";
import { activityOf, dueDistance, dueMoment } from "../model/assignmentPresentation";
import RefreshButton from "../../../shared/ui/RefreshButton";
import { compareStudentWork, studentAssignmentState, studentAssignmentSummary } from "../model/studentAssignmentState";
import { missedDeadline } from "../model/assignmentDeadline";
import { activityLabels } from "../model/activityLabels";
import { useState } from "react";
import { Badge, Button, SegmentedControl, Select, TextField } from "@radix-ui/themes";
import { motion, useReducedMotion } from "motion/react";
import type { Assignment } from "../../../shared/types/physlive";
import { useAssignmentClock } from "../../../shared/hooks/useAssignmentClock";
import LearningIcon from "../../../shared/ui/LearningIcon";
import { matchesSearch } from "../../../shared/lib/searchText";

type AssignmentListProps = {
  assignments: Assignment[];
  loading: boolean;
  error: string;
  onRefresh: () => void;
  onSelect: (item: Assignment) => void;
};
type Filter = "todo" | "submitted" | "expired" | "all";
const PAGE_SIZES = [5, 10, 20, 50];
const needsWork = (item: Assignment, now: number) => studentAssignmentState(item, now).actionable;

export function AssignmentList({ assignments, loading, error, onRefresh, onSelect }: Readonly<AssignmentListProps>) {
  const [chosenFilter, setFilter] = useState<Filter | null>(null);
  const [search, setSearch] = useState("");
  const [classFilter, setClassFilter] = useState("");
  const reducedMotion = useReducedMotion();
  const now = useAssignmentClock();
  const pending = assignments.filter(item => needsWork(item, now)).length;
  // with nothing left to do the page opens on all the work instead of an empty tab
  const filter: Filter = chosenFilter ?? (pending || !assignments.length ? "todo" : "all");
  const classes = Array.from(new Map(assignments.filter(item => item.classId).map(item => [item.classId!, item.className || "Lớp học"])).entries());
  const keyword = search.trim();
  const matchesFilter = (item: Assignment) => {
    if (filter === "all") return true;
    if (filter === "todo") return needsWork(item, now);
    if (filter === "expired") return missedDeadline(item, now);
    return Boolean(item.submissionCompleted && !item.retryAllowed && !missedDeadline(item, now));
  };
  const visible = assignments.filter(item =>
    matchesFilter(item) &&
    (!classFilter || item.classId === classFilter) &&
    matchesSearch([item.title, item.className, item.libraryItemTitle].filter(Boolean).join(" "), keyword),
  ).sort((a, b) => compareStudentWork(a, b, now));
  const counts: Record<Filter, number> = { todo: pending, submitted: studentAssignmentSummary(assignments, now).submitted, expired: assignments.filter(item => missedDeadline(item, now)).length, all: assignments.length };
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const pageCount = Math.max(1, Math.ceil(visible.length / pageSize));
  const currentPage = Math.min(page, pageCount);
  const pageItems = visible.slice((currentPage - 1) * pageSize, currentPage * pageSize);
  const graded = assignments.filter(item => item.gradingStatus === "TEACHER_CONFIRMED" && item.submissionCompleted && !item.retryAllowed && item.score != null && Number.isFinite(item.score) && (item.maxScore ?? 10) > 0).sort((a,b) => Date.parse(a.completedAt || a.assignedAt) - Date.parse(b.completedAt || b.assignedAt));
  const average = graded.length ? graded.reduce((sum,item) => sum + item.score! / (item.maxScore ?? 10) * 10, 0) / graded.length : null;
  const datedSubmissions = assignments.filter(item => item.submissionCompleted && !item.retryAllowed && item.dueAt && item.completedAt && Number.isFinite(Date.parse(item.dueAt)) && Number.isFinite(Date.parse(item.completedAt)));
  const onTime = datedSubmissions.filter(item => Date.parse(item.completedAt!) <= Date.parse(item.dueAt!)).length;
  const upcoming = assignments.filter(item => needsWork(item,now) && item.dueAt && Date.parse(item.dueAt) > now && (!classFilter || item.classId === classFilter)).sort((a,b) => Date.parse(a.dueAt!) - Date.parse(b.dueAt!)).slice(0,4);
  const show = (value:string|number) => loading || error ? "—" : value;
  const hasSearch = Boolean(keyword || classFilter);
  let emptyTitle: string;
  if (assignments.length === 0) emptyTitle = "Chưa có bài tập được giao";
  else if (hasSearch) emptyTitle = "Không tìm thấy bài tập phù hợp";
  else if (filter === "todo") emptyTitle = "Không có bài tập cần làm";
  else if (filter === "expired") emptyTitle = "Không có bài tập bị quá hạn";
  else emptyTitle = "Chưa có bài tập đã nộp";
  let emptyDescription: string;
  if (assignments.length === 0) emptyDescription = "Bài tập của giáo viên sẽ xuất hiện tại đây.";
  else if (hasSearch) emptyDescription = "Thử đổi từ khóa hoặc bộ lọc lớp học.";
  else if (filter === "todo") emptyDescription = "Xem tất cả bài tập để theo dõi kết quả, điểm số và các bài đã hết hạn.";
  else emptyDescription = "Bài tập sau khi nộp sẽ xuất hiện trong mục này.";

  const renderScores = () => {
    if (loading) return Object.keys(activityLabels).map(type => <div className={s.scoreBar} key={type}>
      <div><ShimmerText width="9em" label="Đang tải điểm…" /><ShimmerText width="2em" /></div><ShimmerBar height={6} /><small><ShimmerText width="7em" /></small></div>);
    if (error) return <p className={s.empty}>Chưa tải được điểm.</p>;
    if (!graded.length) return <p className={s.empty}>Chưa có bài được chấm chính thức.</p>;
    return Object.entries(activityLabels).map(([type, label]) => {
      const items = graded.filter(item => activityOf(item) === type);
      if (!items.length) return null;
      const value = items.reduce((sum, item) => sum + item.score! / (item.maxScore ?? 10) * 10, 0) / items.length;
      return <div className={s.scoreBar} key={type}>
        <div><span>{label}</span><strong>{gradeText(value)}</strong></div>
        <div className={s.track}><span style={{ width: `${Math.max(0, Math.min(100, value * 10))}%` }} /></div>
        <small>{items.length} bài đã chấm</small>
      </div>;
    });
  };
  const renderDeadlines = () => {
    if (loading) return <p className={s.empty}><ShimmerText width="14em" label="Đang tải hạn nộp…" /></p>;
    if (error) return <p className={s.empty}>Chưa tải được hạn nộp.</p>;
    if (!upcoming.length) return <p className={s.empty}>Không có bài tập sắp đến hạn.</p>;
    return <ul className={s.deadlines}>{upcoming.map(item => {
      const due = new Date(item.dueAt!);
      return <li key={item.id}><button type="button" title={item.title} onClick={() => onSelect(item)}>
        <span className={s.day}><strong>{due.getDate()}</strong>Th{due.getMonth() + 1}</span>
        <span><strong>{item.title}</strong><small data-soon={Date.parse(item.dueAt!) - now <= 86_400_000 || undefined}>{dueDistance(item.dueAt, now)} · {due.toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit" })}</small></span>
      </button></li>;
    })}</ul>;
  };
  const renderList = () => {
    if (loading) return <ul className={s.rows} aria-busy="true" aria-label="Đang tải bài tập…">{[0, 1, 2].map(row => <li key={row} className={s.row} aria-hidden="true">
      <ShimmerBar height={118} /><div className={s.rowText}><ShimmerBar width="34%" height={20} /><ShimmerBar width="72%" height={16} /><ShimmerBar width="54%" /></div>
      <div className={s.rowEnd}><ShimmerBar width={96} height={32} /></div></li>)}</ul>;
    if (!error && visible.length === 0) return <div className={s.emptyList}>
      <span className={s.emptyPoster}><PhysicsPoster kind="general" /></span><h2>{emptyTitle}</h2><p>{emptyDescription}</p>
      {assignments.length > 0 && <Button type="button" variant="soft" onClick={() => { setFilter("all"); setSearch(""); setClassFilter(""); }}>Xem tất cả</Button>}
    </div>;
    return (!error || assignments.length > 0) && <ul className={s.rows}>{pageItems.map(item => {
      const missed = missedDeadline(item, now);
      const { label: status, color, action, actionable } = studentAssignmentState(item, now);
      const scored = (missed || item.score != null) && !item.retryAllowed;
      return <li key={item.id} className={s.row}>
        <span className={s.poster}><AssignmentCover item={item} /></span>
        <div className={s.rowText}>
          <div className={s.rowState}><Badge color={color} size="2">{status}</Badge>{actionable && item.dueAt && Date.parse(item.dueAt) > now && <span>{dueDistance(item.dueAt, now)}</span>}</div>
          <h2 title={item.title}>{item.title}</h2>
          <p>{[item.className, activityLabels[activityOf(item)], item.dueAt ? `Hạn ${dueMoment(item.dueAt)}` : "Không giới hạn thời gian"].filter(Boolean).join(" · ")}</p>
          {item.retryAllowed && item.returnReason && <details><summary>Lý do cần làm lại</summary><p>{item.returnReason}</p></details>}
          {item.feedback && <details><summary>Nhận xét của giáo viên</summary><p>{item.feedback}</p></details>}
        </div>
        <div className={s.rowEnd}>
          {scored && <p className={s.score}><strong>{gradeText(missed ? 0 : item.score)}</strong>/{gradeText(item.maxScore ?? 10)}{item.gradingStatus === "AI_GRADED" && <small>Tạm tính</small>}</p>}
          <Button type="button" size="2" variant={actionable ? "solid" : "soft"} onClick={() => onSelect(item)} aria-label={`${action}: ${item.title}`}>{action}<LearningIcon name="arrow" /></Button>
        </div>
      </li>;
    })}</ul>;
  };
  return <section className={s.page}>
    <header className={s.header}><h1>Bài tập được giao</h1>
      <dl className={s.facts} aria-label="Thống kê bài tập" data-skeleton={loading || undefined}>
        <div><dt>Điểm trung bình</dt><dd>{show(gradeText(average))}</dd></div>
        <div title={`${onTime} trên ${datedSubmissions.length} bài đã nộp có hạn nộp`}><dt>Nộp đúng hạn</dt><dd>{show(datedSubmissions.length ? `${Math.round(onTime / datedSubmissions.length * 100)}%` : "—")}</dd></div>
        <div><dt>Cần làm lại</dt><dd>{show(assignments.filter(item => item.retryAllowed && needsWork(item, now)).length)}</dd></div>
      </dl>
    </header>
    <div className={s.layout}>
      <motion.section className={s.main} aria-label="Bài tập được giao" initial={reducedMotion ? false : { opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: .18 }}>
        <div className={s.toolbar}>
          <SegmentedControl.Root value={filter} onValueChange={value => { setFilter(value as Filter); setPage(1); }} size="3" aria-label="Trạng thái bài tập">{([["todo", "Cần làm"], ["submitted", "Đã nộp"], ["expired", "Quá hạn"], ["all", "Tất cả"]] as const).map(([value, label]) => <SegmentedControl.Item key={value} value={value}>{label}<span className={s.count}>{loading || (error && !assignments.length) ? "–" : counts[value]}</span></SegmentedControl.Item>)}</SegmentedControl.Root>
          <div className={s.search}>
            <TextField.Root type="search" maxLength={160} size="3" aria-label="Tìm bài tập" placeholder="Tìm bài tập, lớp học…" value={search} onChange={event => { setSearch(event.target.value); setPage(1); }}><TextField.Slot><LearningIcon name="search" /></TextField.Slot></TextField.Root>
            {classes.length > 0 && <Select.Root size="3" value={classFilter || "all"} onValueChange={value => { setClassFilter(value === "all" ? "" : value); setPage(1); }}><Select.Trigger aria-label="Lọc theo lớp học" /><Select.Content><Select.Item value="all">Tất cả lớp</Select.Item>{classes.map(([id, label]) => <Select.Item key={id} value={id}>{label}</Select.Item>)}</Select.Content></Select.Root>}
            <RefreshButton disabled={loading} onClick={onRefresh} />
          </div>
        </div>
        {error && !assignments.length ? <LoadFailed parts={[{ data: undefined, error, refreshing: loading, refresh: onRefresh }]} /> : renderList()}
        {!loading && !error && visible.length > PAGE_SIZES[0] && <footer className={s.pagination}><span>{(currentPage - 1) * pageSize + 1}–{Math.min(currentPage * pageSize, visible.length)} trên {visible.length} bài tập</span><div><label>Mỗi trang <select value={pageSize} onChange={event => { setPageSize(Number(event.target.value)); setPage(1); }}>{PAGE_SIZES.map(size => <option key={size} value={size}>{size}</option>)}</select></label><Button variant="soft" size="2" disabled={currentPage === 1} onClick={() => setPage(currentPage - 1)}>Trước</Button><span>{currentPage}/{pageCount}</span><Button variant="soft" size="2" disabled={currentPage === pageCount} onClick={() => setPage(currentPage + 1)}>Sau</Button></div></footer>}
      </motion.section>
      <aside className={s.aside}>
        <section className={s.sideCard}><h2>Hạn nộp sắp tới</h2>{renderDeadlines()}</section>
        <section className={s.sideCard}><h2>Điểm theo hình thức bài</h2><p className={s.hint}>Trung bình điểm đã xác nhận, thang 10</p>{renderScores()}</section>
      </aside>
    </div>
  </section>;
}
