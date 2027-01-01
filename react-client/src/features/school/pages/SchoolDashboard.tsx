import { failedLoads } from "../../../shared/hooks/failedLoad";
import LoadFailed from "../../../shared/ui/LoadFailed";
import { ShimmerChart, ShimmerText } from "../../../shared/ui/Shimmer";
import RefreshButton from "../../../shared/ui/RefreshButton";
import ReportChart from "../../../shared/ui/ReportChart";
import { useResource } from "../../../shared/hooks/operationsData";
import type { DataPage } from "../../../shared/api/page";
import type { SchoolClassSummary } from "../types";
import { ClassTableLoading } from "../components/SchoolLoading";
import { Link } from "react-router-dom";
import { Badge, Button } from "@radix-ui/themes";
import { motion, useReducedMotion } from "motion/react";
import type { LicenseStatus } from "../../account/api/userApi";
import { getRegistrationPlans } from "../../billing/api/billingApi";
import { usePlanNames } from "../../../shared/hooks/usePlanNames";
import type { SchoolReportSummary } from "../api/schoolApi";
import LearningIcon from "../../../shared/ui/LearningIcon";
import { useSessionStore } from "../../../shared/auth/sessionStore";
import { PENDING_SUMMARY } from "../model/pendingSummary";
import s from "./SchoolDashboard.module.css";
import { dayText } from "../../../shared/lib/dateText";

const number = (value: number) => value.toLocaleString("vi-VN");
const dateLabel = (value: string | null) => value ? dayText(value) : "Chưa thiết lập";
const monthLabel = (value: string) => { const [year, month] = value.split("-"); return "Tháng " + Number(month) + "/" + year; };
const licenseLabels: Record<SchoolReportSummary["licenseStatus"], string> = {
  ACTIVE: "Đang hiệu lực", EXPIRED: "Đã hết hạn", UPCOMING: "Chưa đến hạn sử dụng", UNLICENSED: "Chưa mua gói", SUSPENDED: "Trường tạm khóa",
};
/** A figure of the school beside its picture, a symbol of public/studio/figures.svg. */
function SummaryCard({ label, value, art, detail }: Readonly<{ label: string; value: number; art: "students" | "teacher" | "class" | "token"; detail: string }>) {
  return <article data-kpi className={s.stat}><h2>{label}</h2><strong>{number(value)}</strong><p data-load>{detail}</p><svg className={s.statArt} aria-hidden="true"><use href={"/studio/figures.svg#" + art} /></svg></article>;
}

function QuotaUsage({ label, used, quota, detail }: Readonly<{ label: string; used: number; quota: number | null; detail: string }>) {
  let percentage: number;
  if (quota == null) percentage = 0;
  else if (quota > 0) percentage = Math.min(100, Math.round(used / quota * 100));
  else if (used > 0) percentage = 100;
  else percentage = 0;
  return <div className={s.quota}>
    <div className={s.quotaHeading}><h3>{label}</h3>{quota != null && <span data-load className={percentage >= 80 ? s.warningText : ""}>{percentage}%</span>}</div>
    <p className={s.quotaValue} data-load><strong>{number(used)}</strong><span> / {quota == null ? "Không giới hạn" : number(quota)}</span></p>
    {quota != null && <progress className={percentage >= 80 ? s.warningProgress : ""} value={percentage} max={100} aria-label={label + ": đã dùng " + percentage + "% hạn mức"} />}
    <p className={s.supporting} data-load>{detail}</p>
  </div>;
}

function AiQuotaNotice({ used, quota, month }: Readonly<{ used: number; quota: number | null; month: string }>) {
  if (quota == null || (quota > 0 && used < quota * .8)) return null;
  const exhausted = used >= quota;
  const percentage = quota > 0 ? Math.round(used / quota * 100) : 100;
  return <section className={s.aiNotice + (exhausted ? " " + s.aiNoticeExhausted : "")} role={exhausted ? "alert" : "status"} aria-labelledby="ai-quota-notice-title">
    <span className={s.aiNoticeIcon}><LearningIcon name="activity" /></span>
    <div className={s.aiNoticeContent}>
      <h2 id="ai-quota-notice-title">{exhausted ? "Đã hết hạn mức AI tháng này" : "Sắp hết hạn mức AI · Đã dùng " + percentage + "%"}</h2>
      <p>{monthLabel(month)}: đã dùng {number(used)} / {number(quota)} token{exhausted ? ". Các tính năng dùng AI tạm dừng đến khi hạn mức được làm mới vào đầu tháng sau hoặc trường nâng gói." : ", còn " + number(Math.max(0, quota - used)) + " token. Hạn mức được làm mới vào đầu tháng sau; trường có thể nâng gói nếu cần sử dụng thêm."}</p>
    </div>
    <Button asChild variant="outline"><Link to="/school/billing">Xem gói & nâng cấp<LearningIcon name="arrow" /></Link></Button>
  </section>;
}

type MonthlyTokenRow = { month: string; tokens: number };
const compactTokens = (value: number) => new Intl.NumberFormat("vi-VN", { notation: "compact", maximumFractionDigits: 1 }).format(value);

function MonthlyTokenChart({ rows, currentMonth, quota, loading, error, retry }: Readonly<{ rows: MonthlyTokenRow[]; currentMonth: string; quota: number | null; loading: boolean; error: string | undefined; retry: () => void }>) {
  const allowance = quota == null ? "Không giới hạn" : "Hạn mức " + number(quota) + "/tháng";
  const ceiling = Math.max(1, quota ?? 0, ...rows.map(row => row.tokens));
  const renderTokenChart = () => {
    if (error) return <div className={s.tokenChartMessage} role="alert">Không thể tải dữ liệu token.<Button variant="ghost" onClick={retry}>Thử lại</Button></div>;
    if (loading && rows.length === 0) return <ShimmerChart height={166} label="Đang tải dữ liệu token…" />;
    return <div className={s.tokenBars} role="img" aria-label={"Token AI 6 tháng gần đây: " + rows.map(row => monthLabel(row.month) + ": " + number(row.tokens)).join("; ")}>
      {rows.map(row => <div className={s.tokenBarColumn} key={row.month} title={monthLabel(row.month) + ": " + number(row.tokens) + " token"}>
        <span className={s.tokenBarValue}>{compactTokens(row.tokens)}</span>
        <span className={s.tokenBar + (row.month.slice(0, 7) === currentMonth.slice(0, 7) ? " " + s.tokenBarCurrent : "")} style={{ height: Math.max(2, row.tokens / ceiling * 118) }} />
        <span className={s.tokenBarLabel}>{"T" + Number(row.month.slice(5, 7))}</span>
      </div>)}
    </div>;
  };
  return <section data-panel className={s.panel} aria-labelledby="school-monthly-tokens-title">
    <div className={s.tokenChartHeading}><h2 id="school-monthly-tokens-title">Token AI theo tháng</h2><span>{loading ? <ShimmerText width="7em" /> : allowance}</span></div>
    {renderTokenChart()}
  </section>;
}

const shortcuts = [
  { to: "/school/users", icon: "users", title: "Tài khoản", detail: "Giáo viên và học sinh" },
  { to: "/school/import", icon: "upload", title: "Nhập dữ liệu", detail: "Người dùng, lớp và xếp lớp" },
  { to: "/school/appeals", icon: "message", title: "Yêu cầu mở khóa", detail: "Xem và phản hồi yêu cầu" },
  { to: "/school/reports", icon: "chart", title: "Báo cáo", detail: "Thống kê và xuất dữ liệu" },
] as const;

export default function SchoolDashboard() {
  const planName = usePlanNames(getRegistrationPlans);
  const reducedMotion = useReducedMotion();
  const user = useSessionStore(state => state.user);
  const schoolId = user?.schoolId;
  const report = useResource<SchoolReportSummary>("/schools/" + schoolId + "/reports/summary", Boolean(schoolId));
  const roster = useResource<DataPage<SchoolClassSummary>>("/schools/" + schoolId + "/classes/page?page=0&size=5&status=ACTIVE", Boolean(schoolId));
  const entitlement = useResource<LicenseStatus>("/user/me/license", Boolean(schoolId));
  const tokenTrend = useResource<MonthlyTokenRow[]>("/schools/" + schoolId + "/reports/tokens/monthly", Boolean(schoolId));
  const waiting = report.loading && !report.data;
  const summary = report.data ?? (waiting ? PENDING_SUMMARY : undefined);
  const classes = roster.data?.items ?? [];
  const license = entitlement.data;
  const refreshing = report.refreshing || roster.refreshing || entitlement.refreshing || tokenTrend.refreshing;
  const load = () => Promise.all([report.refresh(), roster.refresh(), entitlement.refresh(), tokenTrend.refresh()]);

  const dashboardActions = <RefreshButton disabled={refreshing} onClick={() => void load()} />;
  const remainingDaysText = (licenseStatus: string) => {
    if (entitlement.loading) return "Đang kiểm tra…";
    if (entitlement.error) return "Chưa xác minh";
    if (license && Number.isFinite(license.daysUntilExpiry) && licenseStatus !== "UNLICENSED") {
      if (license.daysUntilExpiry >= 0) return number(license.daysUntilExpiry) + " ngày";
      return "Đã hết hạn";
    }
    return "—";
  };
  const licenseColor = (licenseStatus: string) => {
    if (licenseStatus === "ACTIVE") return "green";
    if (licenseStatus === "SUSPENDED") return "red";
    return "orange";
  };
  const renderClassTable = () => {
    if (roster.loading) return <ClassTableLoading headers={["Lớp", "Giáo viên", "Học sinh", ""]} rows={3} shape={{ widths: [38, 42.9, 10.8, 8.3], head: 42, headSize: 12, pad: 10, rowHeight: 76, phone: { width: 309, rowHeight: 77, head: 61, widths: [40, 27.6, 16.2, 16.2] } }} />;
    if (roster.error) return <div className={s.error} role="alert"><span>Không thể tải danh sách lớp.</span><Button variant="soft" onClick={() => void roster.refresh()}>Thử lại</Button></div>;
    if (classes.length === 0) return <div className={s.empty}><span className={s.emptyIcon}><LearningIcon name="book" /></span><h3>Chưa có lớp đang hoạt động</h3><p>Tạo lớp học để bắt đầu phân công giáo viên và xếp lớp học sinh.</p><Button asChild><Link to="/school/classes">Quản lý lớp học</Link></Button></div>;
    return <div className={s.tableContainer}><table className={s.table}><caption className={s.srOnly}>Các lớp học gần đây</caption><colgroup><col className={s.classColumn} /><col className={s.teacherColumn} /><col className={s.studentsColumn} /><col className={s.actionColumn} /></colgroup><thead><tr><th scope="col">Lớp</th><th scope="col">Giáo viên</th><th scope="col">Học sinh</th><th scope="col"><span className={s.srOnly}>Chi tiết</span></th></tr></thead><tbody>{classes.slice(0, 5).map(item => {
                let teachers: string;
                if (item.teacherNames?.length) teachers = item.teacherNames.join(", ");
                else if (item.teacherCount > 0) teachers = number(item.teacherCount) + " giáo viên";
                else teachers = "Chưa phân công";
                return <tr key={item.id}><th scope="row"><Link className={s.className} to={"/school/classes/" + item.id} title={item.name}>{item.name}</Link><span className={s.classMeta}>Khối {item.gradeLevel} · {item.schoolYear}</span></th><td><span className={s.teacherName} title={teachers}>{teachers}</span></td><td className={s.studentCount}>{number(item.studentCount)}</td><td><Button asChild variant="ghost" className={s.viewClass}><Link to={"/school/classes/" + item.id} aria-label={"Xem lớp " + item.name}><LearningIcon name="arrow" /></Link></Button></td></tr>;
              })}</tbody></table></div>;
  };
  const failed = failedLoads(report);
  if (failed.length) return <div className="admin-content"><LoadFailed title="Tổng quan" parts={failed} /></div>;
  return <div className="admin-content"><div className={s.dashboard} data-testid="school-dashboard" data-analytics="dashboard" data-dashboard-role="school">

    {!summary && dashboardActions}
    {report.error && <div className={s.error} role="alert"><LearningIcon name="activity" /><span>{report.error}</span><Button variant="soft" color="red" onClick={() => void report.refresh()}>Thử lại</Button></div>}
    {summary && <>
      {!waiting && <AiQuotaNotice used={summary.usedTokens} quota={summary.tokenQuota} month={summary.usageMonth} />}
      <section data-kpis data-skeleton={waiting || undefined} aria-busy={waiting || undefined} className={s.stats} aria-label="Chỉ số trường học">
        <SummaryCard label="Học sinh đang hoạt động" value={summary.students} art="students" detail={number(summary.enrolledStudents) + " lượt xếp lớp"} />
        <SummaryCard label="Giáo viên" value={summary.teachers} art="teacher" detail="Tài khoản thuộc trường" />
        <SummaryCard label="Lớp đang hoạt động" value={summary.activeClasses} art="class" detail="Các lớp đang được sử dụng" />
        <SummaryCard label="Token AI đã dùng" value={summary.usedTokens} art="token" detail={monthLabel(summary.usageMonth)} />
      </section>
      {dashboardActions}
      <motion.div className={s.content} data-school-campus initial={reducedMotion ? false : { opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: .2 }}>
        <div className={s.main} data-school-roster>
          <section data-panel className={s.panel + " " + s.classes} aria-labelledby="school-recent-classes-title">
            <div className={s.panelHeading}><div><h2 id="school-recent-classes-title">Lớp học gần đây</h2><p>Tối đa 5 lớp đang hoạt động của trường.</p></div><Button asChild variant="ghost"><Link to="/school/classes">Tất cả lớp học<LearningIcon name="arrow" /></Link></Button></div>
            {renderClassTable()}
            {roster.loading && <p className={s.tableFootnote}><ShimmerText width="17em" /></p>}
            {!roster.loading && !roster.error && classes.length > 0 && <p className={s.tableFootnote}>Đang hiển thị {Math.min(5, classes.length)} / {number(roster.data?.totalElements ?? summary.activeClasses)} lớp đang hoạt động</p>}
          </section>
      {!roster.error && <div className="analytics-chart-grid"><ReportChart title="Quy mô lớp học gần đây" description="Số học sinh của tối đa 5 lớp đang hoạt động gần đây." unit="học sinh" loadingRows={roster.loading ? 3 : 0} items={classes.map(item => ({ label: item.name, value: item.studentCount }))} /><MonthlyTokenChart rows={tokenTrend.data ?? []} currentMonth={summary.usageMonth} quota={summary.tokenQuota} loading={tokenTrend.loading} error={tokenTrend.error} retry={() => void tokenTrend.refresh()} /></div>}
          <section data-panel className={s.panel} aria-labelledby="school-shortcuts-title"><div className={s.panelHeading}><div><h2 id="school-shortcuts-title">Truy cập nhanh</h2><p>Các công việc thường dùng trong trường.</p></div></div><div className={s.shortcuts}>{shortcuts.map(item => <Link key={item.to} to={item.to} className={s.shortcut}><span className={s.shortcutIcon}><LearningIcon name={item.icon} /></span><span><strong>{item.title}</strong><small>{item.detail}</small></span><LearningIcon name="chevronRight" /></Link>)}</div></section>
        </div>
        <aside className={s.aside} aria-label="Gói sử dụng và hạn mức">
          <section className={s.license} data-skeleton={waiting || undefined} aria-labelledby="school-license-title">
            <div className={s.licenseHeading}><div><h2 id="school-license-title">Gói sử dụng</h2><p className={s.planName} data-load>{planName(summary.planCode) || "Chưa mua gói"}</p><Badge data-load color={licenseColor(summary.licenseStatus)}>{licenseLabels[summary.licenseStatus]}</Badge></div><img src="/studio/campus.webp" alt="" width={480} height={357} /></div>
            {entitlement.error && <p className={s.licenseNotice} aria-live="polite" aria-atomic="true">Chưa tải được thời gian còn lại. Bạn có thể thử làm mới.</p>}
            <dl className={s.licenseDetails}><div><dt>Hạn sử dụng</dt><dd>{dateLabel(license?.licenseEnd ?? summary.licenseEnd)}</dd></div><div><dt>Thời gian còn lại</dt><dd>{remainingDaysText(summary.licenseStatus)}</dd></div></dl>
            <Button asChild><Link to="/school/billing">Xem gói & thanh toán<LearningIcon name="arrow" /></Link></Button>
          </section>
          <section data-panel className={s.panel + " " + s.usage} data-skeleton={waiting || undefined} aria-labelledby="school-quota-title"><div className={s.panelHeading}><div><h2 id="school-quota-title">Hạn mức sử dụng</h2><p>{monthLabel(summary.usageMonth)}</p></div><LearningIcon name="chart" /></div>
            <QuotaUsage label="Học sinh đang hoạt động" used={summary.students} quota={summary.studentQuota} detail={summary.studentQuota == null ? "Không giới hạn học sinh theo gói." : "Còn " + number(Math.max(0, summary.studentQuota - summary.students)) + " chỗ trong hạn mức."} />
            <QuotaUsage label="Token AI tháng này" used={summary.usedTokens} quota={summary.tokenQuota} detail={summary.tokenQuota == null ? "Gói không giới hạn token AI." : "Còn " + number(Math.max(0, summary.tokenQuota - summary.usedTokens)) + " token trong tháng."} />
            <Button asChild variant="ghost"><Link to="/school/reports">Xem báo cáo chi tiết<LearningIcon name="arrow" /></Link></Button>
          </section>
        </aside>
      </motion.div>
    </>}
  </div></div>;
}
