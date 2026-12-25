import { Link } from "react-router-dom";
import { ShimmerText } from "./Shimmer";
import s from "./Figures.module.css";

export type Figure = Readonly<{
  label: string;
  /** Left out while unknown: a dash is shown. */
  value?: string | number | null;
  /** Reads on from the value: "/ 25", "chủ đề". */
  unit?: string;
  /** Only what the label and value do not already say. */
  note?: string;
  /** Something here waits for the reader. */
  attention?: boolean;
  to?: string;
}>;

/** The numbers of a page as one line of text above its list (studio-keep: outside the studio reset). `flush` leaves the spacing to a parent that has its own. */
export default function Figures({ items, label, loading = false, flush = false }: Readonly<{ items: readonly Figure[]; label: string; loading?: boolean; flush?: boolean }>) {
  const shown = (value: Figure["value"]) => {
    if (loading) return <ShimmerText width="2.5em" />;
    return typeof value === "number" ? value.toLocaleString("vi-VN", { maximumFractionDigits: 1 }) : value ?? "—";
  };
  return <dl className={"studio-keep " + s.figures + (flush ? " " + s.flush : "")} aria-label={label}>
    {items.map(item => <div key={item.label}>
      <dt>{item.to ? <Link to={item.to}>{item.label}</Link> : item.label}</dt>
      <dd className={item.attention && !loading ? s.attention : undefined}>{shown(item.value)}{!loading && (item.unit || item.note) && <small>{item.unit && " " + item.unit}{item.note && " · " + item.note}</small>}</dd>
    </div>)}
  </dl>;
}
