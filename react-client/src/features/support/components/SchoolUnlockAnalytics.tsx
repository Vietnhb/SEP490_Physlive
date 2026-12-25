import Figures from "../../../shared/ui/Figures";
import { ShimmerChart } from "../../../shared/ui/Shimmer";
import s from "../styles/SchoolUnlockRequests.module.css";
export type SchoolAppealStatistics = {
  pending: number; oldestPendingDays: number | null; approved30Days: number; rejected30Days: number;
  averageResolutionDays: number | null; months: { month: string; count: number }[];
};
const fmt = (n: number) => n.toLocaleString("vi-VN", { maximumFractionDigits: 1 });
export function UnlockStatistics({ data, loading }: Readonly<{ data?: SchoolAppealStatistics; loading: boolean }>) {
  const oldest = data?.oldestPendingDays;
  return <Figures label="Thống kê yêu cầu mở khóa toàn trường" loading={loading} items={[
    { art: "wait", label: "Chờ xử lý", value: data?.pending, note: oldest != null && oldest >= 1 ? `cũ nhất ${fmt(oldest)} ngày` : undefined, attention: Boolean(data?.pending) },
    { art: "unlock", label: "Đã mở khóa trong 30 ngày", value: data?.approved30Days },
    { art: "lock", label: "Từ chối trong 30 ngày", value: data?.rejected30Days },
    ...(data?.averageResolutionDays == null && !loading ? [] : [{ art: "time" as const, label: "Xử lý trung bình", value: `${fmt(data?.averageResolutionDays ?? 0)} ngày` }]),
  ]} />;
}
export function UnlockMonthlyChart({ data, loading }: Readonly<{ data?: SchoolAppealStatistics; loading: boolean }>) {
  const max = Math.max(1, ...(data?.months.map(item => item.count) ?? []));
  return <section className={s.monthlyCard}><div className={s.chartHeading}><h2>Yêu cầu theo tháng</h2><span>6 tháng gần nhất</span></div>{data ? <>
    <div className={s.monthBars} role="img" aria-label={data.months.map(item => `Tháng ${item.month.slice(5,7)}/${item.month.slice(0,4)}: ${item.count} yêu cầu`).join("; ")}>{data.months.map((item,index) => <div className={s.monthColumn} key={item.month} title={`Tháng ${item.month.slice(5,7)}/${item.month.slice(0,4)}: ${fmt(item.count)} yêu cầu`}><span>{fmt(item.count)}</span><div className={s.monthBar} data-current={index === data.months.length - 1} style={{ height: `${item.count / max * 100}px` }} /><small>T{Number(item.month.slice(5,7))}</small></div>)}</div>
    {data.months.every(item => item.count === 0) && <p className={s.chartEmpty}>Chưa có yêu cầu trong 6 tháng gần nhất.</p>}
  </> : <div className={s.chartEmpty}>{loading ? <ShimmerChart height={150} label="Đang tải biểu đồ…" /> : "Chưa tải được số liệu."}</div>}</section>;
}
