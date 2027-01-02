import { usePlanEnded } from "../../../shared/hooks/useSchoolPlan";
import { currentSchoolYear, schoolYearChoices } from "../../../shared/lib/schoolYear";
import { failedLoads } from "../../../shared/hooks/failedLoad";
import LoadFailed from "../../../shared/ui/LoadFailed";
import PageArt from "../../../shared/ui/PageArt";
import Figures from "../../../shared/ui/Figures";
import { ShimmerBars, ShimmerRows, ShimmerText } from "../../../shared/ui/Shimmer";
import RowActions from "../../../shared/ui/RowActions";
import { useResource } from "../../../shared/hooks/operationsData";
import { useDebouncedValue } from "../../../shared/hooks/useDebouncedValue";
import type { DataPage } from "../../../shared/api/page";
import { useRef, useState, type FormEvent } from "react";
import { AlertDialog, Badge, Button, Callout, Card, Dialog, Flex, Select, Table, TextField } from "@radix-ui/themes";
import { MagnifyingGlassIcon, PlusIcon, CheckCircledIcon } from "@radix-ui/react-icons";
import { motion, useReducedMotion } from "motion/react";
import { Link, useNavigate } from "react-router-dom";
import { archiveSchoolClass, createSchoolClass } from "../api/schoolApi";
import type { ClosingCheck, SchoolClassRequest, SchoolClassSummary } from "../types";
import { apiMessage } from "../../../shared/lib/apiError";
import { useSessionStore } from "../../../shared/auth/sessionStore";
import s from "./SchoolClasses.module.css";
import { ClassTableLoading } from "./SchoolLoading";
import { FormField } from "../../../shared/ui/ManagementUI";
import modal from "../../../shared/ui/ModalScroll.module.css";
import ClassPromotion from "./ClassPromotion";
import { NoticeToast } from "../../../shared/ui/NoticeToast";

type ClassStatistics = {
  activeClasses: number; unassignedClasses: number; averageSize: number;
  enrolledStudents: number; multiClassStudents: number;
  grades: { gradeLevel: number; classCount: number; averageSize: number }[];
  needsAttention: { id: string; name: string; gradeLevel: number; studentCount: number }[];
};
const number = (value: number) => value.toLocaleString("vi-VN", { maximumFractionDigits: 1 });

const blankClass = (): SchoolClassRequest => ({ name: "", gradeLevel: 10, schoolYear: currentSchoolYear(), subject: "Vật lý" });

export default function SchoolClasses() {
  const reducedMotion = useReducedMotion();
  const planEnded = usePlanEnded();
  const navigate = useNavigate();
  const schoolId = useSessionStore(state => state.user?.schoolId);
  const actorRole = useSessionStore(state => state.user?.role);
  const [query, setQuery] = useState("");
  const [grade, setGrade] = useState("ALL");
  const [schoolYear, setSchoolYear] = useState("ALL");
  const [status, setStatus] = useState("ACTIVE");
  const [classPage, setClassPage] = useState(1);
  const [classPageSize, setClassPageSize] = useState(10);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [statusTarget, setStatusTarget] = useState<SchoolClassSummary | null>(null);
  const [promotion, setPromotion] = useState<SchoolClassSummary | null>(null);
  const closing = useResource<ClosingCheck>(`/schools/${schoolId}/classes/${statusTarget?.id}/closing-check`, Boolean(statusTarget));
  const [showCreate, setShowCreate] = useState(false);
  const [form, setForm] = useState<SchoolClassRequest>(blankClass);
  const [formError, setFormError] = useState("");
  const [notice, setNotice] = useState("");
  const createLock = useRef(false);

  const submitClass = async (event: FormEvent) => {
    event.preventDefault();
    if (!schoolId || busy || createLock.current) return;
    createLock.current = true; setBusy(true); setFormError(""); setNotice("");
    try {
      const created = await createSchoolClass(schoolId, { ...form, name: form.name.trim(), schoolYear: form.schoolYear, subject: form.subject.trim() });
      load();
      setQuery(""); setGrade("ALL"); setSchoolYear("ALL"); setStatus("ACTIVE"); setClassPage(1);
      setShowCreate(false); setForm(blankClass());
      setNotice(`Đã tạo lớp ${created.name}. Bạn có thể chọn Sửa để phân công giáo viên và thêm học sinh.`);
    } catch (err) {
      setFormError(apiMessage(err, "Không thể tạo lớp học."));
    } finally {
      createLock.current = false; setBusy(false);
    }
  };

  const search = useDebouncedValue(query);
  const params = new URLSearchParams({ page: String(classPage - 1), size: String(classPageSize), query: search, year: schoolYear, status });
  if (grade !== "ALL") params.set("grade", grade);
  const resource = useResource<DataPage<SchoolClassSummary> & { years: string[] }>(`/schools/${schoolId}/classes/page?${params}`, Boolean(schoolId));
  const total = resource.data?.totalElements ?? 0;
  const years = resource.data?.years ?? [];
  const loading = resource.loading;
  const statistics = useResource<ClassStatistics>(`/schools/${schoolId}/classes/statistics`, Boolean(schoolId));
  const stats = statistics.data;
  const load = () => { void resource.refresh(); void statistics.refresh(); };
  const classPageCount = Math.max(1, resource.data?.totalPages ?? 1);
  const currentClassPage = resource.data ? resource.data.page + 1 : classPage;
  const classPageStart = (currentClassPage - 1) * classPageSize;
  const visibleClasses = resource.data?.items ?? [];

  const updateQuery = (value: string) => { setQuery(value); setClassPage(1); };
  const updateGrade = (value: string) => { setGrade(value); setClassPage(1); };
  const updateSchoolYear = (value: string) => { setSchoolYear(value); setClassPage(1); };

  const confirmStatusChange = async () => {
    if (!schoolId || !statusTarget || busy) return;
    const target = statusTarget;
    setStatusTarget(null);
    setBusy(true);
    setError(""); setNotice("");
    try {
      await archiveSchoolClass(schoolId, target.id);
      load();
      setNotice(`Đã kết thúc lớp ${target.name}. Lịch sử giáo viên, học sinh, bài tập và điểm vẫn được lưu.`);
    } catch (err) {
      setError(apiMessage(err, "Không thể kết thúc lớp học."));
    } finally {
      setBusy(false);
    }
  };

  if (!schoolId) return null;

  const renderLoading = () => {
    if (statistics.loading) return <ShimmerText width="12em" />;
    if (statistics.error) return "Chưa tải được số liệu.";
    if (stats?.activeClasses) return "Các lớp đang hoạt động đã có giáo viên phụ trách.";
    return "Chưa có lớp cần phân công.";
  };
  const closingNote = () => {
    if (closing.error) return closing.error;
    if (closing.loading || !closing.data) return "Đang kiểm tra bài tập…";
    if (closing.data.pending) return `Còn ${closing.data.pending} bài nộp chưa xác nhận điểm. Giáo viên cần chấm xong trước khi kết thúc lớp.`;
    if (closing.data.openWork) return `${closing.data.openWork} bài tập đang mở sẽ được đóng lại.`;
    return "Lớp không còn bài nào đang mở hoặc chờ chấm.";
  };
  const renderStatusDialog = () => {
    const mustWait = closing.loading || !!closing.error || !closing.data || closing.data.pending > 0;
    return <AlertDialog.Root open={statusTarget !== null} onOpenChange={open => { if (!open) setStatusTarget(null); }}><AlertDialog.Content maxWidth="480px">
      <AlertDialog.Title>Kết thúc lớp học?</AlertDialog.Title>
      <AlertDialog.Description size="2">Lớp “{statusTarget?.name}” sẽ chuyển sang chế độ lịch sử chỉ đọc và không mở lại được. Giáo viên, học sinh, bài tập, bài nộp và điểm vẫn được lưu để tra cứu và xuất tệp.</AlertDialog.Description>
      <Callout.Root mt="3" size="1" color={closing.error || closing.data?.pending ? "red" : "gray"} aria-live="polite"><Callout.Text>{closingNote()}</Callout.Text></Callout.Root>
      <Flex gap="3" mt="4" justify="end"><AlertDialog.Cancel><Button variant="soft" color="gray">Hủy</Button></AlertDialog.Cancel><AlertDialog.Action><Button color="red" disabled={busy || mustWait} onClick={() => void confirmStatusChange()}>Kết thúc lớp</Button></AlertDialog.Action></Flex>
    </AlertDialog.Content></AlertDialog.Root>;
  };

  const promotionActions = (item: SchoolClassSummary) => {
    if (item.nextClassId) return [{ label: "Xem lớp kế tiếp", onSelect: () => navigate(`/school/classes/${item.nextClassId}`) }];
    return item.gradeLevel < 12 ? [{ label: "Lên lớp", onSelect: () => setPromotion(item) }] : [];
  };

  const failed = failedLoads(resource, statistics);
  if (failed.length) return <div className={`admin-content ${s.managementPage}`}><LoadFailed title="Quản lý lớp học" parts={failed} /></div>;
  return <div className={`admin-content ${s.managementPage}`}>
    <header className={s.heading}>
      <h1>Quản lý lớp học</h1>
      <div className={s.headingActions}>{actorRole === "SCHOOL" && <Button disabled={busy || loading || planEnded} onClick={() => { setForm(blankClass()); setFormError(""); setNotice(""); setShowCreate(true); }}><PlusIcon />Tạo lớp học</Button>}<PageArt name="classroom" /></div>
    </header>
    <NoticeToast message={notice} onDismiss={() => setNotice("")} />
    {(error || resource.error) && <div className="admin-error-banner" role="alert">{error || resource.error}<Button variant="soft" color="red" onClick={load}>Tải lại</Button></div>}

    <Figures flush thirds label="Thống kê lớp đang hoạt động" loading={statistics.loading} items={[
      { art: "class", label: "Lớp đang hoạt động", value: stats?.activeClasses },
      { art: "teacher", label: "Chưa có giáo viên", value: stats?.unassignedClasses, attention: Boolean(stats?.unassignedClasses) },
      { art: "students", label: "Học sinh đã xếp lớp", value: stats?.enrolledStudents, note: stats?.multiClassStudents ? `${number(stats.multiClassStudents)} em học nhiều lớp` : undefined },
    ]} />
    {statistics.error && <div role="alert" className="admin-error-banner">Không thể tải thống kê lớp học.<Button variant="soft" onClick={() => void statistics.refresh()}>Thử lại</Button></div>}
    <div className={s.directoryLayout}>
    <motion.div className="school-classes-grid" initial={reducedMotion ? false : { opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: reducedMotion ? 0 : .18 }}>
      <Card asChild size="3"><section className={`admin-panel ${s.listPanel}`} aria-label="Danh sách lớp học">
        <div className={`${s.filters} ${s.classFilters}`}>
          <TextField.Root type="search" maxLength={160} value={query} onChange={event => updateQuery(event.target.value)} placeholder="Tìm theo tên lớp hoặc môn học…" aria-label="Tìm lớp học">
            <TextField.Slot><MagnifyingGlassIcon /></TextField.Slot>
          </TextField.Root>
          <Select.Root value={grade} onValueChange={updateGrade}>
            <Select.Trigger aria-label="Lọc theo khối" />
            <Select.Content><Select.Item value="ALL">Tất cả khối</Select.Item>{[10, 11, 12].map(value => <Select.Item key={value} value={String(value)}>Khối {value}</Select.Item>)}</Select.Content>
          </Select.Root>
          <Select.Root value={schoolYear} onValueChange={updateSchoolYear}>
            <Select.Trigger aria-label="Lọc theo năm học" />
            <Select.Content><Select.Item value="ALL">Tất cả năm học</Select.Item>{years.map(value => <Select.Item key={value} value={value}>{value}</Select.Item>)}</Select.Content>
          </Select.Root>
          <Select.Root value={status} disabled={busy} onValueChange={value => { setStatus(value); setClassPage(1); }}>
            <Select.Trigger aria-label="Lọc theo trạng thái lớp" />
            <Select.Content position="popper"><Select.Item value="ACTIVE">Đang hoạt động</Select.Item><Select.Item value="INACTIVE">Đã kết thúc</Select.Item><Select.Item value="ALL">Tất cả trạng thái</Select.Item></Select.Content>
          </Select.Root>
        </div>

        {loading ? <ClassTableLoading headers={["Lớp", "Năm học", "Môn học", "Giáo viên", "Học sinh", "Trạng thái", "Thao tác"]} rows={4} shape={{ widths: [14.9, 14.9, 11.7, 21.5, 11.7, 14.8, 10.5], head: 48, pad: 10, rowHeight: 62, footer: 56, phone: { width: 640, rowHeight: 62 } }} /> : <>
          <div className={`admin-table-scroll ${s.classTable}`}><Table.Root size="2" variant="ghost">
            <Table.Header><Table.Row>
              <Table.ColumnHeaderCell>Lớp</Table.ColumnHeaderCell>
              <Table.ColumnHeaderCell>Năm học</Table.ColumnHeaderCell>
              <Table.ColumnHeaderCell>Môn học</Table.ColumnHeaderCell>
              <Table.ColumnHeaderCell>Giáo viên</Table.ColumnHeaderCell>
              <Table.ColumnHeaderCell>Học sinh</Table.ColumnHeaderCell>
              <Table.ColumnHeaderCell>Trạng thái</Table.ColumnHeaderCell>
              <Table.ColumnHeaderCell>Thao tác</Table.ColumnHeaderCell>
            </Table.Row></Table.Header>
            <Table.Body>
              {visibleClasses.length === 0 ? <Table.Row><Table.Cell colSpan={7}><div className={s.empty}>Không tìm thấy lớp phù hợp với bộ lọc.</div></Table.Cell></Table.Row> : visibleClasses.map(item => <Table.Row key={item.id}>
                <Table.RowHeaderCell><div className={s.classIdentity}><span className={s.classSymbol} title={`Khối ${item.gradeLevel}`} aria-label={`Khối ${item.gradeLevel}`}>{item.gradeLevel}</span>{actorRole === "SCHOOL" ? <Link className={s.classLink} to={`/school/classes/${item.id}`}>{item.name}</Link> : <span>{item.name}</span>}</div></Table.RowHeaderCell>
                <Table.Cell>{item.schoolYear}</Table.Cell>
                <Table.Cell>{item.subject || "—"}</Table.Cell>
                <Table.Cell>{item.teacherNames?.filter(Boolean).join(", ") || "Chưa phân công"}</Table.Cell>
                <Table.Cell>{item.studentCount}</Table.Cell>
                <Table.Cell><Badge color={item.active ? "green" : "gray"} variant="soft">{item.active ? "Hoạt động" : "Đã kết thúc"}</Badge>{item.nextClassId && <small className={s.nextClass}>Lên lớp <Link className={s.classLink} to={`/school/classes/${item.nextClassId}`}>{item.nextClassName}</Link></small>}</Table.Cell>
                <Table.Cell>{actorRole === "SCHOOL" ? <RowActions subject={item.name} disabled={busy || planEnded} actions={item.active ? [
                  { label: "Xem lớp", onSelect: () => navigate(`/school/classes/${item.id}`) },
                  { label: "Sửa lớp", onSelect: () => navigate(`/school/classes/${item.id}?mode=edit`) },
                  ...promotionActions(item),
                  { label: "Kết thúc lớp", danger: true, onSelect: () => setStatusTarget(item) },
                ] : [{ label: "Xem lịch sử", onSelect: () => navigate(`/school/classes/${item.id}`) }, ...promotionActions(item)]} /> : <span className={s.empty} style={{ padding: 0 }}>—</span>}</Table.Cell>
              </Table.Row>)}
            </Table.Body>
          </Table.Root></div>
          {total > 0 && <Pagination start={classPageStart} pageSize={classPageSize} total={total} page={currentClassPage} pageCount={classPageCount} onPageChange={setClassPage} onPageSizeChange={value => { setClassPageSize(value); setClassPage(1); }} />}
        </>}
      </section></Card>

    </motion.div>
    <aside className={s.insights} aria-label="Phân tích lớp đang hoạt động">
      <section className={s.insightCard}><h2>Sĩ số trung bình theo khối</h2>
        {stats?.grades.length ? stats.grades.map(item => <div key={item.gradeLevel} className={s.gradeSize}><div><span>Khối {item.gradeLevel}</span><strong>{number(item.averageSize)}</strong></div><div className={s.barTrack}><span style={{ width: `${Math.max(0, item.averageSize / Math.max(...stats.grades.map(grade => grade.averageSize), 1) * 100)}%` }} /></div></div>) : statistics.loading ? <ShimmerBars rows={3} label="Đang tải số liệu…" /> : <p className={s.insightEmpty}>{statistics.error ? "Chưa tải được số liệu." : "Chưa có lớp đang hoạt động."}</p>}
      </section>
      <section className={s.insightCard}><h2>Cần chú ý</h2>
        {stats?.needsAttention.length ? <>{stats.needsAttention.map(item => <div key={item.id} className={s.attentionItem}><span className={s.gradeTag}>{item.gradeLevel}</span><div><strong>{item.name}</strong><span>Chưa có giáo viên</span><small>{number(item.studentCount)} học sinh</small></div><Button size="1" variant="outline" color="orange" onClick={() => navigate(`/school/classes/${item.id}?mode=edit`)}>Phân công</Button></div>)}{stats.unassignedClasses > stats.needsAttention.length && <p>Còn {stats.unassignedClasses - stats.needsAttention.length} lớp chưa phân công khác.</p>}</> : statistics.loading ? <ShimmerRows rows={1} thumb={{ width: 32, height: 32 }} rowHeight={64} label="Đang tải lớp cần chú ý…" /> : <div className={s.insightEmpty}><CheckCircledIcon /><span>{renderLoading()}</span></div>}
      </section>
    </aside>
    </div>

    <Dialog.Root open={showCreate} onOpenChange={open => { if (!createLock.current) setShowCreate(open); }}>
      <Dialog.Content className={modal.dialog} maxWidth="620px" aria-describedby={undefined} onEscapeKeyDown={event => { if (createLock.current) event.preventDefault(); }} onInteractOutside={event => event.preventDefault()}>
        <div className={modal.body}>
          <Dialog.Title mb="4">Tạo lớp học</Dialog.Title>
          {formError && <Callout.Root color="red" role="alert" mb="4"><Callout.Text>{formError}</Callout.Text></Callout.Root>}
          <form className="admin-form-grid" onSubmit={submitClass}>
            <FormField label="Tên lớp" htmlFor="create-class-name"><TextField.Root size="3" id="create-class-name" required maxLength={100} disabled={busy} value={form.name} onChange={event => setForm({ ...form, name: event.target.value })} placeholder="Ví dụ: 10A1" /></FormField>
            <FormField label="Khối" htmlFor="create-class-grade"><Select.Root size="3" value={String(form.gradeLevel)} disabled={busy} onValueChange={value => setForm({ ...form, gradeLevel: Number(value) })}><Select.Trigger id="create-class-grade" /><Select.Content position="popper" align="start">{[10, 11, 12].map(value => <Select.Item key={value} value={String(value)}>Khối {value}</Select.Item>)}</Select.Content></Select.Root></FormField>
            <FormField label="Năm học" htmlFor="create-class-year"><Select.Root size="3" value={form.schoolYear} disabled={busy} onValueChange={value => setForm({ ...form, schoolYear: value })}><Select.Trigger id="create-class-year" /><Select.Content position="popper" align="start">{schoolYearChoices().map(value => <Select.Item key={value} value={value}>{value}</Select.Item>)}</Select.Content></Select.Root></FormField>
            <FormField label="Môn học" htmlFor="create-class-subject"><TextField.Root size="3" id="create-class-subject" maxLength={50} disabled={busy} value={form.subject} onChange={event => setForm({ ...form, subject: event.target.value })} /></FormField>
            <div className="admin-form-actions"><Button type="button" size="3" variant="soft" color="gray" disabled={busy} onClick={() => setShowCreate(false)}>Hủy</Button><Button type="submit" size="3" loading={busy} disabled={busy}>Tạo lớp</Button></div>
          </form>
        </div>
      </Dialog.Content>
    </Dialog.Root>

    {renderStatusDialog()}
    {promotion && <ClassPromotion schoolId={schoolId} source={promotion} close={() => setPromotion(null)}
      done={target => {
        setPromotion(null);
        load();
        setNotice(`Đã lên lớp từ ${promotion.name} sang ${target.name} · ${target.schoolYear}.`);
      }} />}
  </div>;
}

export function Pagination({ start, pageSize, total, page, pageCount, onPageChange, onPageSizeChange, compact = false, sizes = [5, 10, 20, 50], sizeLabel = "Số lớp mỗi trang" }: Readonly<{ start: number; pageSize: number; total: number; page: number; pageCount: number; onPageChange: (page: number) => void; onPageSizeChange?: (size: number) => void; compact?: boolean; sizes?: number[]; sizeLabel?: string }>) {
  return <div className={`${s.pagination} ${compact ? s.compactPagination : ""}`}>
    <span>Hiển thị {total ? start + 1 : 0}–{Math.min(start + pageSize, total)} / {total}</span>
    <div>{onPageSizeChange && <label className={s.pageSize}>Số dòng/trang<select aria-label={sizeLabel} value={pageSize} onChange={event => onPageSizeChange(Number(event.target.value))}>{sizes.map(size => <option key={size} value={size}>{size}</option>)}</select></label>}<Button type="button" size="1" variant="soft" color="gray" disabled={page <= 1} onClick={() => onPageChange(Math.max(1, page - 1))}>Trước</Button><span>Trang {page}/{pageCount}</span><Button type="button" size="1" variant="soft" color="gray" disabled={page >= pageCount} onClick={() => onPageChange(Math.min(pageCount, page + 1))}>Sau</Button></div>
  </div>;
}
