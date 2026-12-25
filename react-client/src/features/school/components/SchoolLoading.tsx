import { TableLoadingSkeleton, type TableShape } from "../../../shared/ui/LoadingSkeleton";

export function ClassTableLoading({ headers, rows = 6, shape }: Readonly<{ headers: string[]; rows?: number; shape?: TableShape }>) {
  return <TableLoadingSkeleton headers={headers} rows={rows} label="Đang tải danh sách lớp học…" {...shape} />;
}
