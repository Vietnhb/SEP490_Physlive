import { ShimmerChart, ShimmerLines, ShimmerText } from "../../../shared/ui/Shimmer";
import { useId } from "react";
import type { Assignment } from "../../../shared/types/physlive";
import s from "./StudentHome.module.css";

type Props = { assignments: Assignment[]; loading: boolean; error: string; onSelect: (item: Assignment) => void };
const number = (value: number) => value.toLocaleString("vi-VN", { maximumFractionDigits: 2 });
const outOfTen = (item: Assignment) => item.score! / (item.maxScore ?? 10) * 10;
const chronological = (a: Assignment, b: Assignment) => Date.parse(a.completedAt || a.assignedAt) - Date.parse(b.completedAt || b.assignedAt);

/** The average and the last five confirmed scores, oldest to newest. */
export function StudentLearningResults({ assignments, loading, error, onSelect }: Readonly<Props>) {
  const id = useId();
  if (loading) return <section className={s.panel} aria-label="Điểm của tôi">
    <div className={s.scoreHead}><div><h2>Điểm của tôi</h2><p><ShimmerText width="14em" label="Đang tải điểm…" /></p></div><strong><ShimmerText width="1.6em" /></strong></div>
    <div className={s.waiting}><ShimmerChart height={188} columns={5} /></div>
    <div className={s.waiting}><ShimmerLines lines={5} /></div></section>;
  if (error) return null;
  const graded = assignments.filter(item => item.gradingStatus === "TEACHER_CONFIRMED" && item.score != null && Number.isFinite(item.score) && (item.maxScore ?? 10) > 0 && !item.retryAllowed).sort(chronological);
  const average = graded.length ? graded.reduce((sum, item) => sum + outOfTen(item), 0) / graded.length : null;
  const recent = graded.slice(-5);
  const points = recent.map((item, i) => ({ item, value: outOfTen(item), x: recent.length === 1 ? 230 : 40 + i * 390 / (recent.length - 1), y: 150 - Math.max(0, Math.min(10, outOfTen(item))) * 12 }));
  const path = points.map((point, i) => (i ? "L" : "M") + point.x + " " + point.y).join(" ");
  return <section className={s.panel} aria-label="Điểm của tôi">
    <div className={s.scoreHead}><div><h2>Điểm của tôi</h2><p>{average == null ? "Điểm hiện sau khi giáo viên xác nhận." : `Trung bình ${graded.length} bài đã chấm, thang 10`}</p></div>
      {average != null && <strong>{number(average)}</strong>}</div>
    {points.length > 0 && <>
      <svg className={s.chart} viewBox="0 0 460 176" role="img" /* NOSONAR: inline chart drawn from data, an <img> cannot hold it */ aria-label={points.map(({ item, value }) => `${item.title}: ${number(value)}/10`).join("; ")}>
        <defs><linearGradient id={id} x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="var(--accent)" stopOpacity=".2" /><stop offset="100%" stopColor="var(--accent)" stopOpacity="0" /></linearGradient></defs>
        {[0, 5, 10].map(value => <g key={value}><line x1="28" x2="446" y1={150 - value * 12} y2={150 - value * 12} /><text x="18" y={154 - value * 12} textAnchor="end">{value}</text></g>)}
        {points.length > 1 && <><path d={`${path} L${points.at(-1)!.x} 150 L40 150 Z`} fill={`url(#${id})`} /><path d={path} className={s.chartLine} /></>}
        {points.map(({ item, value, x, y }, i) => <g key={item.id}><circle cx={x} cy={y} r="5"><title>{`${item.title}: ${number(value)}/10`}</title></circle><text x={x} y={y - 11} textAnchor="middle" className={s.chartValue}>{number(value)}</text><text x={x} y="170" textAnchor="middle">{i + 1}</text></g>)}
      </svg>
      <ol className={s.scoreList}>{recent.map(item => <li key={item.id}><button type="button" title={item.title} onClick={() => onSelect(item)}>{item.title}</button></li>)}</ol>
    </>}
  </section>;
}
