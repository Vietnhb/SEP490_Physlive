import { Badge } from "@radix-ui/themes";
import { useEffect, useState } from "react";
import { reviewerStatusLabel } from "../model/reviewerUtils";

const PATHS = {
  queue: "M4 5h16v14H4z M8 9h8 M8 13h5",
  message: "M4 5h16v11H8l-4 4V5z M8 9h8 M8 12h5",
  schema: "M4 4h7v6H4z M14 4h6v6h-6z M4 14h7v6H4z M14 14h6v6h-6z",
  solver: "M5 4h14v16H5z M8 8h8 M8 12h2 M14 12h2 M8 16h2 M14 16h2",
  module: "M4 5h7l2 2h7v13H4z M8 13l3 3 5-6",
  benchmark: "M4 20h16 M7 16V9 M12 16V4 M17 16v-5",
  library: "M4 4h5v16H4z M9 6h5v14H9z M15 5l4-1 3 15-4 1z",
  search: "M21 21l-5-5 M18 10a8 8 0 1 1-16 0 8 8 0 0 1 16 0",
  refresh: "M20 7v5h-5 M4 17v-5h5 M5 8a8 8 0 0 1 13-3l2 3 M19 16a8 8 0 0 1-13 3l-2-3",
  check: "M5 12l4 4L19 6",
  clock: "M12 8v5l3 2 M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0",
  arrow: "M5 12h14 M13 6l6 6-6 6",
  add: "M12 5v14 M5 12h14",
  close: "M6 6l12 12 M18 6 6 18",
  home: "M4 11l8-7 8 7 M6 10v10h12V10 M10 20v-6h4v6",
  star: "M12 3l2.8 5.7 6.2.9-4.5 4.4 1.1 6.2L12 17.3 6.4 20.2l1.1-6.2L3 9.6l6.2-.9z",
  eye: "M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z",
  ban: "M5.6 5.6l12.8 12.8 M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0",
  user: "M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8z M4 21a8 8 0 0 1 16 0",
  info: "M12 11v6 M12 7.5v.5 M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0",
  lock: "M6 11h12v10H6z M8 11V8a4 4 0 0 1 8 0v3",
  edit: "M16 3l5 5L8 21H3v-5z",
  copy: "M8 8h12v12H8z M4 16V4h12",
  play: "M7 4l13 8-13 8z",
  pause: "M7 4h4v16H7z M13 4h4v16h-4z",
  chevron: "M9 6l6 6-6 6",
  trash: "M3 6h18 M9 6V3h6v3 M5 6l1 15h12l1-15",
};
export type ReviewerIconName = keyof typeof PATHS;

export function ReviewerIcon({ name, size = 20 }: Readonly<{ name: ReviewerIconName; size?: number }>) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={PATHS[name]} /></svg>;
}

export function ReviewStatus({ status }: Readonly<{ status: string }>) {
  let color: "green" | "gray" | "amber" | "indigo";
  if (["APPROVED", "FEATURED", "GOLD_READY", "COMPLETED", "SUCCESS", "SUCCEEDED"].includes(status)) color = "green";
  else if (["RETIRED", "REJECTED", "REMOVED", "FAILED", "ARCHIVED"].includes(status)) color = "gray";
  else if (["PENDING", "DRAFT", "DISAGREEMENT"].includes(status)) color = "amber";
  else color = "indigo";
  return <Badge color={color} variant="soft" size="2">{reviewerStatusLabel(status)}</Badge>;
}

/** Highlights waiting items that have passed 24h / 48h SLA thresholds; refreshes every minute while open. */
export function SlaBadge({ createdAt, active = true }: Readonly<{ createdAt?: string | null; active?: boolean }>) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!active || !createdAt) return;
    const id = globalThis.setInterval(() => setNow(Date.now()), 60_000);
    return () => globalThis.clearInterval(id);
  }, [active, createdAt]);
  if (!active || !createdAt) return null;
  const parsed = Date.parse(createdAt);
  if (!Number.isFinite(parsed)) return null;
  const hours = (now - parsed) / 3_600_000;
  if (hours < 24) return null;
  const urgent = hours >= 48;
  return <Badge color={urgent ? "red" : "amber"} variant="soft" size="1">{urgent ? "Quá 48 giờ" : "Chờ > 24 giờ"}</Badge>;
}
