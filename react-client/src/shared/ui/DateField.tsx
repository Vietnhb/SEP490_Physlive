import { TextField } from "@radix-ui/themes";
import { useId, useRef, useState, type ComponentProps } from "react";
import { fromDayFirst, toDayFirst, withSeparators } from "../lib/dayFirst";
import s from "./DateField.module.css";

type Props = Readonly<Omit<ComponentProps<"input">, "value" | "onChange" | "type" | "min" | "max" | "size" | "ref" | "color" | "defaultValue"> & {
  /** ISO: 2026-09-15, or 2026-09-15T08:30 with `time`; empty for none. */
  value: string;
  onChange: (value: string) => void;
  min?: string;
  max?: string;
  time?: boolean;
  /** Drawn as a Radix field of this size, for forms made of Radix fields. */
  radix?: "2" | "3";
}>;

/**
 * A date written day first. The browser's own date field follows the browser's language, so it showed month/day to
 * readers whose browser is in English; here the text is always dd/mm/yyyy and the browser only lends its calendar.
 */
export default function DateField({ value, onChange, min, max, time = false, radix, className, disabled, style, ...rest }: Props) {
  const [draft, setDraft] = useState<string | null>(null);
  const [left, setLeft] = useState(false);
  const calendar = useRef<HTMLInputElement>(null);
  const errorId = useId();
  const text = draft ?? toDayFirst(value);
  const sample = time ? "dd/mm/yyyy hh:mm" : "dd/mm/yyyy";
  /** Before the first or after the last date allowed, in words; empty when the date is fine. */
  const limit = (iso: string) => {
    if (iso && min && iso < min) return `Không được trước ${toDayFirst(min)}.`;
    return iso && max && iso > max ? `Không được sau ${toDayFirst(max)}.` : "";
  };
  const whole = /^\d{2}\/\d{2}\/\d{4}( \d{2}:\d{2})?$/;
  const unreadable = (typed: string) => whole.test(typed) && (typed.length > 10) === time ? "Ngày này không có trong lịch." : `Nhập dạng ${sample}, ví dụ 15/09/2026${time ? " 17:00" : ""}.`;
  // a page that marks the field wrong says why itself
  const problem = draft ? unreadable(draft) : (rest["aria-invalid"] ? "" : limit(value));

  const type = (typed: string, input: HTMLInputElement) => {
    const next = withSeparators(typed, text, time);
    const iso = next ? fromDayFirst(next, time) : "";
    // a finished date is kept by the form; until then the text stays here and the form holds no date
    setDraft(iso === null ? next : null);
    setLeft(false);
    input.setCustomValidity(iso === null ? unreadable(next) : limit(iso));
    if ((iso ?? "") !== value) onChange(iso ?? "");
  };
  const pick = (iso: string) => { setDraft(null); setLeft(false); onChange(iso); };
  const open = () => {
    try { calendar.current?.showPicker(); } catch { calendar.current?.focus(); }
  };

  const field = {
    ...rest, disabled, value: text, placeholder: sample, inputMode: "numeric" as const, autoComplete: "off", maxLength: time ? 16 : 10,
    "aria-invalid": rest["aria-invalid"] || (left && Boolean(problem)) || undefined,
    "aria-describedby": [rest["aria-describedby"], left && problem ? errorId : ""].filter(Boolean).join(" ") || undefined,
    onChange: (event: { target: HTMLInputElement }) => type(event.target.value, event.target),
    onBlur: () => setLeft(true),
  };
  const button = <button type="button" className={s.open} disabled={disabled} aria-label="Mở lịch" title="Mở lịch" onClick={open}>
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M8 3v4M16 3v4M4 10h16M6 5h12a2 2 0 0 1 2 2v11a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2Z" /></svg>
  </button>;

  return <span className={"studio-keep " + s.field} style={style}>
    {radix ? <TextField.Root {...field} size={radix} className={className}><TextField.Slot side="right" /></TextField.Root> : <input {...field} type="text" className={`${className ?? ""} ${s.text}`} />}
    {button}
    <input ref={calendar} className={s.calendar} type={time ? "datetime-local" : "date"} tabIndex={-1} aria-hidden="true" disabled={disabled} min={min} max={max} value={value} onChange={event => pick(event.target.value)} />
    {left && problem && <span id={errorId} className={s.problem} role="alert">{problem}</span>}
  </span>;
}
