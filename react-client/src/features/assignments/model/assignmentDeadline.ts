import type { Assignment } from "../../../shared/types/physlive";
import { serverNow } from "../../../shared/lib/serverClock.ts";

function deadlineClosed(item: Pick<Assignment, "dueAt" | "allowLateSubmission">, now: number) {
  return item.allowLateSubmission === false && Boolean(item.dueAt) && new Date(item.dueAt!).getTime() <= now;
}
export function missedDeadline(item: Pick<Assignment, "dueAt" | "allowLateSubmission" | "submissionCompleted" | "gradingStatus">, now = serverNow()) {
  return item.gradingStatus === "MISSED_DEADLINE" || (!item.submissionCompleted && deadlineClosed(item, now));
}
