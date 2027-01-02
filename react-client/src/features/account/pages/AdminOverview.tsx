import { failedLoads } from "../../../shared/hooks/failedLoad";
import LoadFailed from "../../../shared/ui/LoadFailed";
import { useState, type ReactNode } from "react";
import { Badge, SegmentedControl } from "@radix-ui/themes";
import { Link } from "react-router-dom";
import type { AccountPage } from "../../../shared/api/page";
import { ROLE_LABELS, type RoleType } from "../../../shared/auth/roles";
import type { User } from "../../../shared/auth/types";
import { useResource } from "../../../shared/hooks/operationsData";
import Figures from "../../../shared/ui/Figures";
import LoadedContent from "../../../shared/ui/LoadedContent";
import { Button } from "../../../shared/ui/ManagementUI";
import PageArt from "../../../shared/ui/PageArt";
import RefreshButton from "../../../shared/ui/RefreshButton";
import { ShimmerBars, ShimmerChart, ShimmerRows } from "../../../shared/ui/Shimmer";
import type { AdminAnalytics } from "../api/userApi";
import AccountStatusBadge from "../components/AccountStatusBadge";
import s from "./Admin.module.css";
import { dayText } from "../../../shared/lib/dateText";

type Revenue = AdminAnalytics["revenue"];
const ROLE_ORDER: RoleType[] = ["STUDENT", "STAFF", "SCHOOL", "REVIEWER", "MANAGER", "ADMIN"];
const number = (value: number) => value.toLocaleString("vi-VN");
const money = (value: number) => number(value) + " ₫";
const compactMoney = (value: number) => new Intl.NumberFormat("vi-VN", { style: "currency", currency: "VND", notation: "compact", maximumFractionDigits: 1 }).format(value);
const day = (value: string) => dayText(value);
const PAYMENT: Record<string, { label: string; color: "green" | "red" }> = {
  PAID: { label: "Đã thanh toán", color: "green" }, FAILED: { label: "Thất bại", color: "red" },
};

function Panel({ title, aside, children }: Readonly<{ title: string; aside?: ReactNode; children: ReactNode }>) {
  return <section className={s.panel} aria-label={title}><header className={s.panelHead}><h2>{title}</h2>{aside}</header>{children}</section>;
}

/** Each role's share of the accounts; a role opens its accounts. */
function Roles({ counts }: Readonly<{ counts: Record<string, number> }>) {
  const most = Math.max(1, ...ROLE_ORDER.map(role => counts[role] ?? 0));
  return <ul className={s.bars}>{ROLE_ORDER.map(role => <li key={role}><Link to={"/admin/users?role=" + role}>
    <span>{ROLE_LABELS[role]}</span><strong>{number(counts[role] ?? 0)}</strong>
    <span className={s.track}><i style={{ width: (counts[role] ?? 0) / most * 100 + "%" }} /></span>
  </Link></li>)}</ul>;
}

function RevenueChart({ timeline }: Readonly<{ timeline: Revenue["timeline"] }>) {
  const most = Math.max(1, ...timeline.map(point => point.amountVnd));
  return <figure className={s.chart} role="img" /* NOSONAR: figure drawn from data, an <img> cannot hold it */ aria-label={timeline.map(point => point.period + ": " + money(point.amountVnd)).join("; ")}>
    {timeline.map(point => <div key={point.period} title={money(point.amountVnd)}>
      <b>{compactMoney(point.amountVnd)}</b><span className={s.column}><i style={{ height: point.amountVnd / most * 100 + "%" }} /></span><small>{point.period}</small>
    </div>)}
  </figure>;
}

function PlanRevenue({ revenue }: Readonly<{ revenue: Revenue }>) {
  return <ul className={s.bars}>{revenue.byPlan.map(plan => {
    const share = revenue.totalVnd ? Math.round(plan.amountVnd / revenue.totalVnd * 100) : 0;
    return <li key={plan.planCode}><div>
      <span>{plan.name} <small>{number(plan.count)} giao dịch · {share}%</small></span><strong>{money(plan.amountVnd)}</strong>
      <span className={s.track}><i style={{ width: share + "%" }} /></span>
    </div></li>;
  })}</ul>;
}

/** The whole platform on one page: its accounts, what happened in the period, its revenue. */
export default function AdminOverviewPage() {
  const [period, setPeriod] = useState<"weekly" | "monthly">("weekly");
  const operators = useResource<AccountPage<User>>("/admin/users/page?page=0&size=6&role=MANAGER");
  const analytics = useResource<AdminAnalytics>("/admin/analytics");
  const counts = operators.data?.counts;
  const data = analytics.data;
  const revenue = data?.revenue;
  const weekly = period === "weekly";
  const activity = data?.operationBreakdown;
  const done = activity?.[period];
  const problem = operators.error || analytics.error;
  const refresh = () => { void operators.refresh(); void analytics.refresh(); };

  const failed = failedLoads(operators, analytics);
  if (failed.length) return <div className={s.page}><LoadFailed title="Tổng quan hệ thống" parts={failed} /></div>;
  return <div className={s.page} data-testid="admin-dashboard">
    <RefreshButton disabled={operators.refreshing || analytics.refreshing} onClick={refresh} />
    <header className={s.heading}><h1>Tổng quan hệ thống</h1><PageArt name="system" /></header>
    {problem && <div className={s.problem} role="alert"><span>{problem}</span><Button onClick={refresh}>Thử lại</Button></div>}

    <Figures flush label="Tài khoản" loading={operators.loading} items={[
      { art: "students", label: "Tổng tài khoản", value: counts?.total, to: "/admin/users" },
      { art: "school", label: "Tài khoản quản lý trường", value: counts?.SCHOOL, to: "/admin/users?role=SCHOOL" },
      { art: "operator", label: "Tài khoản vận hành", value: counts?.MANAGER, to: "/admin/users?role=MANAGER" },
      { art: "lock", label: "Đang tạm khóa", value: counts?.suspended, attention: Boolean(counts?.suspended), to: "/admin/users?status=SUSPENDED" },
    ]} />

    <div className={s.band}>
      <div><h2>Hoạt động {weekly ? "tuần này" : "tháng này"}</h2>
        {activity && <p>{day(weekly ? activity.weekStart : activity.monthStart)} – {day(activity.measuredAt)}</p>}</div>
      <SegmentedControl.Root size="2" value={period} onValueChange={value => setPeriod(value as "weekly" | "monthly")} aria-label="Khoảng thời gian">
        <SegmentedControl.Item value="weekly">Tuần này</SegmentedControl.Item><SegmentedControl.Item value="monthly">Tháng này</SegmentedControl.Item>
      </SegmentedControl.Root>
    </div>
    <Figures flush label="Hoạt động trong kỳ" loading={analytics.loading} items={[
      { art: "sim", label: "Mô phỏng mới", value: weekly ? data?.postsThisWeek : data?.postsThisMonth },
      { art: "run", label: "Lượt mô phỏng đã lưu", value: done?.simulationRuns },
      { art: "handed", label: "Bài đã nộp", value: done?.submissions },
      { art: "grade", label: "Bài đã chấm", value: done?.gradedSubmissions },
      { art: "money", label: "Doanh thu", value: revenue && compactMoney(weekly ? revenue.weeklyVnd : revenue.monthlyVnd) },
    ]} />

    <div className={s.split}>
      <div className={s.stack}>
        <Panel title="Doanh thu 4 tuần gần nhất" aside={revenue && <span>Tổng từ trước đến nay {money(revenue.totalVnd)}</span>}>
          <LoadedContent loading={analytics.loading} empty={!revenue?.timeline.length} loadingView={<ShimmerChart height={210} label="Đang tải doanh thu…" />}
            emptyView={<p className={s.muted}>Chưa có số liệu doanh thu.</p>}>{() => <RevenueChart timeline={revenue!.timeline} />}</LoadedContent>
          {Boolean(revenue?.byPlan.length) && <><h3>Theo gói dịch vụ</h3><PlanRevenue revenue={revenue!} /></>}
        </Panel>
        <Panel title="Giao dịch gần nhất" aside={revenue && <span>{number(revenue.paidCount)} đã thanh toán · {number(revenue.pendingCount)} đang chờ · {number(revenue.failedCount)} thất bại</span>}>
          <LoadedContent loading={analytics.loading} empty={!revenue?.recentTransactions.length} loadingView={<ShimmerRows rows={5} label="Đang tải giao dịch…" />}
            emptyView={<p className={s.muted}>Chưa có giao dịch nào.</p>}>{() => <ul className={s.rows}>{revenue!.recentTransactions.slice(0, 5).map(item => {
              const state = PAYMENT[item.status] ?? { label: "Chờ thanh toán", color: "amber" as const };
              return <li key={item.id}><span><strong title={item.schoolName}>{item.schoolName}</strong><small>{item.planName} · {day(item.createdAt)}</small></span>
                <span className={s.amount}>{money(item.amountVnd)}<Badge color={state.color}>{state.label}</Badge></span></li>;
            })}</ul>}</LoadedContent>
        </Panel>
      </div>
      <div className={s.stack}>
        <Panel title="Tài khoản theo vai trò">
          <LoadedContent loading={operators.loading} empty={!counts} loadingView={<ShimmerBars rows={6} label="Đang tải tài khoản…" />}
            emptyView={<p className={s.muted}>Chưa tải được số liệu tài khoản.</p>}>{() => <Roles counts={counts!} />}</LoadedContent>
        </Panel>
        <Panel title="Tài khoản vận hành" aside={<Link className={s.link} to="/admin/users?role=MANAGER">Quản lý</Link>}>
          <LoadedContent loading={operators.loading} empty={!operators.data?.items.length} loadingView={<ShimmerRows rows={4} label="Đang tải tài khoản vận hành…" />}
            emptyView={<p className={s.muted}>Chưa có tài khoản vận hành nào.</p>}>{() => <ul className={s.rows}>{operators.data!.items.map(user =>
              <li key={user.id}><span><strong>{user.fullName || user.email}</strong><small>{user.email}</small></span><AccountStatusBadge user={user} /></li>)}</ul>}</LoadedContent>
        </Panel>
      </div>
    </div>
  </div>;
}
