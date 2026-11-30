import RefreshButton from "../../../shared/ui/RefreshButton";
import { useState, type ComponentProps, type ReactNode } from "react";
import { Avatar, Badge, Button, Dialog, SegmentedControl } from "@radix-ui/themes";
import { Link } from "react-router-dom";
import type { AdminAnalytics } from "../api/userApi";
import { useResource } from "../../../shared/hooks/operationsData";
import { ROLE_LABELS, type RoleType } from "../../../shared/auth/roles";
import type { User } from "../../../shared/auth/types";
import LearningIcon from "../../../shared/ui/LearningIcon";
import { DashboardLoadingSkeleton, CardLoadingSkeleton } from "../../../shared/ui/LoadingSkeleton";
import s from "./AdminOverview.module.css";
import LoadedContent from "../../../shared/ui/LoadedContent";

const ROLE_ORDER: RoleType[] = ["ADMIN", "MANAGER", "REVIEWER", "SCHOOL", "STAFF", "STUDENT"];
const number = (value: number) => value.toLocaleString("vi-VN");
const money = (value: number) => number(value) + " ₫";
const compactMoney = (value: number) => new Intl.NumberFormat("vi-VN", { style: "currency", currency: "VND", notation: "compact", maximumFractionDigits: 1 }).format(value);
const isLocked = (user: User) => user.active === false || user.accountStatus === "SUSPENDED_READ_ONLY";

function Metric({ label, value, compact, detail, icon, tone }: Readonly<{ label: string; value: string; compact?: string; detail: string; icon: ComponentProps<typeof LearningIcon>["name"]; tone: "primary" | "secondary" | "success" | "neutral" }>) {
  return <article data-kpi className={s.metric + " " + s[tone]}><h2><LearningIcon name={icon} />{label}</h2><strong title={value} className={compact ? s.hasCompact : undefined}><span className={s.fullValue} data-full-value>{value}</span>{compact && <span className={s.compactValue}>{compact}</span>}</strong><p>{detail}</p></article>;
}
function EmptyState({ icon, children }: Readonly<{ icon: ComponentProps<typeof LearningIcon>["name"]; children: ReactNode }>) {
  return <div className={s.empty}><span><LearningIcon name={icon} /></span><p>{children}</p></div>;
}
function SectionHeading({ id, title, description, children }: Readonly<{ id: string; title: string; description: string; children?: ReactNode }>) {
  return <div className={s.panelHeading}><div><h2 id={id}>{title}</h2><p>{description}</p></div>{children}</div>;
}

type IconName = ComponentProps<typeof LearningIcon>["name"];
type Revenue = AdminAnalytics["revenue"];
type OperationCounts = NonNullable<AdminAnalytics["operationBreakdown"]>["weekly"];
const count = (value: number | null | undefined) => value == null ? "—" : number(value);

function accountTone(user: User) {
  if (isLocked(user)) return "red";
  return user.accountStatus === "WARNED" ? "amber" : "green";
}
function accountLabel(user: User) {
  if (isLocked(user)) return "Tạm khóa";
  return user.accountStatus === "WARNED" ? "Cảnh báo" : "Hoạt động";
}
function paymentTone(status: string) {
  if (status === "PAID") return "green";
  return status === "FAILED" ? "red" : "amber";
}
function paymentLabel(status: string) {
  if (status === "PAID") return "Đã thanh toán";
  return status === "FAILED" ? "Thất bại" : "Chờ thanh toán";
}

/** The period's activity split into simulation runs, submissions and gradings. */
function OperationsDialog({ open, onOpenChange, periodLabel, breakdown, weekly, operations, details, rows, refreshing, onRetry }: Readonly<{
  open: boolean; onOpenChange: (open: boolean) => void; periodLabel: string; breakdown: AdminAnalytics["operationBreakdown"]; weekly: boolean;
  operations?: number; details?: OperationCounts; rows: ReadonlyArray<{ label: string; value?: number; detail: string }>; refreshing: boolean; onRetry: () => void;
}>) {
  return <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Content maxWidth="620px" className={s.operationDialog}>
        <Dialog.Title>Chi tiết thao tác {periodLabel}</Dialog.Title>
        <Dialog.Description size="2">Hoạt động trên toàn nền tảng, gồm chạy mô phỏng, nộp bài và chấm bài.</Dialog.Description>
        {breakdown && <p className={s.operationPeriod}>{new Date(weekly ? breakdown.weekStart : breakdown.monthStart).toLocaleString("vi-VN")} – {new Date(breakdown.measuredAt).toLocaleString("vi-VN")} · Giờ Việt Nam</p>}
        <div className={s.operationTotal}><span>Tổng thao tác</span><strong>{count(operations)}</strong></div>
        {details ? <dl className={s.operationList}>{rows.map(row => <div key={row.label}><dt>{row.label}<small>{row.detail}</small></dt><dd>{number(row.value ?? 0)}</dd></div>)}</dl> : <div className={s.operationUnavailable} aria-live="polite" aria-atomic="true"><div><strong>Chưa tải được số liệu chi tiết</strong><p>Bạn có thể thử lại sau ít phút. Tổng số thao tác vẫn được hiển thị ở trên.</p></div><Button size="2" variant="soft" disabled={refreshing} onClick={onRetry}>{refreshing ? "Đang tải…" : "Thử lại"}</Button></div>}
        {details && <p className={s.operationNote}>Một bài vừa được nộp vừa được chấm trong kỳ được tính ở cả hai nhóm. Mục này thống kê hoạt động học tập và mô phỏng trên toàn hệ thống.</p>}
        <div className={s.operationFooter}><Dialog.Close><Button>Đóng</Button></Dialog.Close></div>
      </Dialog.Content>
    </Dialog.Root>;
}

function AccountMetrics({ usersKnown, total, locked, managers }: Readonly<{ usersKnown: boolean; total: number; locked: number; managers: number }>) {
  const known = (value: number) => usersKnown ? number(value) : "—";
  return <section className={s.metricsSection} aria-label="Tình hình tài khoản"><div className={s.metrics} data-kpis>
        <Metric label="Tổng tài khoản" value={known(total)} detail="Tất cả vai trò trong hệ thống" icon="users" tone="primary" />
        <Metric label="Đang hoạt động" value={known(total - locked)} detail="Tài khoản không bị tạm khóa" icon="check" tone="success" />
        <Metric label="Tài khoản vận hành" value={known(managers)} detail="Manager được Admin quản lý" icon="shield" tone="secondary" />
        <Metric label="Đang tạm khóa" value={known(locked)} detail="Kiểm tra tài khoản và quyền truy cập" icon="activity" tone="neutral" />
      </div></section>;
}

function RolesPanel({ users, usersKnown, loading, postLegend }: Readonly<{
  users: User[]; usersKnown: boolean; loading: boolean; postLegend: ReadonlyArray<{ key: string; label: string; value: number; color: "green" | "indigo" | "red" }> | null;
}>) {
  return <section data-panel className={s.panel} aria-labelledby="admin-roles-title"><SectionHeading id="admin-roles-title" title="Tài khoản theo vai trò" description={usersKnown ? "Phân bổ trên toàn bộ " + number(users.length) + " tài khoản." : "Chưa tải được số liệu tài khoản."} />
          <LoadedContent loading={loading} empty={!usersKnown} loadingView={<CardLoadingSkeleton cards={1} label="Đang tải tài khoản…" />} emptyView={<EmptyState icon="users">Chưa tải được phân bổ tài khoản.</EmptyState>}>{() => <ul className={s.roles}>{ROLE_ORDER.map(role => { const count = users.filter(user => user.role === role).length; return <li key={role}><span>{ROLE_LABELS[role]}</span><progress value={count} max={Math.max(1, users.length)} aria-label={ROLE_LABELS[role] + ": " + number(count) + " tài khoản"} /><strong>{number(count)}</strong></li>; })}</ul>}</LoadedContent>
          {postLegend && <div className={s.simulations}><h3>Mô phỏng trên nền tảng</h3><div>{postLegend.map(item => <Badge key={item.key} color={item.color}>{item.label} · {number(item.value)}</Badge>)}</div></div>}
        </section>;
}

function ManagersPanel({ managers, usersKnown, loading }: Readonly<{ managers: User[]; usersKnown: boolean; loading: boolean }>) {
  return <section data-panel className={s.panel} aria-labelledby="admin-managers-title"><SectionHeading id="admin-managers-title" title="Tài khoản vận hành" description={usersKnown ? number(managers.length) + " tài khoản Manager trong hệ thống." : "Danh sách tài khoản Manager."}><Button asChild variant="ghost"><Link to="/admin/users">Quản lý<LearningIcon name="arrow" /></Link></Button></SectionHeading>
          <LoadedContent loading={loading} empty={!usersKnown || managers.length === 0} loadingView={<CardLoadingSkeleton cards={1} label="Đang tải tài khoản vận hành…" />} emptyView={<EmptyState icon="shield">{usersKnown ? "Chưa có tài khoản vận hành nào." : "Chưa tải được tài khoản vận hành."}</EmptyState>}>{() => <ul className={s.managers}>{managers.slice(0, 6).map(user => <li key={user.id}><Avatar size="2" radius="full" src={user.avatarUrl || undefined} fallback={(user.fullName || user.email).slice(0, 1).toLocaleUpperCase("vi")} /><span className={s.managerCopy}><strong title={user.fullName || user.email}>{user.fullName || user.email}</strong><small title={user.email}>{user.email}</small></span><Badge color={accountTone(user)}>{accountLabel(user)}</Badge></li>)}</ul>}</LoadedContent>
          {managers.length > 6 && <p className={s.footnote}>Hiển thị 6 / {number(managers.length)} tài khoản vận hành</p>}
        </section>;
}

function PeriodSummary({ periodLabel, posts, operations, revenue, canOpen, onOpen }: Readonly<{
  periodLabel: string; posts?: number; operations?: number; revenue?: number; canOpen: boolean; onOpen: () => void;
}>) {
  return <div className="admin-activity-summary"><span>Mô phỏng {periodLabel}<strong>{count(posts)}</strong></span><span><span className={s.operationCardHeading}><span>Thao tác {periodLabel}</span><Button size="1" variant="ghost" className={s.operationDetailsButton} onClick={onOpen} disabled={!canOpen}>Xem chi tiết<LearningIcon name="arrow" /></Button></span><strong>{count(operations)}</strong></span><span>Doanh thu {periodLabel}<strong>{revenue == null ? "—" : compactMoney(revenue)}</strong></span></div>;
}

function RevenuePanel({ analytics, loading, timeline, maxAmount, plans }: Readonly<{
  analytics?: AdminAnalytics; loading: boolean; timeline: Revenue["timeline"]; maxAmount: number; plans: Revenue["byPlan"];
}>) {
  const share = (amount: number) => analytics?.revenue.totalVnd ? Math.min(100, Math.round(amount / analytics.revenue.totalVnd * 100)) : 0;
  return <section data-panel className={s.panel + " " + s.revenuePanel} aria-labelledby="admin-revenue-title"><SectionHeading id="admin-revenue-title" title="Doanh thu 4 tuần gần nhất" description="Chỉ tính các giao dịch đã thanh toán."><span className={s.sectionIcon}><LearningIcon name="chart" /></span></SectionHeading>
          <LoadedContent loading={loading} empty={timeline.length === 0} loadingView={<CardLoadingSkeleton cards={1} label="Đang tải doanh thu…" />} emptyView={<EmptyState icon="chart">{analytics ? "Chưa có giao dịch đã thanh toán trong 4 tuần qua." : "Chưa tải được số liệu doanh thu."}</EmptyState>}>{() => <figure className={s.chart} role="img" /* NOSONAR: figure drawn from data, an <img> cannot hold it */ aria-label={timeline.map(point => point.period + ": " + money(point.amountVnd)).join("; ")}><div className={s.chartColumns} aria-hidden="true">{timeline.map(point => <div key={point.period} className={s.chartColumn}><span className={s.chartValue} title={money(point.amountVnd)}>{number(point.amountVnd / 1000000)} tr</span><div className={s.barTrack}><span className={s.chartBar} data-empty={point.amountVnd === 0 || undefined} title={money(point.amountVnd)} style={{ height: Math.max(4, point.amountVnd / maxAmount * 144) + "px" }} /></div><span className={s.chartLabel}>{point.period}</span></div>)}</div></figure>}</LoadedContent>
                  <div className={s.subheading}><h3>Doanh thu theo gói</h3><span>Tổng tích lũy</span></div><div className={s.plans}>{plans.length === 0 ? <p className={s.muted}>{analytics ? "Chưa có giao dịch đã thanh toán." : "Chưa có số liệu theo gói."}</p> : plans.map(plan => { const percentage = share(plan.amountVnd); return <div key={plan.planCode} className={s.plan}><div><span title={plan.name}>{plan.name}</span><strong>{money(plan.amountVnd)}</strong></div><progress value={percentage} max={100} aria-label={"Doanh thu gói " + plan.name + ": " + percentage + "%"} /><small>{number(plan.count)} giao dịch · {percentage}% tổng doanh thu</small></div>; })}</div>
        </section>;
}

function TransactionsPanel({ analytics, loading, transactions, recent }: Readonly<{
  analytics?: AdminAnalytics; loading: boolean; recent: Revenue["recentTransactions"];
  transactions: ReadonlyArray<{ label: string; value?: number; icon: IconName; tone: "success" | "warning" | "danger" }>;
}>) {
  return <section data-panel className={s.panel} aria-labelledby="admin-transactions-title"><SectionHeading id="admin-transactions-title" title="Giao dịch" description="Tổng tích lũy theo trạng thái thanh toán." /><div className={s.transactionStats}>{transactions.map(item => <div className={s[item.tone]} key={item.label}><LearningIcon name={item.icon} /><strong>{count(item.value)}</strong><span>{item.label}</span></div>)}</div><div className={s.subheading}><h3>Giao dịch gần nhất</h3><span>Tối đa 4 giao dịch</span></div>
          <LoadedContent loading={loading} empty={recent.length === 0} loadingView={<CardLoadingSkeleton cards={1} label="Đang tải giao dịch…" />} emptyView={<EmptyState icon="file">{analytics ? "Chưa có giao dịch nào." : "Chưa tải được giao dịch."}</EmptyState>}>{() => <ul className={s.transactions}>{recent.map(tx => <li key={tx.id}><span className={s.transactionIcon}><LearningIcon name="file" /></span><div className={s.transactionCopy}><strong title={tx.schoolName}>{tx.schoolName}</strong><small>{tx.planName} · {new Date(tx.createdAt).toLocaleDateString("vi-VN")}</small></div><div className={s.transactionValue}><strong>{money(tx.amountVnd)}</strong><Badge color={paymentTone(tx.status)}>{paymentLabel(tx.status)}</Badge></div></li>)}</ul>}</LoadedContent>
        </section>;
}

export default function AdminOverviewPage() {
  const [operationsOpen, setOperationsOpen] = useState(false);
  const [timeframe, setTimeframe] = useState<"week" | "month">("week");
  const usersResource = useResource<User[]>("/admin/users");
  const analyticsResource = useResource<AdminAnalytics>("/admin/analytics");
  const users = usersResource.data ?? [];
  const usersKnown = usersResource.data !== undefined;
  const analytics = analyticsResource.data;
  const refreshing = usersResource.refreshing || analyticsResource.refreshing;
  const refresh = () => Promise.all([usersResource.refresh(), analyticsResource.refresh()]);
  const managers = users.filter(item => item.role === "MANAGER");
  const locked = users.filter(isLocked).length;
  const periodLabel = timeframe === "week" ? "tuần này" : "tháng này";
  const postStats = timeframe === "week" ? analytics?.postBreakdown?.weekly : analytics?.postBreakdown?.monthly;
  const posts = postStats?.periodTotalPosts ?? (timeframe === "week" ? analytics?.postsThisWeek : analytics?.postsThisMonth);
  const operationDetails = timeframe === "week" ? analytics?.operationBreakdown?.weekly : analytics?.operationBreakdown?.monthly;
  const operationRows = [
    { label: "Chạy mô phỏng", value: operationDetails?.simulationRuns, detail: "Số bản ghi chạy mô phỏng được tạo trong kỳ." },
    { label: "Nộp bài", value: operationDetails?.submissions, detail: "Số bài làm có thời điểm nộp trong kỳ." },
    { label: "Chấm bài", value: operationDetails?.gradedSubmissions, detail: "Số bài làm có thời điểm chấm gần nhất trong kỳ." },
  ];
  const operations = timeframe === "week" ? analytics?.operationsThisWeek : analytics?.operationsThisMonth;
  const revenue = timeframe === "week" ? analytics?.revenue.weeklyVnd : analytics?.revenue.monthlyVnd;
  const timeline = analytics?.revenue.timeline ?? [];
  const maxAmount = Math.max(1, ...timeline.map(point => point.amountVnd));
  const recent = (analytics?.revenue.recentTransactions ?? []).slice(0, 4);
  const plans = analytics?.revenue.byPlan ?? [];
  const cumulative = analytics?.postBreakdown?.cumulative;
  const postLegend = [
    { key: "public", label: "Công khai", value: cumulative?.publicPosts ?? 0, color: "green" },
    { key: "private", label: "Cá nhân", value: cumulative?.privatePosts ?? 0, color: "indigo" },
    { key: "hidden", label: "Đã ẩn", value: cumulative?.deletedOrHiddenPosts ?? 0, color: "red" },
  ] as const;
  const transactions = [
    { label: "Đã thanh toán", value: analytics?.revenue.paidCount, icon: "check", tone: "success" },
    { label: "Chờ thanh toán", value: analytics?.revenue.pendingCount, icon: "activity", tone: "warning" },
    { label: "Thất bại", value: analytics?.revenue.failedCount, icon: "close", tone: "danger" },
  ] as const;
  const firstLoading = !usersKnown && !analytics && (usersResource.loading || analyticsResource.loading);

  return <div className="directory-content"><div className={s.dashboard} data-testid="admin-dashboard" data-analytics="dashboard" data-dashboard-role="admin">

    {usersResource.error && <div className={s.error} role="alert"><span>Chưa cập nhật được tài khoản. {usersResource.error}</span><Button variant="soft" onClick={() => void usersResource.refresh()}>Thử lại tài khoản</Button></div>}
    {analyticsResource.error && <div className={s.error} role="alert"><span>Chưa cập nhật được thống kê. {analyticsResource.error}</span><Button variant="soft" onClick={() => void analyticsResource.refresh()}>Thử lại thống kê</Button></div>}
    <OperationsDialog open={operationsOpen} onOpenChange={setOperationsOpen} periodLabel={periodLabel} breakdown={analytics?.operationBreakdown}
      weekly={timeframe === "week"} operations={operations} details={operationDetails} rows={operationRows}
      refreshing={Boolean(analyticsResource.refreshing)} onRetry={() => void analyticsResource.refresh()} />
    {firstLoading ? <DashboardLoadingSkeleton cards={4} label="Đang tải tổng quan hệ thống…" /> : <>
      <AccountMetrics usersKnown={usersKnown} total={users.length} locked={locked} managers={managers.length} />

    <RefreshButton disabled={refreshing} onClick={() => void refresh()} />
      <div className={s.grid} data-admin-identity>        <RolesPanel users={users} usersKnown={usersKnown} loading={Boolean(usersResource.loading)} postLegend={cumulative ? postLegend : null} />        <ManagersPanel managers={managers} usersKnown={usersKnown} loading={Boolean(usersResource.loading)} /></div>
      <details className="admin-platform-details"><summary>Hoạt động nền tảng và giao dịch <span>Xem thống kê bổ sung</span></summary>    <div className={s.periodBar}><span>Chỉ số trong kỳ</span><SegmentedControl.Root size="2" radius="full" value={timeframe} onValueChange={value => setTimeframe(value as "week" | "month")} aria-label="Khoảng thời gian"><SegmentedControl.Item value="week">Tuần này</SegmentedControl.Item><SegmentedControl.Item value="month">Tháng này</SegmentedControl.Item></SegmentedControl.Root></div><PeriodSummary periodLabel={periodLabel} posts={posts} operations={operations} revenue={revenue} canOpen={Boolean(analytics)} onOpen={() => setOperationsOpen(true)} /><div className={s.grid}>        <RevenuePanel analytics={analytics} loading={Boolean(analyticsResource.loading)} timeline={timeline} maxAmount={maxAmount} plans={plans} />        <TransactionsPanel analytics={analytics} loading={Boolean(analyticsResource.loading)} transactions={transactions} recent={recent} /></div></details>
    </>}
  </div></div>;
}
