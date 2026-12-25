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

/** The first column holds a name with a line under it, the last one actions; the rest are short values. */
function Cell({ column, columns, row }: Readonly<{ column: number; columns: number; row: number }>) {
  if (column === 0) return <span className={styles.name}><ShimmerBar width={`${88 - row % 3 * 14}%`} height={13} /><ShimmerBar width={`${62 - row % 2 * 12}%`} height={10} /></span>;
  return <ShimmerBar width={column === columns - 1 ? 56 : `${70 - (row + column) % 3 * 12}%`} height={column === columns - 1 ? 26 : 12} />;
}

/** The list's own column names above rows as tall as the filled ones. */
export function TableLoadingSkeleton({ headers, rows = 6, rowHeight = 61, label = "Đang tải danh sách…" }: LoadingProps & Readonly<{
  headers: readonly string[]; rows?: number; rowHeight?: number;
}>) {
  return <LoadingStatus label={label}>
    <div className={styles.tableWrap}><table className={styles.table}>
      <thead><tr>{headers.map((header, column) => <th key={`${header} ${column}`}>{header}</th>)}</tr></thead>
      <tbody>{list(rows).map(row => <tr key={row} style={{ height: rowHeight }}>
        {headers.map((header, column) => <td key={`${header} ${column}`}><Cell column={column} columns={headers.length} row={row} /></td>)}
      </tr>)}</tbody>
    </table></div>
  </LoadingStatus>;
}

/** Figures on top, then the main panel with a narrower one beside it. */
export function DashboardLoadingSkeleton({ cards = 4, statHeight = 128, panelHeight = 420, label = "Đang tải tổng quan…" }: LoadingProps & Readonly<{ cards?: number; statHeight?: number; panelHeight?: number }>) {
  return <LoadingStatus label={label}>
    <div className={styles.dashboard}>
      {cards > 0 && <div className={styles.cards} style={{ "--skeleton-columns": Math.min(cards, 5) } as CSSProperties}>
        {list(cards).map(card => <div className={`${styles.card} ${styles.stat}`} style={{ minHeight: statHeight }} key={card}>
          <ShimmerBar width="48%" height={13} /><ShimmerBar width="34%" height={28} /><ShimmerBar width="60%" height={11} />
        </div>)}
      </div>}
      <div className={styles.panels}>{[6, 4].map(lines => <div className={styles.card} style={{ minHeight: panelHeight }} key={lines}>
        <ShimmerBar width="44%" height={18} />{list(lines).map(line => <ShimmerBar key={line} width={`${94 - line * 6}%`} height={16} />)}
      </div>)}</div>
    </div>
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
