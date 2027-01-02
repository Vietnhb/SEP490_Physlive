import type { ReactNode } from "react";
import { dayTimeText } from "../../../shared/lib/dateText";
import s from "./GradeTimeline.module.css";

export type GradeMoment = {
  id: string; at: string; title: string;
  /** Handed back to be redone, as opposed to graded. */
  returned: boolean;
  by?: string; score?: ReactNode;
  /** Label and text, e.g. the comment and the reason. Rows without a text are left out. */
  rows: ReadonlyArray<readonly [label: string, text: string | null | undefined]>;
};

/** Every time a piece of work was graded or handed back, newest first, along one line. */
export function GradeTimeline({ moments }: Readonly<{ moments: readonly GradeMoment[] }>) {
  return <div className={`${s.frame} studio-keep`}><ol className={s.line}>{moments.map(moment => {
    const rows = moment.rows.filter(([, text]) => text?.trim());
    return <li key={moment.id} className={moment.returned ? s.returned : undefined}>
      <p className={s.when}><time dateTime={moment.at}>{dayTimeText(moment.at)}</time>{moment.by && <span>{moment.by}</span>}</p>
      <div className={s.what}>
        <p className={s.title}><b>{moment.title}</b>{moment.score != null && <strong>{moment.score}</strong>}</p>
        {rows.length > 0 && <dl>{rows.map(([label, text]) => <div key={label}><dt>{label}</dt><dd>{text}</dd></div>)}</dl>}
      </div>
    </li>;
  })}</ol></div>;
}
