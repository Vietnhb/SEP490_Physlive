import { Link } from "react-router-dom";
import { ShimmerText } from "./Shimmer";
import s from "./Figures.module.css";

/** The symbols of public/studio/figures.svg. */
type FigureArt = "class" | "students" | "teacher" | "paper" | "handed" | "score" | "time" | "wait" | "work" | "done" | "alert" | "fail" | "school" | "money" | "balance" | "topic" | "chapter" | "lesson" | "run" | "token" | "calls" | "unlock" | "lock" | "sim" | "law" | "share" | "calendar" | "operator" | "grade";

export type Figure = Readonly<{
  art: FigureArt;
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

/** The numbers of a page, each beside its picture, above its list (studio-keep: outside the studio reset). `flush` leaves the spacing to a parent that has its own; `thirds` keeps three short numbers side by side on a phone. */
export default function Figures({ items, label, loading = false, flush = false, thirds = false }: Readonly<{ items: readonly Figure[]; label: string; loading?: boolean; flush?: boolean; thirds?: boolean }>) {
  const shown = (value: Figure["value"]) => {
    if (loading) return <ShimmerText width="2.5em" />;
    return typeof value === "number" ? value.toLocaleString("vi-VN", { maximumFractionDigits: 1 }) : value ?? "—";
  };
  return <dl className={"studio-keep " + s.figures + (flush ? " " + s.flush : "") + (thirds ? " " + s.thirds : "")} aria-label={label}>
    {items.map(item => <div key={item.label}>
      <svg aria-hidden="true" width={48} height={48}><use href={"/studio/figures.svg#" + item.art} /></svg>
      <dt>{item.to ? <Link to={item.to}>{item.label}</Link> : item.label}</dt>
      <dd className={item.attention && !loading ? s.attention : undefined}>{shown(item.value)}{!loading && (item.unit || item.note) && <small>{item.unit && " " + item.unit}{item.note && " · " + item.note}</small>}</dd>
    </div>)}
  </dl>;
}
