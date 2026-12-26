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

/** Six cards with a picture on top, as in the community library. */
export function ShimmerCards({ className, cover, body, cards = 6, label }: Labelled & Readonly<{ /** The grid the filled cards stand in. */ className?: string; cover: number; body: number; cards?: number }>) {
  return <div className={`studio-keep ${className ?? s.cards}`} aria-live="polite" aria-atomic="true" aria-busy="true"><span className="sr-only">{label ?? "Đang tải…"}</span>
    {list(cards).map(card => <span className={s.picture} key={card} aria-hidden="true"><ShimmerBar className={s.cover} height={cover} />
      <span className={s.caption} style={{ height: body }}><ShimmerBar width="84%" height={14} /><ShimmerBar width="58%" height={14} /><ShimmerBar width="42%" height={11} /></span></span>)}
  </div>;
}

/** A page whose code is still on its way: the same heading, figures, columns and lists that page will show. */
type Shape = Readonly<{
  /** The title, with the page's picture at its right unless it has none. */
  heading?: "art" | "plain";
  hero?: number;
  /** One strip of figures, or as many separate cards. */
  figures?: number; tiles?: number;
  tabs?: boolean;
  columns?: "left" | "right" | "none";
  /** Panels standing beside the main one. */
  asides?: number;
  body?: "rows" | "cards" | "panels" | "form";
}>;
const LIST: Shape = { heading: "art", figures: 3, columns: "right", asides: 2 };
const CLASSES: Shape = { heading: "art", figures: 4, columns: "right", asides: 2 };
const SHAPES: Readonly<Record<string, Shape>> = {
  "/": { hero: 420, body: "cards" },
  "/login": { body: "panels" },
  "/community": { heading: "plain", body: "cards" },
  "/student": { heading: "plain", hero: 300, columns: "right", asides: 2, body: "rows" },
  "/student/assignments": { heading: "plain", tabs: true, columns: "right", asides: 2 },
  "/student/community": { heading: "plain", columns: "left", body: "cards" },
  "/teacher": { hero: 128, tiles: 3, columns: "right", asides: 2 },
  "/lab": CLASSES, "/lab/classes": CLASSES, "/lab/reports": CLASSES,
  "/lab/library": LIST, "/lab/complaints": LIST,
  "/lab/community": { heading: "art", figures: 3, columns: "left", body: "cards" },
  "/assignments/workspace": { heading: "plain", tabs: true, columns: "right", body: "form" },
  "/reviewer": { heading: "art", figures: 4, body: "panels" },
  "/reviewer/moderation": { heading: "art", tabs: true, columns: "left", body: "panels" },
  "/reviewer/topics": { heading: "art", figures: 5, columns: "right" },
  "/reviewer/gaps": { heading: "art", tabs: true, columns: "right", asides: 2 },
  "/reviewer/complaints": { heading: "art", figures: 3 },
  "/reviewer/ai-usage": { heading: "plain", figures: 3 },
  "/reviewer/sandbox-simulations": { heading: "plain" },
  "/school": { tiles: 4, columns: "right", asides: 2 },
  "/school/reports": { figures: 4, body: "panels" },
  "/school/import": { heading: "art", columns: "right", body: "form" },
  "/school/billing": { heading: "art", body: "panels" },
  "/school/users": { heading: "art" }, "/manager/users": { heading: "art" }, "/admin/users": { heading: "art" },
  "/school/classes": CLASSES, "/manager/support": CLASSES,
  "/manager/emails": { heading: "art", columns: "left", body: "panels" },
  "/manager/customer-usage": { heading: "art", figures: 4, body: "panels" },
  "/profile": { columns: "left", body: "form" },
  "/support": { columns: "left" },
};
/** A page below a listed one looks like a list of its own; a school's accounts look like the accounts page. */
const shapeOf = (pathname: string) => SHAPES[pathname] ?? (/^\/manager\/schools\/.+\/users$/.test(pathname) ? SHAPES["/manager/users"] : LIST);

function PageBody({ body = "rows" }: Pick<Shape, "body">) {
  if (body === "cards") return <ShimmerCards cover={150} body={110} />;
  if (body === "panels") return <span className={s.stack}>{[230, 180].map(height => <span className={`${s.box} ${s.boxTop}`} key={height}><ShimmerBar width="38%" height={18} /><ShimmerBar height={height} /></span>)}</span>;
  if (body === "form") return <span className={`${s.box} ${s.boxTop}`}>{[44, 88, 44, 96, 44].map((height, field) => <span className={s.barRow} key={`${height} ${WIDTHS[field]}`}><ShimmerBar width={110} height={11} /><ShimmerBar height={height} /></span>)}</span>;
  return <span className={`${s.box} ${s.boxTop}`}><ShimmerBar height={38} />{list(7).map(row => <span className={s.row} key={row} style={{ minHeight: 48 }}>
    <span className={s.rowText}><ShimmerBar width={WIDTHS[row % WIDTHS.length]} height={14} /><ShimmerBar width={WIDTHS[(row + 3) % WIDTHS.length]} height={11} /></span><ShimmerBar width={72} height={26} /></span>)}</span>;
}

export function PageLoading({ label = "Đang mở trang…" }: Labelled) {
  const { pathname } = useLocation();
  const { heading, hero, figures = 0, tiles = 0, tabs, columns = "none", asides = 1, body } = shapeOf(pathname);
  const aside = columns !== "none" && <span className={s.stack}>{list(asides).map(panel => <span className={`${s.box} ${s.boxTop}`} key={panel}><ShimmerBar width="54%" height={18} />{list(4).map(line => <ShimmerBar key={line} width={WIDTHS[line + panel]} height={14} />)}</span>)}</span>;
  return <Waiting label={label} className={s.page}>
    {heading && <span className={s.pageHead} data-art={heading === "art" || undefined}><ShimmerBar width={240} height={28} />{heading === "art" && <ShimmerBar width={104} height={72} />}</span>}
    {hero && <ShimmerBar className={s.hero} height={hero} />}
    {tabs && <ShimmerBar width={360} height={36} />}
    {figures > 0 && <span className={s.strip}>{list(figures).map(figure => <span key={figure}><ShimmerBar width={48} height={48} className={s.thumb} /><span className={s.rowText}><ShimmerBar width="66%" height={11} /><ShimmerBar width="38%" height={20} /></span></span>)}</span>}
    {tiles > 0 && <span className={s.stats} style={{ "--columns": tiles } as CSSProperties}>{list(tiles).map(card => <span className={s.box} key={card}><ShimmerBar width="46%" /><ShimmerBar width="32%" height={26} /><ShimmerBar width="62%" height={11} /></span>)}</span>}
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
