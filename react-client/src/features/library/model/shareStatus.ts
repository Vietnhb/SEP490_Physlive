import type { LibraryItem } from "../../../shared/types/physlive";

/** The two independent shares of an item: with the school (department head reviews) and with the community (a reviewer reviews). */
export type ShareSide = "school" | "community";
type ReviewState = "PENDING" | "APPROVED" | "REJECTED" | "FEATURED" | "REMOVED";

/** Where one side of the share stands, or null when the item is not shared that way. */
export function sideStatus(item: LibraryItem, side: ShareSide): ReviewState | null {
  if (side === "school") return item.schoolShared ? item.schoolModerationStatus ?? "PENDING" : null;
  return item.visibility === "PUBLIC" ? item.moderationStatus ?? "PENDING" : null;
}

export function sideComment(item: LibraryItem, side: ShareSide) {
  return side === "school" ? item.schoolModerationComment : item.moderationComment;
}

export const isPersonal = (item: LibraryItem) => !item.schoolShared && item.visibility !== "PUBLIC";

/** Shown to the school's teachers: shared with the school and approved there. */
export const inSchool = (item: LibraryItem) => sideStatus(item, "school") === "APPROVED";

/** Shown to everyone: offered to the community and approved by a reviewer. */
export const inCommunity = (item: LibraryItem) => ["APPROVED", "FEATURED"].includes(sideStatus(item, "community") ?? "");

/** Short review state of one side, shown in the share menu. */
export function reviewLabel(status: ReviewState) {
  if (status === "PENDING") return "Chờ duyệt";
  if (status === "REJECTED") return "Bị từ chối";
  if (status === "REMOVED") return "Đã gỡ";
  if (status === "FEATURED") return "Nổi bật";
  return "Đã duyệt";
}

type ShareBadge = { state: "APPROVED" | "FEATURED" | "PENDING" | "REJECTED"; label: string; title: string };

const WHERE: Record<ShareSide, string> = { school: "giáo viên trong trường", community: "kho cộng đồng" };
const SHORT: Record<ShareSide, string> = { school: "Trong trường", community: "Công khai" };

/**
 * Who sees a shared item, as short badges on its library row (one per share; the full sentence is the tooltip). An
 * approved share simply says where it is; only waiting and refused shares speak of the review.
 */
export function shareBadges(item: LibraryItem): ShareBadge[] {
  return (["school", "community"] as const).flatMap((side): ShareBadge[] => {
    const status = sideStatus(item, side);
    if (!status) return [];
    const where = WHERE[side];
    if (status === "PENDING") return [{ state: "PENDING", label: `${SHORT[side]} · chờ duyệt`, title: `Đang chờ duyệt để chia sẻ với ${where}` }];
    if (status === "REJECTED" || status === "REMOVED") return [{ state: "REJECTED", label: `${SHORT[side]} · bị từ chối`, title: `Chưa được chia sẻ với ${where}. Mở menu ••• để xem lý do` }];
    if (status === "FEATURED") return [{ state: "FEATURED", label: "Nổi bật", title: `Đã chia sẻ với ${where} và được chọn nổi bật` }];
    return [{ state: "APPROVED", label: SHORT[side], title: `Đã chia sẻ với ${where}` }];
  });
}

/**
 * Where a copy came from, or null for the teacher's own work. The school shows its shares to its own teachers only, so
 * a copy of another school's work can only have come through the community.
 */
export function originBadge(item: LibraryItem) {
  if (!item.clonedFromId && !item.originAuthorName) return null;
  const colleague = Boolean(item.originSchoolName) && item.originSchoolName === item.schoolName;
  const author = [item.originAuthorName, item.originSchoolName].filter(Boolean).join(" · ");
  return { label: colleague ? "Bản sao · trong trường" : "Bản sao · cộng đồng", title: author ? `Lưu từ mô phỏng của ${author}` : "Lưu từ mô phỏng được chia sẻ" };
}
