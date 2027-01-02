import DateField from "../../../shared/ui/DateField";
import { failedLoads } from "../../../shared/hooks/failedLoad";
import LoadFailed from "../../../shared/ui/LoadFailed";
import { TableLoadingSkeleton, type TableShape } from "../../../shared/ui/LoadingSkeleton";
import { ShimmerBar, ShimmerChart, ShimmerRing, ShimmerRows } from "../../../shared/ui/Shimmer";
import { useResource } from "../../../shared/hooks/operationsData";
import { useDebouncedValue } from "../../../shared/hooks/useDebouncedValue";
import type { DataPage } from "../../../shared/api/page";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Button as ThemeButton, Select, TextField } from "@radix-ui/themes";
import { apiMessage } from "../../../shared/lib/apiError";
import LearningIcon from "../../../shared/ui/LearningIcon";
import { ErrorNotice } from "../../../shared/ui/ManagementUI";
import PageActions from "../../../shared/layout/PageActions";
import {
  reconcileAdminPayment,
  type AdminPayment,
  type PaymentAnalytics,
  type PaymentPeriod,
  type PaymentPeriodFilter,
  type PaymentStatus,
} from "../api/billingApi";
import styles from "./AdminPayments.module.css";
import { usePlanNames } from "../../../shared/hooks/usePlanNames";
import { adminPlans } from "../api/billingApi";
import { paymentPurposeLabel } from "../model/paymentPurpose";
import RefreshButton from "../../../shared/ui/RefreshButton";
import { dayTimeText } from "../../../shared/lib/dateText";
import { useNarrowScreen } from "../../../shared/hooks/useNarrowScreen";

const STATUS_CONFIG: Record<PaymentStatus, { label: string; className: string; color: string }> = {
  PAID: { label: "Đã thanh toán", className: styles.paid, color: "#059669" },
  PENDING: { label: "Chờ thanh toán", className: styles.pending, color: "#d97706" },
  REQUIRES_REVIEW: { label: "Cần đối soát", className: styles.review, color: "#7c3aed" },
  FAILED: { label: "Thanh toán thất bại", className: styles.failed, color: "#dc2626" },
};

/** Waiting for VNPAY, or set aside because VNPAY could not be asked; one already paid is not asked about again. */
const canReconcile = (item: { status: string; paidAt?: string | null }) => item.status === "PENDING" || item.status === "REQUIRES_REVIEW" && !item.paidAt;
const PAGE_SIZES = [10, 25, 50] as const;
const MONTHS = Array.from({ length: 12 }, (_, index) => index + 1);
const QUARTERS = [1, 2, 3, 4] as const;

function normalizeStatus(status: string): PaymentStatus {
  const normalized = (status || "").toUpperCase();
  if (normalized === "PAID" || normalized === "PENDING" || normalized === "REQUIRES_REVIEW") return normalized;
  return "FAILED";
}

function formatVnd(value: number) {
  return `${value.toLocaleString("vi-VN")} ₫`;
}

function compactVnd(value: number) {
  if (value >= 1_000_000_000) return `${(value / 1_000_000_000).toLocaleString("vi-VN", { maximumFractionDigits: 1 })} tỷ`;
  if (value >= 1_000_000) return `${(value / 1_000_000).toLocaleString("vi-VN", { maximumFractionDigits: 1 })} tr`;
  if (value >= 1_000) return `${(value / 1_000).toLocaleString("vi-VN", { maximumFractionDigits: 0 })} nghìn`;
  return value.toLocaleString("vi-VN");
}

function periodDescription(filter: PaymentPeriodFilter) {
  if (filter.period === "DAY") return `Ngày ${filter.date?.split("-").reverse().join("/") ?? ""}`;
  if (filter.period === "MONTH") return `Tháng ${filter.month}/${filter.year}`;
  if (filter.period === "QUARTER") return `Quý ${filter.quarter}/${filter.year}`;
  return `Năm ${filter.year}`;
}

/** How finely the trend chart splits the chosen period. */
function periodGranularity(period: PaymentPeriod) {
  if (period === "DAY") return "Chi tiết theo giờ trong ngày";
  if (period === "MONTH") return "Chi tiết theo ngày trong tháng";
  if (period === "QUARTER") return "Chi tiết theo tháng trong quý";
  return "Chi tiết theo tháng trong năm";
}

function RevenueTrendChart({ data }: Readonly<{ data: PaymentAnalytics["trend"] }>) {
  const [active, setActive] = useState<number | null>(null);
  const narrow = useNarrowScreen();
  const hasRevenue = data.some(point => point.revenueVnd > 0);
  if (!hasRevenue) return <div className={styles.chartEmpty}><LearningIcon name="chart" /><strong>Chưa có doanh thu trong kỳ</strong><span>Biểu đồ sẽ xuất hiện khi có giao dịch đã thanh toán.</span></div>;

  const width = narrow ? 420 : 960;
  const height = 280;
  const margin = { top: 18, right: 24, bottom: 42, left: narrow ? 56 : 74 };
  const plotWidth = width - margin.left - margin.right;
  const plotHeight = height - margin.top - margin.bottom;
  const max = Math.max(...data.map(point => point.revenueVnd), 1);
  const x = (index: number) => margin.left + (data.length === 1 ? plotWidth / 2 : (index / (data.length - 1)) * plotWidth);
  const y = (value: number) => margin.top + plotHeight - (value / max) * plotHeight;
  const points = data.map((point, index) => `${x(index)},${y(point.revenueVnd)}`).join(" ");
  const labelStep = Math.max(1, Math.ceil(data.length / (narrow ? 5 : 8)));
  const activePoint = active == null ? null : data[active];

  return <div className={styles.trendChart}>
    <svg viewBox={`0 0 ${width} ${height}`} role="img" /* NOSONAR: inline chart drawn from data, an <img> cannot hold it */ aria-label="Biểu đồ xu hướng doanh thu">
      {[0, 0.25, 0.5, 0.75, 1].map(ratio => {
        const gridY = margin.top + plotHeight - ratio * plotHeight;
        return <g key={ratio}><line x1={margin.left} x2={width - margin.right} y1={gridY} y2={gridY} className={styles.gridLine} /><text x={margin.left - 12} y={gridY + 4} textAnchor="end" className={styles.axisLabel}>{compactVnd(max * ratio)}</text></g>;
      })}
      <polyline points={points} className={styles.revenueAreaLine} />
      {data.map((point, index) => <g key={point.key}>
        {(index % labelStep === 0 || index === data.length - 1) && <text x={x(index)} y={height - 12} textAnchor="middle" className={styles.axisLabel}>{point.label}</text>}
        <circle cx={x(index)} cy={y(point.revenueVnd)} r={active === index ? 7 : 4} className={styles.revenuePoint} tabIndex={0} aria-label={`${point.label}: ${formatVnd(point.revenueVnd)}`} onMouseEnter={() => setActive(index)} onMouseLeave={() => setActive(null)} onFocus={() => setActive(index)} onBlur={() => setActive(null)} />
      </g>)}
    </svg>
    {activePoint && <div className={styles.chartTooltip} style={{ left: `${(x(active ?? 0) / width) * 100}%`, top: `${(y(activePoint.revenueVnd) / height) * 100}%` }}><strong>{activePoint.label}</strong><span>{formatVnd(activePoint.revenueVnd)}</span><small>{activePoint.transactions} giao dịch thành công</small></div>}
  </div>;
}

function PackageRevenueChart({ data, total }: Readonly<{ data: PaymentAnalytics["packages"]; total: number }>) {
  const planName = usePlanNames(adminPlans);
  if (data.length === 0) return <div className={styles.chartEmpty}><LearningIcon name="chart" /><strong>Chưa có doanh thu theo gói</strong><span>Không có giao dịch thành công trong kỳ.</span></div>;
  const max = Math.max(...data.map(item => item.revenueVnd), 1);
  return <div className={styles.packageList}>{data.map(item => <div key={item.planCode} className={styles.packageRow}>
    <div><strong>{planName(item.planCode)}</strong><span>{item.transactions} giao dịch · {total === 0 ? 0 : Math.round((item.revenueVnd / total) * 100)}%</span></div>
    <div className={styles.packageValue}>{formatVnd(item.revenueVnd)}</div>
    <div className={styles.barTrack}><span style={{ width: `${Math.max(3, (item.revenueVnd / max) * 100)}%` }} /></div>
  </div>)}</div>;
}

function StatusDonut({ data }: Readonly<{ data: PaymentAnalytics["statuses"] }>) {
  const total = data.reduce((sum, item) => sum + item.transactions, 0);
  if (total === 0) return <div className={styles.chartEmpty}><LearningIcon name="activity" /><strong>Chưa có giao dịch trong kỳ</strong><span>Phân bổ trạng thái sẽ xuất hiện tại đây.</span></div>;
  const percentages = data.map(item => (item.transactions / total) * 100);
  const segments = data.map((item, index) => {
    const start = percentages.slice(0, index).reduce((sum, value) => sum + value, 0);
    const end = start + percentages[index];
    return `${STATUS_CONFIG[item.status].color} ${start}% ${end}%`;
  }).join(", ");
  return <div className={styles.donutLayout}>
    <div className={styles.donut} style={{ background: `conic-gradient(${segments})` }} role="img" aria-label={`Phân bổ ${total} giao dịch`}><div><strong>{total}</strong><span>Giao dịch</span></div></div>
    <div className={styles.legend}>{data.map(item => <div key={item.status}><i style={{ background: STATUS_CONFIG[item.status].color }} /><span>{STATUS_CONFIG[item.status].label}</span><strong>{item.transactions}</strong><small>{Math.round((item.transactions / total) * 100)}%</small></div>)}</div>
  </div>;
}

const TRANSACTION_SHAPE: TableShape = { widths: [15.3, 26.5, 11.5, 13.1, 12.5, 13.7, 7.4], right: [3], head: 65, headSize: 12, tinted: true, pad: 20, rowHeight: 97, footer: 62, phone: { card: 190 } };
const TRANSACTION_COLUMNS = ["Trường học", "Người đại diện", "Gói dịch vụ", "Số tiền", "Trạng thái", "Thời gian", "Thao tác"];

/** The page's own panels, titled as they will be, until the figures arrive. */
function AnalysisLoading({ period, rows }: Readonly<{ period: string; rows: number }>) {
  const heading = (title: string, note: string) => <div className={styles.panelHeading}><div><h2>{title}</h2><p>{note}</p></div></div>;
  return <>
    <div className={styles.analysisGrid} data-payment-analysis>
      <section className={`${styles.panel} ${styles.trendPanel}`}>{heading("Xu hướng doanh thu", "Doanh thu từ giao dịch đã thanh toán · " + period)}<ShimmerChart height={330} label="Đang tải biểu đồ doanh thu…" /></section>
      <aside className={styles.insightGrid} data-payment-breakdowns>
        <section data-panel className={styles.panel}>{heading("Doanh thu theo gói", "Sắp xếp theo doanh thu giảm dần")}<ShimmerRows rows={3} rowHeight={52} /></section>
        <section data-panel className={styles.panel}>{heading("Trạng thái giao dịch", "Phân bổ trong cùng phạm vi thời gian")}<ShimmerRing size={104} rows={4} /></section>
      </aside>
    </div>
    <section className={`${styles.panel} ${styles.transactionsPanel}`}>{heading("Danh sách giao dịch", period + " · Doanh thu chỉ tính giao dịch đã thanh toán")}
      <div className={styles.transactionFilters}><ShimmerBar width="min(560px, 60%)" height={40} /><ShimmerBar width="min(320px, 36%)" height={40} /></div>
      <TableLoadingSkeleton headers={TRANSACTION_COLUMNS} rows={rows} {...TRANSACTION_SHAPE} label="Đang tải danh sách giao dịch…" /></section>
  </>;
}

export default function AdminPayments() {
  const planName = usePlanNames(adminPlans);
  const [initialNow] = useState(() => new Date());
  const [period, setPeriod] = useState<PaymentPeriod>("YEAR");
  const [year, setYear] = useState(initialNow.getFullYear());
  const [month, setMonth] = useState(initialNow.getMonth() + 1);
  const [quarter, setQuarter] = useState(Math.floor(initialNow.getMonth() / 3) + 1);
  const [date, setDate] = useState(() => `${initialNow.getFullYear()}-${String(initialNow.getMonth() + 1).padStart(2, "0")}-${String(initialNow.getDate()).padStart(2, "0")}`);
  const [error, setError] = useState("");
  const [reconcilingId, setReconcilingId] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<"ALL" | PaymentStatus>("ALL");
  const [query, setQuery] = useState("");
  const [pageSize, setPageSize] = useState<number>(10);
  const [page, setPage] = useState(1);
  const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone || "Asia/Ho_Chi_Minh";
  const filter = useMemo<PaymentPeriodFilter>(() => ({ period, year, month, quarter, date, timezone }), [date, month, period, quarter, timezone, year]);
  const years = useMemo(() => Array.from({ length: 11 }, (_, index) => initialNow.getFullYear() - index), [initialNow]);

  const search = useDebouncedValue(query);
  const periodParams = new URLSearchParams(Object.entries(filter).filter(([, value]) => value !== undefined).map(([key, value]) => [key, String(value)])).toString();
  const transactions = useResource<DataPage<AdminPayment>>(`/admin/payments/page?${periodParams}&page=${page - 1}&size=${pageSize}&status=${activeTab}&query=${encodeURIComponent(search)}`);
  const report = useResource<PaymentAnalytics>(`/admin/payment-analytics?${periodParams}`);
  const items = transactions.data?.items ?? [];
  const analytics = report.data ?? null;
  const loading = report.loading || transactions.loading;
  const load = () => { transactions.refresh(); report.refresh(); };
  useEffect(() => { setPage(1); setActiveTab("ALL"); }, [period, year, month, quarter, date]);

  const reconcile = async (id: string) => {
    setReconcilingId(id);
    try {
      await reconcileAdminPayment(id);
      load();
    } catch (err) {
      setError(apiMessage(err, "Không thể đối soát giao dịch."));
    } finally {
      setReconcilingId(null);
    }
  };

  const statusCount = useCallback((status: PaymentStatus) => analytics?.statuses.find(item => item.status === status)?.transactions ?? 0, [analytics]);
  const total = transactions.data?.totalElements ?? 0;
  const pageCount = Math.max(1, transactions.data?.totalPages ?? 1);
  const currentPage = transactions.data ? transactions.data.page + 1 : page;
  const pageStart = (currentPage - 1) * pageSize;
  const visibleItems = items;

  const kpis = analytics?.kpis;
  const peak = analytics?.trend.reduce<PaymentAnalytics["trend"][number] | null>((best, point) => !best || point.revenueVnd > best.revenueVnd ? point : best, null);
  const renderTrend = (data: PaymentAnalytics) => (
    <section className={`${styles.panel} ${styles.trendPanel}`}><div className={styles.panelHeading}><div><h2>Xu hướng doanh thu</h2><p>Doanh thu từ giao dịch đã thanh toán · {periodDescription(filter)}</p></div><span className={styles.periodBadge}>{periodGranularity(data.period)}</span></div><RevenueTrendChart key={`${period}-${date}-${year}-${month}-${quarter}`} data={data.trend} /><dl className={styles.trendSummary}><div><dt>Kỳ có doanh thu cao nhất</dt><dd>{peak && peak.revenueVnd > 0 ? peak.label : "Chưa có doanh thu"}</dd></div><div><dt>Giá trị TB / giao dịch đã thanh toán</dt><dd>{data.kpis.paidTransactions ? formatVnd(Math.round(data.kpis.grossPaidVnd / data.kpis.paidTransactions)) : "—"}</dd></div><div><dt>Tỷ lệ giao dịch đã thanh toán</dt><dd>{data.kpis.totalTransactions ? (data.kpis.paidTransactions / data.kpis.totalTransactions * 100).toLocaleString("vi-VN", { maximumFractionDigits: 1 }) + "%" : "—"}</dd></div></dl></section>
  );

  const failed = failedLoads(report, transactions);
  if (failed.length) return <div className="admin-content"><LoadFailed title="Thanh toán" parts={failed} /></div>;
  return <div className="admin-content" data-analytics="report" data-report-design="payments">
    {(loading || analytics) && <section data-kpis data-payment-kpis data-skeleton={!analytics || undefined} className={styles.kpiGrid} aria-label={`Tổng quan ${periodDescription(filter)}`}>
        <article data-kpi className={styles.kpiCard}><div className={`${styles.kpiIcon} ${styles.blue}`}><LearningIcon name="chart" /></div><span>Doanh thu đã thanh toán</span><strong title={formatVnd(kpis?.grossPaidVnd ?? 0)}>{formatVnd(kpis?.grossPaidVnd ?? 0)}</strong><small>{periodDescription(filter)}</small></article>
        <article data-kpi className={styles.kpiCard}><div className={`${styles.kpiIcon} ${styles.green}`}><LearningIcon name="check" /></div><span>Đã thanh toán</span><strong>{kpis?.paidTransactions ?? 0}</strong><small>Giao dịch thành công</small></article>
        <article data-kpi className={styles.kpiCard}><div className={`${styles.kpiIcon} ${styles.amber}`}><LearningIcon name="activity" /></div><span>Chờ thanh toán</span><strong>{kpis?.pendingTransactions ?? 0}</strong><small>Đang chờ kết quả</small></article>
        <article data-kpi className={styles.kpiCard}><div className={`${styles.kpiIcon} ${styles.purple}`}><LearningIcon name="shield" /></div><span>Cần đối soát</span><strong>{kpis?.reviewTransactions ?? 0}</strong><small>Cần kiểm tra thêm</small></article>
        <article data-kpi className={styles.kpiCard}><div className={`${styles.kpiIcon} ${styles.red}`}><LearningIcon name="close" /></div><span>Thanh toán thất bại</span><strong>{kpis?.failedTransactions ?? 0}</strong><small>Không ghi nhận doanh thu</small></article>
      </section>}
    <header className={styles.pageHeader}>
      <div className={styles.headerActions}>
        <div className={styles.periodFilters} aria-label="Bộ lọc thời gian">
          <span>Phạm vi:</span>
          <Select.Root value={period} onValueChange={value => setPeriod(value as PaymentPeriod)}><Select.Trigger aria-label="Loại kỳ thống kê" /><Select.Content><Select.Item value="DAY">Theo ngày</Select.Item><Select.Item value="MONTH">Theo tháng</Select.Item><Select.Item value="QUARTER">Theo quý</Select.Item><Select.Item value="YEAR">Theo năm</Select.Item></Select.Content></Select.Root>
          {period === "DAY" && <DateField radix="2" aria-label="Chọn ngày thống kê doanh thu" value={date} min="2000-01-01" max="2100-12-31" onChange={value => { if (/^\d{4}-\d{2}-\d{2}$/.test(value) && value >= "2000-01-01" && value <= "2100-12-31") setDate(value); }} />}
          {period === "MONTH" && <Select.Root value={String(month)} onValueChange={value => setMonth(Number(value))}><Select.Trigger aria-label="Chọn tháng" /><Select.Content>{MONTHS.map(value => <Select.Item key={value} value={String(value)}>Tháng {value}</Select.Item>)}</Select.Content></Select.Root>}
          {period === "QUARTER" && <Select.Root value={String(quarter)} onValueChange={value => setQuarter(Number(value))}><Select.Trigger aria-label="Chọn quý" /><Select.Content>{QUARTERS.map(value => <Select.Item key={value} value={String(value)}>Quý {value}</Select.Item>)}</Select.Content></Select.Root>}
          {period !== "DAY" && <Select.Root value={String(year)} onValueChange={value => setYear(Number(value))}><Select.Trigger aria-label="Chọn năm" /><Select.Content>{years.map(value => <Select.Item key={value} value={String(value)}>{value}</Select.Item>)}</Select.Content></Select.Root>}
        </div>
        <PageActions><RefreshButton onClick={load} disabled={loading} /></PageActions>
      </div>
    </header>

    {(error || report.error || transactions.error) && <ErrorNotice error={error || report.error || transactions.error || ""} onRetry={load} />}
    {loading && !analytics && <AnalysisLoading period={periodDescription(filter)} rows={pageSize} />}
    {analytics && <>


      <div className={styles.analysisGrid} data-payment-analysis>{renderTrend(analytics)}

      <aside className={styles.insightGrid} data-payment-breakdowns>
        <section data-panel className={styles.panel}><div className={styles.panelHeading}><div><h2>Doanh thu theo gói</h2><p>Sắp xếp theo doanh thu giảm dần</p></div></div><PackageRevenueChart data={analytics.packages} total={analytics.kpis.grossPaidVnd} /></section>
        <section data-panel className={styles.panel}><div className={styles.panelHeading}><div><h2>Trạng thái giao dịch</h2><p>Phân bổ trong cùng phạm vi thời gian</p></div></div><StatusDonut data={analytics.statuses} /></section>
      </aside></div>

      <section className={`${styles.panel} ${styles.transactionsPanel}`}>
        <div className={styles.panelHeading}><div><h2>Danh sách giao dịch</h2><p>{periodDescription(filter)} · Doanh thu chỉ tính giao dịch đã thanh toán</p></div><span className={styles.resultCount}>{analytics.kpis.totalTransactions} giao dịch</span></div>
        <div className={styles.transactionFilters}>
          <div className={styles.tabs} role="tablist" aria-label="Lọc trạng thái thanh toán">
            <button type="button" role="tab" aria-selected={activeTab === "ALL"} onClick={() => { setActiveTab("ALL"); setPage(1); }}>Tất cả <span>{analytics.kpis.totalTransactions}</span></button>
            {(["PAID", "PENDING", "REQUIRES_REVIEW", "FAILED"] as PaymentStatus[]).map(status => <button key={status} type="button" role="tab" aria-selected={activeTab === status} data-tone={status.toLowerCase()} onClick={() => { setActiveTab(status); setPage(1); }}>{STATUS_CONFIG[status].label} <span>{statusCount(status)}</span></button>)}
          </div>
          <TextField.Root className={styles.search} type="search" maxLength={160} size="3" aria-label="Tìm giao dịch" placeholder="Tìm trường, email, gói hoặc mã giao dịch…" value={query} onChange={event => { setQuery(event.target.value); setPage(1); }}><TextField.Slot><LearningIcon name="search" /></TextField.Slot></TextField.Root>
        </div>

        {loading ? <TableLoadingSkeleton headers={TRANSACTION_COLUMNS} rows={pageSize} {...TRANSACTION_SHAPE} label="Đang cập nhật danh sách giao dịch…" /> : <>
          <div className={`${styles.desktopTable} admin-table-scroll`}><table className={`${styles.table} admin-table`}><thead><tr><th>Trường học</th><th>Người đại diện</th><th>Gói dịch vụ</th><th className={styles.amountColumn}>Số tiền</th><th>Trạng thái</th><th>Thời gian</th><th>Thao tác</th></tr></thead><tbody>
            {visibleItems.length === 0 ? <tr><td colSpan={7} className="admin-empty-table">Không có giao dịch phù hợp với bộ lọc hiện tại.</td></tr> : visibleItems.map(item => {
              const status = normalizeStatus(item.status); const config = STATUS_CONFIG[status]; const relevantTime = status === "PAID" && item.paidAt ? item.paidAt : item.createdAt;
              return <tr key={item.id}><td><strong>{item.schoolName || "Chưa xác định"}</strong><small className={styles.secondary}>Mã: {item.id.slice(0, 8).toUpperCase()}</small></td><td>{item.managerEmail || "—"}{item.byOperator && <small className={styles.secondary}>Vận hành PhysLive</small>}</td><td><strong>{planName(item.planCode)}</strong><small className={styles.secondary}>{item.byOperator ? "Vận hành tạo" : paymentPurposeLabel(item)}</small></td><td className={styles.amountColumn}><strong>{formatVnd(item.amountVnd)}</strong></td><td><span className={`${styles.status} ${config.className}`}>{config.label}</span></td><td><span>{dayTimeText(relevantTime)}</span><small className={styles.secondary}>{status === "PAID" && item.paidAt ? (item.byOperator ? "Ghi nhận ngoài VNPAY" : "Đã thanh toán") : "Khởi tạo"}</small></td><td>{canReconcile(item) ? <ThemeButton type="button" size="2" variant="ghost" loading={reconcilingId === item.id} disabled={reconcilingId !== null} onClick={() => void reconcile(item.id)}>Đối soát</ThemeButton> : <span className={styles.noAction}>—</span>}</td></tr>;
            })}
          </tbody></table></div>

          <div className={styles.mobileList}>{visibleItems.length === 0 ? <div className={styles.mobileEmpty}>Không có giao dịch phù hợp.</div> : visibleItems.map(item => { const status = normalizeStatus(item.status); const config = STATUS_CONFIG[status]; const relevantTime = status === "PAID" && item.paidAt ? item.paidAt : item.createdAt; return <article key={item.id} className={styles.mobilePayment}><div className={styles.mobilePaymentHeading}><div><strong>{item.schoolName || "Chưa xác định"}</strong><span>{item.managerEmail || "—"}</span></div><span className={`${styles.status} ${config.className}`}>{config.label}</span></div><dl><div><dt>Gói</dt><dd>{planName(item.planCode)} · {item.byOperator ? "Vận hành tạo" : paymentPurposeLabel(item)}</dd></div><div><dt>Số tiền</dt><dd>{formatVnd(item.amountVnd)}</dd></div><div><dt>Thời gian</dt><dd>{dayTimeText(relevantTime)}</dd></div><div><dt>Mã</dt><dd>{item.id.slice(0, 8).toUpperCase()}</dd></div></dl>{canReconcile(item) && <ThemeButton type="button" size="2" variant="soft" color="gray" loading={reconcilingId === item.id} disabled={reconcilingId !== null} onClick={() => void reconcile(item.id)}>Đối soát giao dịch</ThemeButton>}</article>; })}</div>

          <div className="admin-table-pagination"><span aria-live="polite">{total === 0 ? "0 giao dịch" : `Hiển thị ${pageStart + 1}–${Math.min(pageStart + pageSize, total)} / ${total} giao dịch`}</span><div><label>Số dòng/trang<Select.Root size="2" value={String(pageSize)} onValueChange={value => { setPageSize(Number(value)); setPage(1); }}><Select.Trigger aria-label="Số giao dịch trên mỗi trang" /><Select.Content>{PAGE_SIZES.map(size => <Select.Item key={size} value={String(size)}>{size}</Select.Item>)}</Select.Content></Select.Root></label><ThemeButton type="button" size="2" variant="soft" color="gray" disabled={currentPage <= 1} onClick={() => setPage(currentPage - 1)}>Trước</ThemeButton><span>Trang {currentPage}/{pageCount}</span><ThemeButton type="button" size="2" variant="soft" color="gray" disabled={currentPage >= pageCount} onClick={() => setPage(currentPage + 1)}>Sau</ThemeButton></div></div>
        </>}
      </section>
    </>}
  </div>;
}
