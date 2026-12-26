import type { ReactNode } from "react";
import s from "./PhysicsMark.module.css";

/** Each drawing says something: both sides of a law agree or not, a run that is only a picture, a swing in progress, data drawn in. */
const DRAWINGS = {
  balance: <><path className={s.line} d="M24 11v25M16 37h16M9 17h30M9 17l-5 11h10zM39 17l-5 11h10z" /><path className={s.fill} d="M4 28a5 5 0 0 0 10 0zM34 28a5 5 0 0 0 10 0z" /><circle className={s.fill} cx="24" cy="11" r="2.5" /></>,
  tilted: <><path className={s.line} d="M24 11v25M16 37h16M9.6 21.4 38.4 12.6M9.6 21.4l-5 11h10zM38.4 12.6l-5 11h10z" /><path className={s.fill} d="M4.6 32.4a5 5 0 0 0 10 0zM33.4 23.6a5 5 0 0 0 10 0z" /><circle className={s.fill} cx="24" cy="11" r="2.5" /></>,
  wave: <><path className={s.faint} d="M5 24h38" /><path className={s.line} d="M5 24c3.2-14 6.3-14 9.5 0s6.3 14 9.5 0 6.3-14 9.5 0 6.3 14 9.5 0" /></>,
  pendulum: <><path className={s.line} d="M12 8h24M24 8l9 21" /><path className={s.faint} d="M24 8v28M10 32c8 8 18 9 25 4" /><circle className={s.fill} cx="35" cy="33" r="5.5" /></>,
  magnet: <><path className={s.line} d="M11 9v13a13 13 0 0 0 26 0V9h-8v13a5 5 0 0 1-10 0V9z" /><path className={s.fill} d="M11 9h8v6h-8zM29 9h8v6h-8z" /><path className={s.faint} d="M15 5c2-3 16-3 18 0" /><path className={s.faint} d="M6 41h36" /></>,
} satisfies Record<string, ReactNode>;

export type PhysicsDrawing = keyof typeof DRAWINGS;

/** A small line drawing on a blueprint tile; decoration only, the words beside it carry the meaning. */
export default function PhysicsMark({ drawing, size = 44 }: Readonly<{ drawing: PhysicsDrawing; size?: number }>) {
  return <span className={s.mark} style={{ width: size, height: size }} aria-hidden="true"><svg viewBox="0 0 48 48">{DRAWINGS[drawing]}</svg></span>;
}
