import { textOf } from "../../../shared/lib/textOf";
import { dayText } from "../../../shared/lib/dateText";

export function reviewerStatusLabel(status: string) {
  const labels: Record<string, string> = {
    DRAFT: "Bản nháp", APPROVED: "Đang dùng", RETIRED: "Ngừng sử dụng",
    PENDING: "Chờ duyệt", FEATURED: "Nổi bật", REJECTED: "Bị từ chối", REMOVED: "Đã gỡ",
    ACTIVE: "Sẵn sàng gán nhãn", ANNOTATING: "Đang gán nhãn", DISAGREEMENT: "Cần phân xử",
    GOLD_READY: "Đã có đáp án chuẩn", ARCHIVED: "Đã lưu trữ", COMPLETED: "Hoàn tất",
    SUCCEEDED: "Hoàn tất", SUCCESS: "Hoàn tất", FAILED: "Thất bại", RUNNING: "Đang chạy", QUEUED: "Đang chờ",
  };
  return labels[status] ?? status;
}

/** "3 phút trước", "2 ngày trước" — reviewers care about age, not timestamps. */
export function timeAgo(value?: string | null) {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  const minutes = Math.round((Date.now() - date.getTime()) / 60000);
  if (minutes < 1) return "vừa xong";
  if (minutes < 60) return `${minutes} phút trước`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} giờ trước`;
  const days = Math.round(hours / 24);
  if (days < 30) return `${days} ngày trước`;
  return dayText(date);
}

export function formatDate(value?: string | null) {
  if (!value) return "—";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "—" : dayText(date);
}

/** Strips Vietnamese tone/diacritic marks and normalizes đ/Đ → d so partial Telex typing ("đinh" → "Định") still matches. */
export function foldSearchText(value?: unknown): string {
  return textOf(value)
    .normalize("NFD")
    .replaceAll(/[\u0300-\u036f]/g, "")
    .replaceAll(/[đĐ]/g, "d")
    .toLowerCase();
}

export function matches(query: string, ...values: (string | null | undefined)[]) {
  const raw = query.trim().toLowerCase();
  if (!raw) return true;
  const folded = foldSearchText(raw);
  const words = folded.split(/\s+/).filter(Boolean);
  return values.some(value => {
    if (!value) return false;
    if (value.toLowerCase().includes(raw)) return true;
    const target = foldSearchText(value);
    return target.includes(folded) || (words.length > 1 && words.every(word => target.includes(word)));
  });
}
