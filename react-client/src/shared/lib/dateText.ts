import { toDayFirst } from "./dayFirst";

type Moment = string | number | Date;
const pad = (value: number) => String(value).padStart(2, "0");
const dayParts = (date: Date) => `${pad(date.getDate())}/${pad(date.getMonth() + 1)}`;
const clock = (date: Date) => `${pad(date.getHours())}:${pad(date.getMinutes())}`;

/** 28/12/2026. A date without a time ("2010-05-04", a birthday) is written as it stands, whatever the time zone. */
export function dayText(value: Moment) {
  if (typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value)) return toDayFirst(value);
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "—" : `${dayParts(date)}/${date.getFullYear()}`;
}

/** 18:27 28/12/2026 */
export function dayTimeText(value: Moment) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "—" : `${clock(date)} ${dayText(date)}`;
}

/** 28/12, for a chart or a list where the year is plain. */
export const dayMonthText = (value: Moment) => dayParts(new Date(value));
