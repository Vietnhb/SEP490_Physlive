const pad = (value: number) => String(value).padStart(2, "0");

/** "2026-09-15" or "2026-09-15T08:30" as Vietnamese readers write it: "15/09/2026", "15/09/2026 08:30". */
export function toDayFirst(iso: string) {
  const parts = /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}:\d{2}))?/.exec(iso);
  if (!parts) return "";
  return `${parts[3]}/${parts[2]}/${parts[1]}` + (parts[4] ? ` ${parts[4]}` : "");
}

/** The ISO value of a day-first text, or null while it is not a real date (31/02) or not finished. */
export function fromDayFirst(text: string, time: boolean): string | null {
  // pasted from elsewhere
  if (/^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2})?$/.test(text.trim())) return fromDayFirst(toDayFirst(text.trim()), time);
  const parts = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})(?:[ ,T]+(\d{1,2}):(\d{2}))?$/.exec(text.trim());
  if (!parts || Boolean(parts[4]) !== time) return null;
  const [day, month, year, hour, minute] = parts.slice(1).map(Number);
  const date = new Date(2000, month - 1, day);
  date.setFullYear(year, month - 1, day);
  if (year < 1000 || date.getMonth() !== month - 1 || date.getDate() !== day) return null;
  if (time && (hour > 23 || minute > 59)) return null;
  return `${parts[3]}-${pad(month)}-${pad(day)}` + (time ? `T${pad(hour)}:${parts[5]}` : "");
}

/** Puts the separators in while digits are typed: 15092026 becomes 15/09/2026. Text that is being deleted is left alone. */
export function withSeparators(typed: string, before: string, time: boolean) {
  if (typed.length <= before.length || !/^[\d/ :]*$/.test(typed)) return typed;
  let text = typed.replace(/^(\d{2})(\d)/, "$1/$2").replace(/^(\d{1,2}\/\d{2})(\d)/, "$1/$2");
  if (time) text = text.replace(/^(\d{1,2}\/\d{1,2}\/\d{4})(\d)/, "$1 $2").replace(/^(\d{1,2}\/\d{1,2}\/\d{4} \d{2})(\d)/, "$1:$2");
  return text;
}
