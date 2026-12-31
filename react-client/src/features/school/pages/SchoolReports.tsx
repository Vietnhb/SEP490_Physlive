import { failedLoads } from "../../../shared/hooks/failedLoad";
import LoadFailed from "../../../shared/ui/LoadFailed";
import ReportChart from "../../../shared/ui/ReportChart";
import PageActions from "../../../shared/layout/PageActions";
import { useResource } from "../../../shared/hooks/operationsData";
import { useDebouncedValue } from "../../../shared/hooks/useDebouncedValue";
import { useMemo, useState } from "react";
import { Badge, Button, Callout, Card, Progress, Select, Table, TextField } from "@radix-ui/themes";
import { Link } from "react-router-dom";
import { downloadSchoolClassesCsv, type SchoolAssignmentReport, type SchoolReportClass, type SchoolReportSummary, type SchoolTokenOptions, type SchoolTokenPage } from "../api/schoolApi";
import { apiMessage } from "../../../shared/lib/apiError";
import LearningIcon from "../../../shared/ui/LearningIcon";
import { useSessionStore } from "../../../shared/auth/sessionStore";
import { PENDING_SUMMARY } from "../model/pendingSummary";
import { ShimmerText } from "../../../shared/ui/Shimmer";
import { TableLoadingSkeleton } from "../../../shared/ui/LoadingSkeleton";
import s from "./SchoolReports.module.css";
import { compareCodeUnits } from "../../../shared/lib/compareText";
import { getRegistrationPlans } from "../../billing/api/billingApi";
import { usePlanNames } from "../../../shared/hooks/usePlanNames";
import RefreshButton from "../../../shared/ui/RefreshButton";
import { NoticeToast } from "../../../shared/ui/NoticeToast";
import type { ExportFormat } from "../../../shared/lib/spreadsheet";
import SchoolAssignmentsPanel from "../components/SchoolAssignmentsPanel";
import ExportMenu from "../../../shared/ui/ExportMenu";
import { dayText, dayTimeText } from "../../../shared/lib/dateText";
import { matchesSearch } from "../../../shared/lib/searchText";

const number = (value: number) => value.toLocaleString("vi-VN");
const monthLabel = (value: string) => { const [year, month] = value.split("-"); return `Tháng ${Number(month)}/${year}`; };
const dateLabel = (value: string | null) => value ? dayText(value) : "Chưa thiết lập";
const operations: Record<string, string> = { AI_GENERATION: "Tạo mô phỏng bằng AI", ROUTE: "Phân loại chủ đề", MODEL: "Phân tích bài toán", OCR: "Đọc nội dung từ ảnh", SCENE: "Tạo cảnh mô phỏng" };
const operationLabel = (value: string) => operations[value] ?? value;
const licenceLabels: Record<SchoolReportSummary["licenseStatus"], string> = { ACTIVE: "Đang hiệu lực", EXPIRED: "Đã hết hạn", UPCOMING: "Chưa đến hạn sử dụng", UNLICENSED: "Chưa có bản quyền", SUSPENDED: "Trường tạm khóa" };

/** Share of the quota in use, capped at 100; any use against a zero quota counts as full. */
const usagePercent = (used: number, quota: number) => {
  if (quota > 0) return Math.min(100, used / quota * 100);
  return used > 0 ? 100 : 0;
};

export default function SchoolReports() {
  const planName = usePlanNames(getRegistrationPlans);
  const schoolId = useSessionStore(state => state.user?.schoolId);
  const [actionError, setActionError] = useState("");
  const [notice, setNotice] = useState("");
  const [exporting, setExporting] = useState(false);
  const [classQuery, setClassQuery] = useState("");
  const [classGrade, setClassGrade] = useState("ALL");
  const [classYear, setClassYear] = useState("ALL");
  const [classPage, setClassPage] = useState(0);
  const [teacherName, setTeacherName] = useState("");
  const [tokenQuery, setTokenQuery] = useState("");
  const [tokenOperation, setTokenOperation] = useState("ALL");
  const [tokenMonth, setTokenMonth] = useState("ALL");
  const [tokenPage, setTokenPage] = useState(0);
  const [tokenSize, setTokenSize] = useState(10);
  const now = new Date();
  const currentYear = now.getFullYear();
  const [periodMode, setPeriodMode] = useState<"MONTH" | "YEAR">("MONTH");
  const [reportYear, setReportYear] = useState(now.getFullYear());
  const [reportMonth, setReportMonth] = useState(now.getMonth() + 1);

  const selectedMonthIso = `${reportYear}-${String(reportMonth).padStart(2, "0")}`;
  const summaryQuery = periodMode === "YEAR" ? `?year=${reportYear}` : `?month=${selectedMonthIso}`;

  const base = "/schools/" + schoolId + "/reports";
  const summaryResource = useResource<SchoolReportSummary>(base + "/summary" + summaryQuery, Boolean(schoolId));
  const classesResource = useResource<SchoolReportClass[]>(base + "/classes", Boolean(schoolId));
  const assignmentsResource = useResource<SchoolAssignmentReport>(base + "/assignments" + summaryQuery, Boolean(schoolId));
  const optionsResource = useResource<SchoolTokenOptions>(base + "/token-audit/options", Boolean(schoolId));
  const search = useDebouncedValue(tokenQuery.trim());
  const teacherSearch = useDebouncedValue(teacherName.trim());
  const params = new URLSearchParams({ page: String(tokenPage), size: String(tokenSize) });
  if (search) params.set("query", search);
  if (teacherSearch) params.set("teacherName", teacherSearch);
  if (tokenOperation !== "ALL") params.set("operation", tokenOperation);
  if (tokenMonth !== "ALL") params.set("month", tokenMonth);
  else if (periodMode === "YEAR") params.set("year", String(reportYear));
  const tokensResource = useResource<SchoolTokenPage>(base + "/token-audit/page?" + params, Boolean(schoolId));
  const waiting = summaryResource.loading && !summaryResource.data;
  const summary = summaryResource.data ?? (waiting ? PENDING_SUMMARY : undefined);
  const classes = useMemo(() => classesResource.data ?? [], [classesResource.data]);
  const options = optionsResource.data ?? { operations: [], months: [] };
  const tokenResult = tokensResource.data;
  const loading = summaryResource.loading || classesResource.loading || optionsResource.loading;
  const classesWaiting = classesResource.loading && !classesResource.data;
  const tokenLoading = tokensResource.loading;
  const error = actionError || summaryResource.error || classesResource.error || optionsResource.error || "";
  const tokenError = tokensResource.error;
  const refreshing = summaryResource.refreshing || classesResource.refreshing || assignmentsResource.refreshing || optionsResource.refreshing || tokensResource.refreshing;
  const load = () => { setActionError(""); return Promise.all([summaryResource.refresh(), classesResource.refresh(), assignmentsResource.refresh(), optionsResource.refresh()]); };

  const reportYears = useMemo(() => {
    const set = new Set<number>([currentYear - 1, currentYear, currentYear + 1]);
    for (const m of options.months) {
      const y = Number(m.slice(0, 4));
      if (Number.isFinite(y)) set.add(y);
    }
    return [...set].sort((a, b) => b - a);
  }, [options.months, currentYear]);
  const periodLabel = periodMode === "YEAR" ? `Năm ${reportYear}` : `Tháng ${reportMonth}/${reportYear}`;

  const years = useMemo(() => [...new Set(classes.map(item => item.schoolYear))].sort(compareCodeUnits).reverse(), [classes]);
  const filteredClasses = useMemo(() => classes.filter(item => matchesSearch(item.name, classQuery)
    && (classGrade === "ALL" || item.gradeLevel === Number(classGrade)) && (classYear === "ALL" || item.schoolYear === classYear)), [classes, classQuery, classGrade, classYear]);
  const currentClassPage = Math.min(classPage, Math.max(0, Math.ceil(filteredClasses.length / 10) - 1));
  const visibleClasses = filteredClasses.slice(currentClassPage * 10, currentClassPage * 10 + 10);
  const hasTokenFilters = !!teacherName.trim() || !!tokenQuery.trim() || tokenOperation !== "ALL" || tokenMonth !== "ALL";

  const exportClasses = async (format: ExportFormat) => {
    if (!schoolId || exporting) return;
    setExporting(true); setActionError(""); setNotice("");
    try {
      await downloadSchoolClassesCsv(schoolId, { query: classQuery.trim() || undefined, grade: classGrade === "ALL" ? undefined : Number(classGrade), year: classYear === "ALL" ? undefined : classYear }, format);
      setNotice("Đã xuất " + format.toUpperCase() + " các lớp phù hợp với bộ lọc.");
    } catch (cause) { setActionError(apiMessage(cause, "Không thể xuất danh sách lớp.")); }
    finally { setExporting(false); }
  };

  if (!schoolId) return null;
  const pickTokenMonth = () => {
    if (tokenMonth === "ALL") return " · Tất cả tháng";
    return " · " + monthLabel(tokenMonth);
  };
  const renderTokenHistory = () => (
    <Card size="3" asChild><section data-panel className={`admin-panel ${s.dataPanel}`}>
      <div className="admin-panel-heading"><div><h2 id="report-token-history">Lịch sử sử dụng AI</h2><p className="admin-panel-description">Tra cứu theo tên giáo viên, email, hoạt động và tháng sử dụng.</p></div></div>
      <div className={s.tokenToolbar}>
        <TextField.Root size="2" maxLength={200} value={teacherName} onChange={event => { setTeacherName(event.target.value); setTokenPage(0); }} placeholder="Tìm theo tên giáo viên…" aria-label="Tìm theo tên giáo viên"><TextField.Slot><LearningIcon name="search" /></TextField.Slot></TextField.Root>
        <TextField.Root size="2" maxLength={200} value={tokenQuery} onChange={event => { setTokenQuery(event.target.value); setTokenPage(0); }} placeholder="Tìm theo email tài khoản…" aria-label="Tìm theo email tài khoản"><TextField.Slot><LearningIcon name="search" /></TextField.Slot></TextField.Root>
        <Select.Root size="2" value={tokenOperation} onValueChange={value => { setTokenOperation(value); setTokenPage(0); }}><Select.Trigger aria-label="Lọc theo hoạt động" /><Select.Content position="popper"><Select.Item value="ALL">Tất cả hoạt động</Select.Item>{options.operations.map(operation => <Select.Item key={operation} value={operation}>{operationLabel(operation)}</Select.Item>)}</Select.Content></Select.Root>
        <Select.Root size="2" value={tokenMonth} onValueChange={value => { setTokenMonth(value); setTokenPage(0); }}><Select.Trigger aria-label="Lọc theo tháng" /><Select.Content position="popper"><Select.Item value="ALL">Tất cả tháng</Select.Item>{options.months.map(month => <Select.Item key={month} value={month.slice(0, 7)}>{monthLabel(month)}</Select.Item>)}</Select.Content></Select.Root>
        <Button size="2" variant="soft" color="gray" disabled={!hasTokenFilters} onClick={() => { setTeacherName(""); setTokenQuery(""); setTokenOperation("ALL"); setTokenMonth("ALL"); setTokenPage(0); }}>Xóa bộ lọc</Button>
      </div>
      {tokenError && <Callout.Root color="red" role="alert"><Callout.Text>{tokenError}</Callout.Text><Button variant="soft" onClick={() => void tokensResource.refresh()}>Thử lại lịch sử</Button></Callout.Root>}
      {tokenLoading && !tokenResult ? <><p className={s.loadingStatus}><ShimmerText width="14em" /></p><TableLoadingSkeleton headers={["Thời điểm", "Tên giáo viên", "Tài khoản", "Hoạt động", "Tháng", "Token"]} rows={tokenSize} widths={[16, 17, 21, 22, 14, 10]} head={44} headSize={12} tinted pad={12} rowHeight={44} footer={60} label="Đang tải lịch sử sử dụng AI…" /></> : (!tokenError || tokenResult) && <>
        <p className={s.loadingStatus} aria-live="polite" aria-atomic="true">{tokensResource.refreshing ? "Đang cập nhật lịch sử…" : `${number(tokenResult?.totalElements ?? 0)} lượt sử dụng${pickTokenMonth()}`}</p>
        <section className={s.tableScroll} aria-labelledby="report-token-history" aria-busy={tokenLoading}><Table.Root size="2" variant="surface"><Table.Header><Table.Row>{["Thời điểm", "Tên giáo viên", "Tài khoản", "Hoạt động", "Tháng", "Token"].map(label => <Table.ColumnHeaderCell key={label}>{label}</Table.ColumnHeaderCell>)}</Table.Row></Table.Header><Table.Body>{tokenResult?.items.length ? tokenResult.items.map((item, index) => <Table.Row key={`${item.recordedAt}-${item.userEmail}-${index}`}><Table.Cell>{dayTimeText(item.recordedAt)}</Table.Cell><Table.Cell>{item.teacherName || "—"}</Table.Cell><Table.Cell>{item.userEmail}</Table.Cell><Table.Cell>{operationLabel(item.operation)}</Table.Cell><Table.Cell>{monthLabel(item.usageMonth)}</Table.Cell><Table.Cell>{number(item.tokens)}</Table.Cell></Table.Row>) : <Table.Row><Table.Cell colSpan={6}>Không có lượt sử dụng phù hợp với bộ lọc.</Table.Cell></Table.Row>}</Table.Body></Table.Root></section>
        <div className={s.tokenFooter}><Select.Root value={String(tokenSize)} onValueChange={value => { setTokenSize(Number(value)); setTokenPage(0); }}><Select.Trigger aria-label="Số lượt sử dụng trên mỗi trang" /><Select.Content position="popper">{[10, 25, 50, 100].map(size => <Select.Item key={size} value={String(size)}>{size} dòng/trang</Select.Item>)}</Select.Content></Select.Root><Paging page={tokenResult?.page ?? 0} size={tokenSize} total={tokenResult?.totalElements ?? 0} onPage={setTokenPage} disabled={tokenLoading} /></div>
      </>}
    </section></Card>
  );

  const renderLicencePanel = (report: SchoolReportSummary) => (
    <section data-panel className={`admin-panel ${s.licencePanel}`} data-skeleton={waiting || undefined} aria-label="Bản quyền và hạn mức">
      <div className="admin-panel-heading"><div><h2>Gói & hạn mức</h2><p className="admin-panel-description" data-load>{report.planCode ? `Gói ${planName(report.planCode)}` : "Gói chưa được thiết lập"}</p></div><Badge data-load color={report.licenseStatus === "ACTIVE" ? "green" : "orange"}>{licenceLabels[report.licenseStatus]}</Badge></div>
      <div className={s.licenceGrid}>
        <div><span>Thời hạn bản quyền</span><strong>{dateLabel(report.licenseStart)} – {dateLabel(report.licenseEnd)}</strong><Button asChild size="1" variant="soft"><Link to="/school/billing">Xem gói / gia hạn</Link></Button></div>
        <div><span>Hạn mức học sinh</span><strong>{number(report.students)} / {report.studentQuota == null ? "Không giới hạn" : number(report.studentQuota)}</strong>{report.studentQuota != null && <><Progress value={usagePercent(report.students, report.studentQuota)} color={report.students >= report.studentQuota ? "orange" : "indigo"} aria-label="Mức sử dụng hạn mức học sinh" /><small>{report.students > report.studentQuota ? `Vượt ${number(report.students - report.studentQuota)} học sinh` : `Còn ${number(report.studentQuota - report.students)} chỗ`}</small></>}</div>
        <div><span>Token AI · {monthLabel(report.usageMonth)}</span><strong>{number(report.usedTokens)} / {report.tokenQuota == null ? "Không giới hạn" : number(report.tokenQuota)}</strong>{report.tokenQuota != null && <Progress value={usagePercent(report.usedTokens, report.tokenQuota)} aria-label="Mức sử dụng token AI tháng này" />}<small>Hạn mức token được tính lại mỗi tháng.</small></div>
      </div>
    </section>
  );

  const failed = failedLoads(summaryResource, classesResource, optionsResource);
  if (failed.length) return <div className={`admin-content ${s.reports}`}><LoadFailed title="Báo cáo" parts={failed} /></div>;
  return <div className={`admin-content ${s.reports}`} data-analytics="report" data-report-design="school">
    {summary && <section data-kpis data-skeleton={waiting || undefined} aria-busy={waiting || undefined} aria-label="Tổng hợp báo cáo trường">{[{label:"Học sinh đang hoạt động",value:summary.students,note:"Tài khoản thuộc trường"},{label:"Giáo viên",value:summary.teachers,note:"Tài khoản giảng dạy"},{label:"Lớp đang hoạt động",value:summary.activeClasses,note:"Toàn bộ năm học"},{label:periodMode === "YEAR" ? `Token AI năm ${reportYear}` : "Token AI trong tháng",value:summary.usedTokens,note:periodLabel}].map(item=><article data-kpi key={item.label}><span>{item.label}</span><strong>{number(item.value)}</strong><small>{item.note}</small></article>)}</section>}
    <PageActions>
      <Select.Root size="2" value={periodMode} onValueChange={v => { setPeriodMode(v as "MONTH" | "YEAR"); setTokenPage(0); }}>
        <Select.Trigger aria-label="Chế độ lọc thời gian" />
        <Select.Content position="popper">
          <Select.Item value="MONTH">Theo tháng</Select.Item>
          <Select.Item value="YEAR">Theo năm</Select.Item>
        </Select.Content>
      </Select.Root>
      {periodMode === "MONTH" && (
        <Select.Root size="2" value={String(reportMonth)} onValueChange={v => { setReportMonth(Number(v)); setTokenPage(0); }}>
          <Select.Trigger aria-label="Chọn tháng báo cáo" />
          <Select.Content position="popper">
            {Array.from({ length: 12 }, (_, i) => i + 1).map(m => <Select.Item key={m} value={String(m)}>Tháng {m}</Select.Item>)}
          </Select.Content>
        </Select.Root>
      )}
      <Select.Root size="2" value={String(reportYear)} onValueChange={v => { setReportYear(Number(v)); setTokenPage(0); }}>
        <Select.Trigger aria-label="Chọn năm báo cáo" />
        <Select.Content position="popper">
          {reportYears.map(y => <Select.Item key={y} value={String(y)}>Năm {y}</Select.Item>)}
        </Select.Content>
      </Select.Root>
      <RefreshButton onClick={() => { void load(); void tokensResource.refresh(); }} disabled={refreshing} />
    </PageActions>
    {error && <Callout.Root color="red" role="alert"><Callout.Text>{error}</Callout.Text><Button variant="soft" onClick={() => void load()}>Thử lại</Button></Callout.Root>}
    <NoticeToast message={notice} onDismiss={() => setNotice("")} />
    {summary && <>

      <Card size="3" asChild><section data-panel className={`admin-panel ${s.dataPanel}`}>
        <div className="admin-panel-heading"><div><h2 id="report-classes">Thống kê lớp học</h2><p className="admin-panel-description">{classesWaiting ? <ShimmerText width="9em" /> : `${number(filteredClasses.length)} lớp phù hợp bộ lọc`}</p></div><ExportMenu onSelect={format => void exportClasses(format)}><Button variant="soft" loading={exporting} disabled={exporting || loading || !filteredClasses.length}><LearningIcon name="download" />Xuất danh sách lớp</Button></ExportMenu></div>
        <div className={s.classToolbar}>
          <TextField.Root value={classQuery} onChange={event => { setClassQuery(event.target.value); setClassPage(0); }} placeholder="Tìm tên lớp…" aria-label="Tìm lớp trong báo cáo"><TextField.Slot><LearningIcon name="search" /></TextField.Slot></TextField.Root>
          <Select.Root value={classGrade} onValueChange={value => { setClassGrade(value); setClassPage(0); }}><Select.Trigger aria-label="Khối lớp báo cáo" /><Select.Content position="popper"><Select.Item value="ALL">Tất cả khối</Select.Item>{[10, 11, 12].map(grade => <Select.Item key={grade} value={String(grade)}>Khối {grade}</Select.Item>)}</Select.Content></Select.Root>
          <Select.Root value={classYear} onValueChange={value => { setClassYear(value); setClassPage(0); }}><Select.Trigger aria-label="Năm học báo cáo" /><Select.Content position="popper"><Select.Item value="ALL">Tất cả năm học</Select.Item>{years.map(year => <Select.Item key={year} value={year}>{year}</Select.Item>)}</Select.Content></Select.Root>
        </div>
        <div className={s.analysisGrid}>
          <div className={s.classResults}><div className={s.charts}><ReportChart title="Quy mô lớp học" description="8 lớp đông nhất" unit="học sinh" loadingRows={classesWaiting ? 3 : 0} items={[...filteredClasses].sort((a,b)=>b.students-a.students).slice(0,8).map(item=>({label:item.name,value:item.students}))}/><ReportChart title="Học sinh theo khối" description="Theo lượt xếp lớp" variant="donut" unit="lượt xếp lớp" loadingRows={classesWaiting ? 3 : 0} items={[10,11,12].map(grade=>({label:"Khối "+grade,value:filteredClasses.filter(item=>item.gradeLevel===grade).reduce((sum,item)=>sum+item.students,0)}))}/></div>
        {classesWaiting ? <TableLoadingSkeleton headers={["Lớp", "Khối", "Năm học", "Giáo viên", "Học sinh"]} rows={3} widths={[14.9, 14.5, 26.4, 22.8, 21.4]} phone={{ width: 540, rowHeight: 44 }} head={44} headSize={12} tinted pad={12} rowHeight={44} label="Đang tải danh sách lớp…" /> : <section className={s.tableScroll} aria-labelledby="report-classes"><Table.Root size="2" variant="surface"><Table.Header><Table.Row>{["Lớp", "Khối", "Năm học", "Giáo viên", "Học sinh"].map(label => <Table.ColumnHeaderCell key={label}>{label}</Table.ColumnHeaderCell>)}</Table.Row></Table.Header><Table.Body>{visibleClasses.length ? visibleClasses.map(item => <Table.Row key={item.id}><Table.RowHeaderCell>{item.name}</Table.RowHeaderCell><Table.Cell><Badge>{item.gradeLevel}</Badge></Table.Cell><Table.Cell>{item.schoolYear}</Table.Cell><Table.Cell>{item.teachers}</Table.Cell><Table.Cell>{item.students}</Table.Cell></Table.Row>) : <Table.Row><Table.Cell colSpan={5}>Không có lớp phù hợp với bộ lọc.</Table.Cell></Table.Row>}</Table.Body></Table.Root></section>}
        <Paging waiting={classesWaiting} page={currentClassPage} size={10} total={filteredClasses.length} onPage={setClassPage} />
          </div>
      {renderLicencePanel(summary)}

        </div>
      </section></Card>

      <SchoolAssignmentsPanel key={periodLabel} schoolId={schoolId} periodQuery={summaryQuery} yearly={periodMode === "YEAR"} period={periodLabel} report={assignmentsResource.data} loading={assignmentsResource.loading} error={assignmentsResource.error} onRetry={() => void assignmentsResource.refresh()} teachers={summary.teachers} />

      {renderTokenHistory()}
    </>}
  </div>;
}

function Paging({ page, size, total, onPage, disabled = false, waiting = false }: Readonly<{ waiting?: boolean; page: number; size: number; total: number; onPage: (page: number) => void; disabled?: boolean }>) {
  const pages = Math.max(1, Math.ceil(total / size));
  const range = total ? `Hiển thị ${number(page * size + 1)}–${number(Math.min((page + 1) * size, total))} / ${number(total)}` : "0 kết quả";
  return <div className={s.reportPaging}><span>{waiting ? <ShimmerText width="7em" /> : range}</span><div><Button size="1" variant="soft" color="gray" disabled={disabled || page === 0} onClick={() => onPage(page - 1)}>Trước</Button><span>Trang {page + 1}/{pages}</span><Button size="1" variant="soft" color="gray" disabled={disabled || page + 1 >= pages} onClick={() => onPage(page + 1)}>Sau</Button></div></div>;
}
