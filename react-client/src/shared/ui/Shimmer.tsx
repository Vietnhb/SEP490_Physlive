import type { CSSProperties, ReactNode } from "react";
import { useLocation } from "react-router-dom";
import s from "./Shimmer.module.css";

type Labelled = Readonly<{ label?: string }>;
const WIDTHS = ["72%", "54%", "64%", "46%", "58%", "40%"];
const CHART = ["46%", "62%", "38%", "74%", "56%", "84%", "50%", "68%", "42%", "78%", "60%", "52%"];
const list = (count: number) => Array.from({ length: count }, (_, index) => index);

export function ShimmerBar({ width = "100%", height = 12, className = "" }: Readonly<{ width?: number | string; height?: number | string; className?: string }>) {
  return <span className={`studio-keep ${s.bar} ${className}`} style={{ width, height }} />;
}

/** Announces the wait to screen readers; everyone else sees the shape of what is coming. "studio-keep" keeps the teacher area's reset off it. */
function Waiting({ label = "Đang tải…", className = "", children }: Labelled & Readonly<{ className?: string; children: ReactNode }>) {
  return <div className={`studio-keep ${className}`} aria-live="polite" aria-atomic="true" aria-busy="true">
    <span className="sr-only">{label}</span>
    <div className={s.stack} aria-hidden="true">{children}</div>
  </div>;
}

/** One value or short sentence inside a line of text. */
export function ShimmerText({ width = "9em", label = "Đang tải…" }: Labelled & Readonly<{ width?: string }>) {
  return <span className="studio-keep"><span className="sr-only">{label}</span><span aria-hidden="true" className={`${s.bar} ${s.inline}`} style={{ width }} /></span>;
}

/** Paragraphs. */
export function ShimmerLines({ lines = 3, label }: Labelled & Readonly<{ lines?: number }>) {
  return <Waiting label={label}>{list(lines).map(line => <ShimmerBar key={line} width={WIDTHS[line % WIDTHS.length]} />)}</Waiting>;
}

/** A name with its value above a bar, as in the "by topic" panels. */
export function ShimmerBars({ rows = 3, label }: Labelled & Readonly<{ rows?: number }>) {
  return <Waiting label={label}>{list(rows).map(row => <span className={s.barRow} key={row}>
    <span className={s.barHead}><ShimmerBar width={WIDTHS[row % WIDTHS.length]} height={13} /><ShimmerBar width={24} height={13} /></span><ShimmerBar height={6} />
  </span>)}</Waiting>;
}

/** List entries: an optional picture, a title and a line under it. */
export function ShimmerRows({ rows = 3, thumb, rowHeight = 44, label }: Labelled & Readonly<{ rows?: number; thumb?: Readonly<{ width: number; height: number }>; rowHeight?: number }>) {
  return <Waiting label={label}>{list(rows).map(row => <span className={s.row} key={row} style={{ minHeight: rowHeight }}>
    {thumb && <ShimmerBar className={s.thumb} width={thumb.width} height={thumb.height} />}
    <span className={s.rowText}><ShimmerBar width={WIDTHS[row % WIDTHS.length]} height={14} /><ShimmerBar width={WIDTHS[(row + 3) % WIDTHS.length]} height={11} /></span>
  </span>)}</Waiting>;
}

/** A chart: columns of uneven height standing on its axis, with the labels under them. */
export function ShimmerChart({ height, columns = 12, label }: Labelled & Readonly<{ height: number; columns?: number }>) {
  return <Waiting label={label}>
    <span className={s.chart} style={{ height: height - 24 }}>{list(columns).map(column => <ShimmerBar key={column} height={CHART[column % CHART.length]} />)}</span>
    <span className={s.axis}>{list(columns).map(column => <ShimmerBar key={column} width="60%" height={8} />)}</span>
  </Waiting>;
}

/** A ring with its legend beside it. */
export function ShimmerRing({ size, rows, label }: Labelled & Readonly<{ size: number; rows: number }>) {
  return <Waiting label={label}><span className={s.row}>
    <span className={`${s.bar} ${s.ring}`} style={{ width: size }} />
    {rows > 0 && <span className={s.rowText} style={{ gap: 18 }}>{list(rows).map(row => <span className={s.barHead} key={row}><ShimmerBar width={WIDTHS[row % WIDTHS.length]} height={11} /><ShimmerBar width={28} height={11} /></span>)}</span>}
  </span></Waiting>;
}

/** A picture or a scene. */
export function ShimmerBlock({ height, label }: Labelled & Readonly<{ height: number | string }>) {
  return <Waiting label={label}><ShimmerBar height={height} /></Waiting>;
}

/** A page whose code is still on its way: the same heading, figures, columns and lists that page will show. */
type Shape = Readonly<{ heading?: boolean; hero?: number; stats?: number; columns?: "left" | "right" | "none"; body?: "rows" | "cards" | "panels" }>;
const FIGURES: Shape = { stats: 4, columns: "right", body: "panels" };
const SHAPES: Readonly<Record<string, Shape>> = {
  "/": { hero: 420, columns: "none", body: "cards" },
  "/login": { columns: "none", body: "panels" },
  "/student": { heading: true, hero: 300, columns: "right", body: "panels" },
  "/student/assignments": { heading: true, columns: "right" },
  "/student/community": { heading: true, columns: "left", body: "cards" },
  "/teacher": { hero: 128, stats: 3, columns: "right", body: "panels" },
  "/lab/community": { heading: true, stats: 3, columns: "left", body: "cards" },
  "/assignments/workspace": { heading: true, columns: "right", body: "panels" },
  "/reviewer": { hero: 148, columns: "right", body: "panels" },
  "/reviewer/moderation": { heading: true, columns: "left", body: "panels" },
  "/reviewer/gaps": { heading: true, columns: "right" },
  "/reviewer/sandbox-simulations": { heading: true, columns: "none" },
  "/school": FIGURES, "/school/reports": FIGURES, "/manager": FIGURES, "/manager/payments": FIGURES, "/manager/customer-usage": FIGURES, "/admin": FIGURES,
  "/school/import": { heading: true, columns: "right", body: "panels" },
  "/school/billing": { heading: true, columns: "none", body: "panels" },
  "/manager/emails": { heading: true, columns: "left", body: "panels" },
  "/profile": { columns: "left", body: "panels" },
  "/support": { columns: "left" },
};
const DEFAULT_SHAPE: Shape = { heading: true, stats: 4, columns: "right" };

function PageBody({ body = "rows" }: Pick<Shape, "body">) {
  if (body === "cards") return <span className={s.cards}>{list(6).map(card => <span className={s.box} key={card}><ShimmerBar height={150} /><ShimmerBar width="76%" height={14} /><ShimmerBar width="48%" height={11} /></span>)}</span>;
  if (body === "panels") return <span className={s.stack}>{[230, 180].map(height => <span className={`${s.box} ${s.boxTop}`} key={height}><ShimmerBar width="38%" height={18} /><ShimmerBar height={height} /></span>)}</span>;
  return <span className={`${s.box} ${s.boxTop}`}><ShimmerBar height={38} />{list(7).map(row => <span className={s.row} key={row} style={{ minHeight: 44 }}>
    <span className={s.rowText}><ShimmerBar width={WIDTHS[row % WIDTHS.length]} height={14} /><ShimmerBar width={WIDTHS[(row + 3) % WIDTHS.length]} height={11} /></span></span>)}</span>;
}

export function PageLoading({ label = "Đang mở trang…" }: Labelled) {
  const { pathname } = useLocation();
  const { heading, hero, stats = 0, columns = "none", body } = SHAPES[pathname] ?? DEFAULT_SHAPE;
  const aside = columns !== "none" && <span className={`${s.box} ${s.boxTop}`}><ShimmerBar width="54%" height={18} />{list(6).map(line => <ShimmerBar key={line} width={WIDTHS[line]} height={14} />)}</span>;
  return <Waiting label={label} className={s.page}>
    {heading && <span className={s.pageHead}><ShimmerBar width={240} height={28} /><ShimmerBar width={380} height={13} /></span>}
    {hero && <ShimmerBar className={s.hero} height={hero} />}
    {stats > 0 && <span className={s.stats} style={{ "--columns": stats } as CSSProperties}>{list(stats).map(card => <span className={s.box} key={card}><ShimmerBar width="46%" /><ShimmerBar width="32%" height={26} /><ShimmerBar width="62%" height={11} /></span>)}</span>}
    <span className={s.columns} data-side={columns}>{columns === "left" && aside}<PageBody body={body} />{columns === "right" && aside}</span>
  </Waiting>;
}

/** The signed-in shell while the area itself loads: same menu width and top bar, so nothing moves when it arrives. */
export function ShellLoading({ sidebarWidth }: Readonly<{ sidebarWidth: number }>) {
  return <div className={s.shell} style={{ "--rail": `${sidebarWidth}px` } as CSSProperties}>
    <div className={s.side} aria-hidden="true"><ShimmerBar width={sidebarWidth > 100 ? 130 : 30} height={28} />{sidebarWidth > 100 && list(6).map(item => <ShimmerBar key={item} width={WIDTHS[item]} height={14} />)}</div>
    <div><div className={s.top} aria-hidden="true"><ShimmerBar width={180} height={14} /></div><PageLoading /></div>
  </div>;
}
