/** How an assignment is shown to those who look after it: the same words for its teacher and the department head. */
export function assignmentState(item: { status: string; dueAt?: string | null }, now: number): { label: string; tone: string } {
  if (item.status !== "ACTIVE") return { label: "Đã đóng", tone: "" };
  return item.dueAt && Date.parse(item.dueAt) <= now ? { label: "Quá hạn", tone: "b-danger" } : { label: "Đang mở", tone: "b-success" };
}
