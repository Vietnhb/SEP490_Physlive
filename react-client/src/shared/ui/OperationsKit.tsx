import type { ReactNode } from "react";
import { CardLoadingSkeleton, TableLoadingSkeleton, type TableShape } from "./LoadingSkeleton";

export function LoadState({ loading, error, refresh, headers, rows, shape, waiting }: Readonly<{ loading: boolean; error?: string; refresh: () => void; headers?: readonly string[]; rows?: number; shape?: TableShape; waiting?: ReactNode }>) {
  return <>{loading && (headers
    ? <TableLoadingSkeleton headers={headers} rows={rows} label="Đang tải dữ liệu…" {...shape} />
    : waiting ?? <CardLoadingSkeleton cards={3} label="Đang tải dữ liệu…" />)}{error && <div className="ops-alert" role="alert">{error} <button className="secondary" onClick={refresh}>Thử lại</button></div>}</>;
}

