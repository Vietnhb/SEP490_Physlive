import type { CSSProperties, ReactNode } from "react";
import { ShimmerBar } from "./Shimmer";
import styles from "./LoadingSkeleton.module.css";

type LoadingProps = Readonly<{ label?: string }>;
const list = (count: number) => Array.from({ length: count }, (_, index) => index);

function LoadingStatus({ label = "Đang tải dữ liệu…", children }: LoadingProps & Readonly<{ children: ReactNode }>) {
  return <div className={styles.status} aria-atomic="true" aria-live="polite" aria-busy="true">
    <span className="sr-only">{label}</span>
    <div aria-hidden="true">{children}</div>
  </div>;
}

/** What the filled table looks like, so nothing moves when it arrives. */
export type TableShape = Readonly<{
  /** Share of each column, in percent. */
  widths?: readonly number[];
  /** Columns set to the right, counted from 0. */
  right?: readonly number[];
  /** The header row: its height, text size and whether it is tinted. */
  head?: number;
  headSize?: number;
  tinted?: boolean;
  /** Space on both sides of a cell. */
  pad?: number;
  rowHeight?: number;
  /** Height of the paging line under the table, when it appears together with the rows. */
  footer?: number;
  /** On a phone: how wide the scrolling table is and what changes in it, or the height of the cards it turns into. */
  phone?: Readonly<{ width: number; rowHeight: number; head?: number; footer?: number; widths?: readonly number[] } | { card: number }>;
}>;

/** The phone figures as CSS variables; the stylesheet picks them up on a narrow screen. */
function phoneSize(phone: TableShape["phone"]): Record<string, string> {
  if (!phone) return {};
  if ("card" in phone) return { "--phone-card": `${phone.card}px` };
  return { "--phone-width": `${phone.width}px`, "--phone-row": `${phone.rowHeight}px`, ...(phone.head && { "--phone-head": `${phone.head}px` }) };
}

/** The first column holds a name with a line under it, the last one actions; the rest are short values. */
function Cell({ column, last, row, tall }: Readonly<{ column: number; last: boolean; row: number; tall: boolean }>) {
  if (column === 0) return <span className={styles.name}><ShimmerBar width={`${88 - row % 3 * 14}%`} height={13} />{tall && <ShimmerBar width={`${62 - row % 2 * 12}%`} height={10} />}</span>;
  return <ShimmerBar width={last ? "min(56px, 100%)" : `${70 - (row + column) % 3 * 12}%`} height={last && tall ? 26 : 12} />;
}

/** The list's own column names above rows as tall as the filled ones. */
export function TableLoadingSkeleton({ headers, rows = 6, label = "Đang tải danh sách…", widths, right = [], head = 46, headSize = 13, tinted = false, pad = 16, rowHeight = 61, footer, phone, phoneHide }: LoadingProps & TableShape & Readonly<{
  headers: readonly string[]; rows?: number;
  /** Columns left out on a phone, as in the filled table: "2 3". */ phoneHide?: string;
}>) {
  const side = (column: number) => right.includes(column) ? styles.right : undefined;
  const phoneWidths = phone && "widths" in phone ? phone.widths : undefined;
  return <LoadingStatus label={label}>
    <div className={styles.tableWrap}><table className={styles.table} data-phone-hide={phoneHide} data-phone-cards={(phone && "card" in phone) || undefined} style={{ "--pad": `${pad}px`, "--head": `${head}px`, "--row": `${rowHeight}px`, ...phoneSize(phone) } as CSSProperties}>
      {widths && <colgroup>{headers.map((header, column) => <col key={`${header} ${column}`} style={{ "--col": `${widths[column]}%`, "--phone-col": `${(phoneWidths ?? widths)[column]}%` } as CSSProperties} />)}</colgroup>}
      <thead><tr data-tinted={tinted || undefined}>{headers.map((header, column) => <th key={`${header} ${column}`} className={side(column)} style={{ fontSize: headSize }}>{header}</th>)}</tr></thead>
      <tbody>{list(rows).map(row => <tr key={row}>
        {headers.map((header, column) => <td key={`${header} ${column}`} className={side(column)}><Cell column={column} last={column === headers.length - 1} row={row} tall={rowHeight >= 54} /></td>)}
      </tr>)}</tbody>
    </table></div>
    {footer && <div className={styles.footer} style={{ "--footer": `${footer}px`, "--phone-footer": `${phone && "footer" in phone && phone.footer || footer}px` } as CSSProperties}><ShimmerBar width={150} /><ShimmerBar width={230} height={30} /></div>}
  </LoadingStatus>;
}

/** Cards side by side, such as the plans on offer. */
export function CardLoadingSkeleton({ cards = 3, height = 150, label = "Đang tải nội dung…" }: LoadingProps & Readonly<{ cards?: number; height?: number }>) {
  return <LoadingStatus label={label}>
    <div className={styles.cards} style={{ "--skeleton-columns": Math.min(cards, 4) } as CSSProperties}>
      {list(cards).map(card => <div className={styles.card} style={{ minHeight: height }} key={card}>
        <ShimmerBar width="52%" height={20} /><ShimmerBar width="88%" height={13} /><ShimmerBar width="74%" height={13} /><ShimmerBar width={104} height={32} />
      </div>)}
    </div>
  </LoadingStatus>;
}
