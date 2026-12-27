import { usePlanEnded } from "../../../shared/hooks/useSchoolPlan";
import { schoolYearChoices } from "../../../shared/lib/schoolYear";
import { failedLoads } from "../../../shared/hooks/failedLoad";
import LoadFailed from "../../../shared/ui/LoadFailed";
import { useResource } from "../../../shared/hooks/operationsData";
import { useEffect, useMemo, useState, type FormEvent } from "react";
import { AlertDialog, Badge, Button, Popover, Select, TextField } from "@radix-ui/themes";
import { CheckIcon, ChevronDownIcon, MagnifyingGlassIcon } from "@radix-ui/react-icons";
import { Link, useParams, useSearchParams } from "react-router-dom";
import {
  assignClassTeacher,
  replaceClassTeacher,
  downloadSchoolClassStudentsCsv,
  enrollClassStudent,
  removeClassStudent,
  removeClassTeacher,
  transferClassStudent,
  updateSchoolClass,
} from "../api/schoolApi";
import type { SchoolClassDetail, SchoolClassRequest, SchoolClassSummary } from "../types";
import type { User } from "../../../shared/auth/types";
import { useSessionStore } from "../../../shared/auth/sessionStore";
import { apiMessage } from "../../../shared/lib/apiError";
import { usePageBreadcrumb } from "../../../shared/layout/PageBreadcrumbContext";
import { ClassFigures, RecentLessons } from "../components/ClassActivity";
import LearningIcon from "../../../shared/ui/LearningIcon";
import { byGivenName, initialsOf } from "../../../shared/lib/personName";
import PageArt from "../../../shared/ui/PageArt";
import { ShimmerBar, ShimmerRows, ShimmerText } from "../../../shared/ui/Shimmer";
import SchoolClassGrades from "../components/SchoolClassGrades";
import { Pagination } from "../components/SchoolClasses";
import { NoticeToast } from "../../../shared/ui/NoticeToast";
import SchoolAccountProfileDialog from "../../account/components/SchoolAccountProfileDialog";
import layout from "./SchoolClassDetailPage.module.css";
import type { ExportFormat } from "../../../shared/lib/spreadsheet";
import ExportMenu from "../../../shared/ui/ExportMenu";

type Member = { id: number; fullName: string; email: string; avatarUrl?: string | null };
/** A teacher or student of the class; opens their profile. */
function Person({ member, role, onOpen }: Readonly<{ member: Member; role: "teacher" | "student"; onOpen: () => void }>) {
  return <button type="button" className={layout.person} title={"Xem hồ sơ " + member.fullName} onClick={onOpen}>
    <span className={layout.avatar} data-role={role} aria-hidden="true">{member.avatarUrl ? <img src={member.avatarUrl} alt="" /> : initialsOf(member.fullName)}</span>
    <span className={layout.who}><strong>{member.fullName}</strong><small>{member.email}</small></span>
  </button>;
}

const PAGE_SIZES = [20, 30, 50];
type Option = { value: string; label: string };
type Feedback = { type: "success" | "error"; message: string };
const searchable = (value: string) => value.normalize("NFD").replaceAll(/[\u0300-\u036f]/g, "").toLocaleLowerCase("vi");

function AccountPicker({ value, disabled, label, placeholder, emptyLabel, options, onValueChange }: Readonly<{ value?: string; disabled?: boolean; label: string; placeholder: string; emptyLabel: string; options: Option[]; onValueChange: (value: string) => void }>) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const selected = options.find(option => option.value === value);
  const needle = searchable(query.trim());
  const filtered = needle ? options.filter(option => searchable(option.label).includes(needle)) : options;
  return <Popover.Root open={open} onOpenChange={next => { setOpen(next); if (!next) setQuery(""); }}>
    <Popover.Trigger><Button type="button" variant="surface" color="gray" className="admin-search-picker-trigger" disabled={disabled} aria-label={label} aria-expanded={open}><span>{selected?.label ?? placeholder}</span><ChevronDownIcon /></Button></Popover.Trigger>
    <Popover.Content className="admin-search-picker-content" align="start" sideOffset={6} collisionPadding={16}>
      <TextField.Root autoFocus type="search" maxLength={160} value={query} onChange={event => setQuery(event.target.value)} placeholder="Tìm theo tên hoặc email…" aria-label={`Tìm trong ${label.toLocaleLowerCase("vi")}`}><TextField.Slot><MagnifyingGlassIcon /></TextField.Slot></TextField.Root>
      <div className="admin-search-picker-options" role="listbox" /* NOSONAR: filterable picker whose options are buttons with name and email, <select> cannot render them */ aria-label={label}>{filtered.length === 0 ? <p>{emptyLabel}</p> : filtered.map(option => <button type="button" role="option" aria-selected={option.value === value} key={option.value} onClick={() => { onValueChange(option.value); setOpen(false); setQuery(""); }}><span>{option.label}</span>{option.value === value && <CheckIcon />}</button>)}</div>
      <small>{filtered.length}/{options.length} tài khoản</small>
    </Popover.Content>
  </Popover.Root>;
}

export default function SchoolClassDetailPage() {
  const planEnded = usePlanEnded();
  const { classId } = useParams();
  const [searchParams, setSearchParams] = useSearchParams();
  const editRequested = searchParams.get("mode") === "edit";
  const gradeMode = searchParams.get("view") === "grades";
  const schoolId = useSessionStore(state => state.user?.schoolId);
  const setPageBreadcrumb = usePageBreadcrumb();
  const [teacherId, setTeacherId] = useState("");
  const [replacement, setReplacement] = useState<{ teacherId: number; teacherName: string; previousId: number; previousName: string } | null>(null);
  const [profileId, setProfileId] = useState<number | null>(null);
  const [studentId, setStudentId] = useState("");
  const [studentQuery, setStudentQuery] = useState("");
  const [studentPageSize, setStudentPageSize] = useState(PAGE_SIZES[0]);
  const [studentPage, setStudentPage] = useState(1);
  const [busy, setBusy] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [actionError, setActionError] = useState("");
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const [transferTarget, setTransferTarget] = useState<{ studentId: number; studentName: string; classId: string; className: string } | null>(null);
  const [removeTarget, setRemoveTarget] = useState<{ kind: "teacher" | "student"; id: number; name: string } | null>(null);

  const base = "/schools/" + schoolId + "/classes";
  const detailResource = useResource<SchoolClassDetail>(base + "/" + classId, Boolean(schoolId && classId));
  const classesResource = useResource<SchoolClassSummary[]>(base + "?includeInactive=false", Boolean(schoolId && editRequested));
  const usersResource = useResource<User[]>("/schools/" + schoolId + "/users", Boolean(schoolId && editRequested));
  const detail = detailResource.data ?? null;
  const editMode = editRequested && detail?.active !== false;
  const classes = classesResource.data ?? [];
  const users = useMemo(() => usersResource.data ?? [], [usersResource.data]);
  const loading = detailResource.loading || (editMode && (classesResource.loading || usersResource.loading));
  const error = actionError || detailResource.error || (editMode && (classesResource.error || usersResource.error)) || "";
  const [draft, setDraft] = useState<{ key: string; value: SchoolClassRequest } | null>(null);
  const formKey = schoolId + "/" + classId;
  let form: SchoolClassRequest | null;
  if (draft?.key === formKey) form = draft.value;
  else if (detail) form = { name: detail.name, gradeLevel: detail.gradeLevel, schoolYear: detail.schoolYear, subject: detail.subject ?? "" };
  else form = null;
  const setForm = (value: SchoolClassRequest) => setDraft({ key: formKey, value });
  const load = () => { setActionError(""); return Promise.all([detailResource.refresh(), ...(editMode ? [classesResource.refresh(), usersResource.refresh()] : [])]); };

  useEffect(() => {
    if (detail?.name) setPageBreadcrumb(gradeMode ? `${detail.name} · Bảng điểm` : detail.name);
    return () => setPageBreadcrumb();
  }, [detail?.name, gradeMode, setPageBreadcrumb]);

  useEffect(() => {
    if (!feedback) return;
    const timer = globalThis.setTimeout(() => setFeedback(null), 3500);
    return () => globalThis.clearTimeout(timer);
  }, [feedback]);

  const teachers = useMemo(() => users.filter(item => item.role === "STAFF" && item.active !== false), [users]);
  const students = useMemo(() => users.filter(item => item.role === "STUDENT" && item.active !== false), [users]);
  const filteredStudents = (detail?.students ?? []).filter(student => searchable(student.fullName + " " + student.email).includes(searchable(studentQuery.trim()))).sort(byGivenName);
  const pageCount = Math.max(1, Math.ceil(filteredStudents.length / studentPageSize));
  const currentPage = Math.min(studentPage, pageCount);
  const pageStart = (currentPage - 1) * studentPageSize;
  const visibleStudents = filteredStudents.slice(pageStart, pageStart + studentPageSize);

  const runAction = async (work: () => Promise<unknown>, successMessage: string) => {
    if (busy) return;
    setBusy(true);
    setActionError("");
    setFeedback(null);
    try {
      await work();
      await load();
      setFeedback({ type: "success", message: successMessage });
    } catch (err) {
      const message = apiMessage(err, "Không thể cập nhật lớp học.");
      setActionError(message);
      setFeedback({ type: "error", message });
    } finally {
      setBusy(false);
    }
  };

  const saveClass = (event: FormEvent) => {
    event.preventDefault();
    if (!schoolId || !classId || !form) return;
    void runAction(() => updateSchoolClass(schoolId, classId, form), "Đã lưu thông tin lớp học.");
  };

  const exportStudents = async (format: ExportFormat) => {
    if (!schoolId || !detail || exporting || busy) return;
    setExporting(true); setFeedback(null);
    try {
      await downloadSchoolClassStudentsCsv(schoolId, detail.id, detail.name, detail.schoolYear, format);
      setFeedback({ type: "success", message: "Đã tải " + format.toUpperCase() + " toàn bộ danh sách học sinh của lớp." });
    } catch (cause) {
      setFeedback({ type: "error", message: apiMessage(cause, "Không thể xuất danh sách học sinh. Vui lòng thử lại.") });
    } finally { setExporting(false); }
  };

  /** A failed change is not carried over to another view. */
  const openTab = (params: Record<string, string>, options?: { replace: boolean }) => { setActionError(""); setSearchParams(params, options); };
  const changeMode = (editing: boolean) => openTab(editing ? { mode: "edit" } : {}, { replace: true });

  if (!schoolId || !classId) return null;

  /** Opens the confirmation for moving this student to the chosen class. */
  const askTransfer = (student: { id: number; fullName: string }, targetId: string) => {
    const target = classes.find(candidate => candidate.id === targetId);
    if (target) setTransferTarget({ studentId: student.id, studentName: student.fullName, classId: target.id, className: target.name });
  };
  const renderStudents = (classroom: SchoolClassDetail) => (
    <section className={layout.card} aria-labelledby="detail-students-heading">
      <div className={layout.toolbar}>
        <h2 id="detail-students-heading">{classroom.active === false ? "Học sinh từng học" : "Học sinh"}<span>{filteredStudents.length}</span></h2>
        <TextField.Root className={layout.search} type="search" maxLength={160} aria-label="Tìm học sinh trong lớp" placeholder="Tìm tên hoặc email…" value={studentQuery} onChange={event => { setStudentQuery(event.target.value); setStudentPage(1); }}><TextField.Slot><LearningIcon name="search" /></TextField.Slot></TextField.Root>
        <ExportMenu onSelect={format => void exportStudents(format)}><Button type="button" variant="soft" loading={exporting} disabled={busy || exporting || classroom.students.length === 0} title={classroom.students.length ? "Xuất toàn bộ học sinh của lớp, gồm cả các trang khác" : "Lớp chưa có học sinh để xuất"}><LearningIcon name="download" />Xuất danh sách</Button></ExportMenu>
      </div>
      {editMode && <div className={layout.addMember}><div className="admin-member-add"><AccountPicker value={studentId} disabled={busy} label="Chọn học sinh" placeholder="Chọn học sinh" emptyLabel="Không tìm thấy học sinh phù hợp." options={students.filter(user => !classroom.students.some(item => item.id === user.id)).map(user => ({ value: String(user.id), label: `${user.fullName} · ${user.email}` }))} onValueChange={setStudentId} /><Button variant="soft" color="cyan" disabled={!studentId || busy} onClick={() => void runAction(async () => { await enrollClassStudent(schoolId, classroom.id, Number(studentId)); setStudentId(""); }, "Đã thêm học sinh vào lớp.")}>Thêm vào lớp</Button></div></div>}
      {visibleStudents.length === 0
        ? <p className={layout.empty}>{classroom.students.length ? "Không tìm thấy học sinh phù hợp." : "Lớp chưa có học sinh."}</p>
        : <ul className={layout.people} data-edit={editMode || undefined}>{visibleStudents.map(item => <li key={item.id}>
          <Person member={item} role="student" onOpen={() => setProfileId(item.id)} />
          {editMode && <div className={layout.actions}><Select.Root disabled={busy} onValueChange={targetId => askTransfer(item, targetId)}><Select.Trigger className={layout.transfer} placeholder="Chuyển lớp…" aria-label={`Chuyển lớp cho ${item.fullName}`} /><Select.Content>{classes.filter(candidate => candidate.id !== classroom.id && candidate.schoolYear === classroom.schoolYear).map(candidate => <Select.Item key={candidate.id} value={candidate.id}>{candidate.name}</Select.Item>)}</Select.Content></Select.Root><Button variant="soft" color="red" disabled={busy} aria-label={`Gỡ ${item.fullName} khỏi lớp`} onClick={() => setRemoveTarget({ kind: "student", id: item.id, name: item.fullName })}>Gỡ</Button></div>}
        </li>)}</ul>}
      {filteredStudents.length > PAGE_SIZES[0] && <div className={layout.pager}><Pagination start={pageStart} pageSize={studentPageSize} total={filteredStudents.length} page={currentPage} pageCount={pageCount} onPageChange={setStudentPage} onPageSizeChange={value => { setStudentPageSize(value); setStudentPage(1); }} sizes={PAGE_SIZES} sizeLabel="Số học sinh mỗi trang" /></div>}
    </section>
  );

  const renderTeachers = (classroom: SchoolClassDetail) => (
    <section className={`${layout.card} ${layout.padded} ${layout.teacherCard}`} aria-labelledby="detail-teachers-heading">
      <h2 id="detail-teachers-heading">{classroom.active ? "Giáo viên phụ trách" : "Giáo viên từng phụ trách"}</h2>
      {classroom.active && classroom.teachers.length > 1 && <div className="admin-error-banner" role="alert">Lớp có nhiều giáo viên đang được phân công. Hãy gỡ các phân công dư để chỉ giữ lại một giáo viên.</div>}
      {classroom.teachers.length === 0
        ? <p className={layout.none}>Chưa phân công giáo viên.</p>
        : <ul className={layout.teachers}>{classroom.teachers.map((item, index) => <li key={item.id}>
          <Person member={item} role="teacher" onOpen={() => setProfileId(item.id)} />
          {!classroom.active && index === classroom.teachers.length - 1 && <Badge color="blue" variant="soft">Cuối cùng</Badge>}
          {editMode && <Button variant="soft" color="red" disabled={busy} aria-label={`Gỡ ${item.fullName} khỏi lớp`} onClick={() => setRemoveTarget({ kind: "teacher", id: item.id, name: item.fullName })}>Gỡ</Button>}
        </li>)}</ul>}
      {editMode && <div className="admin-member-add"><AccountPicker value={teacherId} disabled={busy || classroom.teachers.length > 1} label={classroom.teachers.length ? "Chọn giáo viên thay thế" : "Chọn giáo viên"} placeholder={classroom.teachers.length ? "Chọn giáo viên thay thế" : "Chọn giáo viên"} emptyLabel="Không tìm thấy giáo viên phù hợp." options={teachers.filter(user => !classroom.teachers.some(item => item.id === user.id)).map(user => ({ value: String(user.id), label: `${user.fullName} · ${user.email}` }))} onValueChange={setTeacherId} /><Button variant="soft" disabled={!teacherId || busy || classroom.teachers.length > 1} onClick={() => { if (classroom.teachers.length === 1) { const teacher = teachers.find(item => item.id === Number(teacherId)); if (teacher) { setActionError(""); setReplacement({ teacherId: teacher.id, teacherName: teacher.fullName, previousId: classroom.teachers[0].id, previousName: classroom.teachers[0].fullName }); } } else void runAction(async () => { await assignClassTeacher(schoolId, classroom.id, Number(teacherId)); setTeacherId(""); }, "Đã phân công giáo viên."); }}>{classroom.teachers.length ? "Thay giáo viên" : "Phân công"}</Button></div>}
    </section>
  );

  const renderHeader = () => (
    <header>
      <Link className={layout.back} to="/school/classes"><LearningIcon name="back" />Quản lý lớp học</Link>
      <div className={layout.classHeading}>
        <div>
          <h1>{detail ? detail.name : <ShimmerText width="4em" />}{detail && <Badge size="2" color={detail.active === false ? "gray" : "green"}>{detail.active === false ? "Đã kết thúc" : "Hoạt động"}</Badge>}</h1>
          <p>{detail ? `Khối ${detail.gradeLevel} · ${detail.schoolYear} · ${detail.subject || "Chưa cập nhật môn học"}` : <ShimmerText width="13em" />}</p>
        </div>
        <div className={layout.headerActions}>
          {!gradeMode && detail?.active !== false && <Button size="3" disabled={!detail || planEnded} variant={editMode ? "soft" : "solid"} onClick={() => changeMode(!editMode)}>{editMode ? "Xong" : <><LearningIcon name="edit" />Chỉnh sửa</>}</Button>}
          <PageArt name="classroom" />
        </div>
      </div>
      {!editMode && <ClassFigures schoolId={schoolId} classId={classId} students={detail?.students.length} />}
      <nav className={layout.tabs} aria-label="Nội dung lớp học"><button type="button" aria-current={gradeMode ? undefined : "page"} onClick={() => openTab({})}>Thành viên lớp</button><button type="button" aria-current={gradeMode ? "page" : undefined} onClick={() => openTab({ view: "grades" })}>Bảng điểm</button></nav>
    </header>
  );

  /** The same two columns, waiting. */
  const renderWaiting = () => <div className={layout.content}>
    <section className={layout.card}><div className={layout.toolbar}><h2>Học sinh</h2><span className={layout.search}><ShimmerBar width={280} height={32} className={layout.fill} /></span><ShimmerBar width={142} height={32} /></div>
      <ul className={layout.people} data-edit={editRequested || undefined}>{Array.from({ length: 20 }, (_, index) => <li key={index} className={layout.waiting}><ShimmerBar width={38} height={38} className={layout.round} /><span><ShimmerBar width={`${62 - index % 3 * 9}%`} height={13} /><ShimmerBar width="46%" height={10} /></span></li>)}</ul></section>
    <aside className={layout.aside}><section className={`${layout.card} ${layout.padded}`}><h2>Giáo viên phụ trách</h2><ShimmerRows rows={1} thumb={{ width: 38, height: 38 }} rowHeight={62} /></section>
      {!editRequested && <section className={`${layout.card} ${layout.padded}`}><h2>Bài giao gần đây</h2><ShimmerRows rows={5} rowHeight={67} /></section>}</aside>
  </div>;

  const failed = failedLoads(detailResource);
  if (failed.length) return <div className={"admin-content " + layout.page}><Link className={layout.back} to="/school/classes"><LearningIcon name="back" />Quản lý lớp học</Link><LoadFailed title="Lớp học" parts={failed} /></div>;
  return <div className={"admin-content " + layout.page}>
    {profileId !== null && <SchoolAccountProfileDialog schoolId={schoolId} userId={profileId} onClose={() => setProfileId(null)} />}
    {renderHeader()}
    {error && <div className="admin-error-banner" role="alert">{error}<Button variant="soft" color="red" onClick={() => void load()}>Tải lại</Button></div>}
    <NoticeToast message={feedback?.message ?? ""} tone={feedback?.type === "error" ? "error" : "success"} onDismiss={() => setFeedback(null)} />
    {loading && !gradeMode && renderWaiting()}
    {gradeMode && <SchoolClassGrades key={`${classId}:${detail?.active}`} schoolId={schoolId} classId={classId} embedded initialMembership={detail?.active === false ? "FORMER" : "CURRENT"} />}
    {!gradeMode && !loading && detail && <div className={layout.content}>
      {editMode && form && <form className={`${layout.card} ${layout.form}`} onSubmit={saveClass}>
        <label>Tên lớp<TextField.Root required maxLength={100} value={form.name} onChange={event => setForm({ ...form, name: event.target.value })} /></label>
        <label>Khối<Select.Root value={String(form.gradeLevel)} onValueChange={value => setForm({ ...form, gradeLevel: Number(value) })}><Select.Trigger /><Select.Content position="popper" side="bottom" align="start" sideOffset={6}>{[10, 11, 12].map(value => <Select.Item key={value} value={String(value)}>Khối {value}</Select.Item>)}</Select.Content></Select.Root></label>
        <label>Năm học<Select.Root value={form.schoolYear} onValueChange={value => setForm({ ...form, schoolYear: value })}><Select.Trigger /><Select.Content position="popper" side="bottom" align="start" sideOffset={6}>{schoolYearChoices(detail.schoolYear).map(value => <Select.Item key={value} value={value}>{value}</Select.Item>)}</Select.Content></Select.Root></label>
        <label>Môn học<TextField.Root maxLength={50} value={form.subject} onChange={event => setForm({ ...form, subject: event.target.value })} /></label>
        <Button type="submit" loading={busy} disabled={busy}>Lưu thông tin</Button>
      </form>}
      {renderStudents(detail)}
      <aside className={layout.aside}>
        {renderTeachers(detail)}
        {!editMode && <RecentLessons schoolId={schoolId} classId={classId} className={detail.name} />}
      </aside>
    </div>}
    <AlertDialog.Root open={!!replacement} onOpenChange={open => { if (!open && !busy) setReplacement(null); }}><AlertDialog.Content maxWidth="560px">
      <AlertDialog.Title>Thay giáo viên phụ trách</AlertDialog.Title>
      <AlertDialog.Description>Thay {replacement?.previousName} bằng {replacement?.teacherName} cho lớp {detail?.name}?</AlertDialog.Description>
      <ul><li>Bài thực hành, bài nộp, điểm và nhận xét của lớp được giữ nguyên.</li><li>Giáo viên mới tiếp nhận quyền quản lý và chấm bài, kể cả bài do giáo viên cũ giao.</li><li>Giáo viên cũ mất quyền truy cập dữ liệu riêng của lớp; thư viện cá nhân vẫn được giữ.</li></ul>
      {error && <p className="admin-error-banner" role="alert">{error}</p>}
      <div className="admin-form-actions"><AlertDialog.Cancel><Button variant="soft" color="gray" disabled={busy}>Hủy</Button></AlertDialog.Cancel><Button disabled={busy} loading={busy} onClick={() => { if (replacement) void runAction(async () => { await replaceClassTeacher(schoolId, classId, replacement.teacherId, replacement.previousId); setReplacement(null); setTeacherId(""); }, "Đã thay giáo viên. Dữ liệu lớp được giữ nguyên và quyền truy cập đã cập nhật."); }}>Xác nhận thay giáo viên</Button></div>
    </AlertDialog.Content></AlertDialog.Root>
    <AlertDialog.Root open={!!removeTarget} onOpenChange={open => { if (!open && !busy) setRemoveTarget(null); }}><AlertDialog.Content maxWidth="480px"><AlertDialog.Title>{removeTarget?.kind === "teacher" ? "Gỡ giáo viên khỏi lớp" : "Gỡ học sinh khỏi lớp"}</AlertDialog.Title><AlertDialog.Description>{removeTarget?.kind === "teacher" ? `Gỡ ${removeTarget?.name} khỏi lớp ${detail?.name ?? ""}? Lớp sẽ chưa có giáo viên phụ trách cho đến khi bạn phân công người khác.` : `Gỡ ${removeTarget?.name} khỏi lớp ${detail?.name ?? ""}? Học sinh sẽ không còn nhận bài tập mới của lớp này.`}</AlertDialog.Description><div style={{ display: "flex", justifyContent: "flex-end", gap: 12, marginTop: 24 }}><AlertDialog.Cancel><Button color="gray" variant="soft" disabled={busy}>Hủy</Button></AlertDialog.Cancel><Button color="red" loading={busy} disabled={busy} onClick={() => { const target = removeTarget; if (target && detail) void runAction(async () => { await (target.kind === "teacher" ? removeClassTeacher(schoolId, detail.id, target.id) : removeClassStudent(schoolId, detail.id, target.id)); setRemoveTarget(null); }, target.kind === "teacher" ? "Đã gỡ giáo viên khỏi lớp." : "Đã gỡ học sinh khỏi lớp."); }}>Gỡ khỏi lớp</Button></div></AlertDialog.Content></AlertDialog.Root>
    <AlertDialog.Root open={!!transferTarget} onOpenChange={open => { if (!open && !busy) setTransferTarget(null); }}><AlertDialog.Content maxWidth="520px"><AlertDialog.Title>Xác nhận chuyển lớp</AlertDialog.Title><AlertDialog.Description>Chuyển {transferTarget?.studentName} sang lớp {transferTarget?.className}? Điểm và bài nộp ở lớp cũ được giữ nguyên. Học sinh vẫn hoàn thành bài cũ và được bổ sung các bài của lớp mới còn mở, chưa quá hạn.</AlertDialog.Description><div style={{ display: "flex", justifyContent: "flex-end", gap: 12, marginTop: 24 }}><AlertDialog.Cancel><Button color="gray" variant="soft" disabled={busy}>Hủy</Button></AlertDialog.Cancel><Button loading={busy} disabled={busy} onClick={() => { if (transferTarget) void runAction(async () => { await transferClassStudent(schoolId, transferTarget.classId, transferTarget.studentId); setTransferTarget(null); }, "Đã chuyển lớp. Điểm cũ được giữ nguyên và bài tập lớp mới đã được cập nhật."); }}>Xác nhận chuyển</Button></div></AlertDialog.Content></AlertDialog.Root>
  </div>;
}
