import type { Assignment } from "../../../shared/types/physlive";
import { physicsKind } from "../../library/model/physicsTopic";

/** What the assignment's illustration shows: named by its title, its simulation or, last, its problem text. */
export const assignmentKind = (item: Assignment) => physicsKind(item.title, item.libraryItemTitle, item.description);

export const activityOf = (item: Assignment) =>
  (typeof item.questions === "object" && item.questions?.activityType) || "PREDICT_OBSERVE_EXPLAIN";

/** The deadline in the student's words: how long is left, or how long ago it passed. */
export function dueDistance(dueAt: string | null | undefined, now: number) {
  if (!dueAt) return "Không giới hạn thời gian";
  const minutes = Math.round((Date.parse(dueAt) - now) / 60_000);
  const size = Math.abs(minutes);
  let span = `${Math.max(1, size)} phút`;
  if (size >= 2880) span = `${Math.floor(size / 1440)} ngày`;
  else if (size >= 60) span = `${Math.floor(size / 60)} giờ`;
  return minutes >= 0 ? `Còn ${span}` : `Quá hạn ${span}`;
}

export const dueMoment = (dueAt: string) =>
  new Date(dueAt).toLocaleString("vi-VN", { hour: "2-digit", minute: "2-digit", day: "2-digit", month: "2-digit", year: "numeric" });
