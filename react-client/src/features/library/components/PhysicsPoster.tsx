import type { ReactNode } from "react";
import { physicsField, type PhysicsKind } from "../model/physicsTopic";
import s from "./PhysicsPoster.module.css";

/** Positions at equal time steps: x grows evenly, y with the square of time, as in a strobe photograph. */
const STROBE = [0, .25, .5, .75, 1];
const Ball = ({ x, y, r = 12, ghost = false }: { x: number; y: number; r?: number; ghost?: boolean }) =>
  <circle cx={x} cy={y} r={r} className={ghost ? s.ghost : s.fill} />;
const Arrow = ({ d, head }: { d: string; head: string }) => <g className={s.accent}><path d={d} /><path d={head} /></g>;
const Ground = ({ y = 152 }: { y?: number }) => <path className={s.line} d={`M20 ${y}H300`} />;

const DRAWINGS: Record<PhysicsKind, ReactNode> = {
  projectile: <>
    <Ground /><rect x="38" y="56" width="40" height="96" rx="3" className={s.soft} /><path className={s.line} d="M38 80h40M38 104h40M38 128h40" />
    <path className={s.trace} d="M66 44Q161 44 256 140" />
    {STROBE.slice(1).map(t => <Ball key={t} x={66 + 190 * t} y={44 + 96 * t * t} ghost />)}
    <g className={s.flyX}><g className={s.flyY}><Ball x={66} y={44} /></g></g>
    <Arrow d="M88 28h44" head="m124 20 8 8-8 8" />
  </>,
  freefall: <>
    <Ground /><path className={s.line} d="M96 24v128M96 24h14M96 56h9M96 88h14M96 120h9" />
    {STROBE.slice(1).map(t => <Ball key={t} x={160} y={30 + 110 * t * t} ghost />)}
    <g className={s.drop}><Ball x={160} y={30} /></g>
    <Arrow d="M216 52v52" head="m208 96 8 8 8-8" />
  </>,
  incline: <>
    <path className={s.soft} d="M50 152h220V62Z" /><Ground />
    <g transform="rotate(-22.25 160 107)"><rect x="138" y="67" width="54" height="40" rx="5" className={s.fill} /><Arrow d="M126 86H84" head="m92 78-8 8 8 8" /></g>
  </>,
  vehicle: <>
    <Ground /><path className={s.fill} d="M150 132v-22q0-8 8-9l20-3 18-22q4-5 11-5h34q7 0 11 6l13 21 13 3q8 2 8 10v21Z" />
    <path className={s.window} d="m192 98 13-16q2-3 6-3h10v19Zm37-19h11q4 0 6 4l10 15h-27Z" />
    <circle cx="180" cy="134" r="15" className={s.wheel} /><circle cx="256" cy="134" r="15" className={s.wheel} />
    <path className={s.trace} d="M40 134h92" /><path className={s.line} d="M56 98h66M76 112h46M96 84h26" /><Arrow d="M200 44h54" head="m246 36 8 8-8 8" />
  </>,
  collision: <>
    <Ground /><circle cx="110" cy="124" r="28" className={s.fill} /><circle cx="214" cy="132" r="20" className={s.soft} />
    <Arrow d="M88 76h48" head="m128 68 8 8-8 8" /><Arrow d="M236 90h-34" head="m210 82-8 8 8 8" /><path className={s.line} d="M166 104v-14M154 110l-8-10M178 110l8-10" />
  </>,
  circular: <>
    <circle cx="160" cy="92" r="62" className={s.trace} /><circle cx="160" cy="92" r="5" className={s.fill} />
    <g className={s.turn}><Ball x={222} y={92} r={14} /><Arrow d="M206 92h-28" head="m186 84-8 8 8 8" /><Arrow d="M222 74V38" head="m214 46 8-8 8 8" /></g>
  </>,
  forces: <>
    <Ground /><rect x="124" y="92" width="72" height="60" rx="6" className={s.fill} />
    <Arrow d="M160 88V40" head="m152 48 8-8 8 8" /><Arrow d="M200 122h58" head="m250 114 8 8-8 8" /><Arrow d="M120 122H84" head="m92 114-8 8 8 8" />
  </>,
  pendulum: <>
    <path className={s.line} d="M100 24h120M110 24l-8-10M130 24l-8-10M150 24l-8-10M170 24l-8-10M190 24l-8-10M210 24l-8-10" />
    <path className={s.trace} d="M160 24v128M101 126Q160 160 219 126" />
    <g className={s.swing}><path className={s.line} d="M160 24v116" /><Ball x={160} y={142} r={16} /></g>
  </>,
  spring: <>
    <path className={s.line} d="M60 24h84M70 24l-8-10M90 24l-8-10M110 24l-8-10M130 24l-8-10" />
    <path className={s.trace} d="M44 116h236M180 116c10-52 24-52 34 0s24 52 34 0" />
    <g className={s.bounce}><path className={s.line} d="M102 24v10l-16 6 32 11-32 11 32 11-32 11 16 6v6" /><rect x="78" y="96" width="48" height="40" rx="6" className={s.fill} /></g>
  </>,
  wave: <>
    <path className={s.line} d="M24 92h272" /><path className={s.curve} d="M32 92c21-72 43-72 64 0s43 72 64 0 43-72 64 0 43 72 64 0" />
    <Ball x={64} y={38} r={7} /><Ball x={192} y={38} r={7} /><Arrow d="M72 20h112" head="m176 13 8 7-8 7M80 13l-8 7 8 7" />
  </>,
  optics: <>
    <path className={s.line} d="M24 90h272" /><path className={s.soft} d="M136 24q28 66 0 132-28-66 0-132Z" />
    <path className={s.curve} d="M28 50h108l128 64M28 130h108l128-64M28 90h236" /><Ball x={216} y={90} r={7} />
  </>,
  circuit: <>
    <path className={s.curve} d="M70 84V40h56l7-12 14 24 14-24 14 24 7-12h62v32M244 116v32H160M136 148H70v-44" /><path className={s.line} d="M50 84h40M60 104h20M136 148l24-14" />
    <circle cx="244" cy="94" r="22" className={s.fill} /><path className={s.knock} d="m232 82 24 24M256 82l-24 24" />
    <circle cx="136" cy="148" r="4" className={s.fill} /><circle cx="160" cy="148" r="4" className={s.fill} />
  </>,
  induction: <>
    <path className={s.soft} fillRule="evenodd" d="M84 28h152v124H84ZM116 58v64h88V58Z" />
    <path className={s.curve} d="M40 62h36M76 62q50 6 48 14H76q50 6 48 14H76q50 6 48 14H76q50 6 48 14H40M280 72h-36M244 72q-50 6-48 16h48q-50 6-48 16h48M244 104h36" />
  </>,
  gas: <>
    <path className={s.line} d="M96 40v112h128V40" /><rect x="100" y="58" width="120" height="16" rx="3" className={s.fill} /><path className={s.line} d="M160 58V24M140 24h40" />
    {[[122, 96], [150, 122], [186, 92], [202, 130], [124, 136], [168, 140]].map(([x, y]) => <Ball key={x} x={x} y={y} r={6} ghost />)}
    <Arrow d="M254 34v34" head="m246 60 8 8 8-8" />
  </>,
  general: <>
    <g className={s.curve}><ellipse cx="160" cy="90" rx="88" ry="30" /><ellipse cx="160" cy="90" rx="88" ry="30" transform="rotate(60 160 90)" /><ellipse cx="160" cy="90" rx="88" ry="30" transform="rotate(120 160 90)" /></g>
    <Ball x={160} y={90} r={14} /><Ball x={248} y={90} r={7} /><Ball x={116} y={14} r={7} /><Ball x={116} y={166} r={7} />
  </>,
};

/**
 * An illustration of the phenomenon a problem is about, in its branch's colour. It says what the topic is;
 * it is not a preview of the simulation and shows none of its numbers.
 */
export function PhysicsPoster({ kind, tone = "soft", animated = false, className = "" }: Readonly<{
  kind: PhysicsKind; tone?: "soft" | "solid"; animated?: boolean; className?: string;
}>) {
  return <span className={`${s.poster} ${className}`} data-field={physicsField(kind)} data-tone={tone} data-animated={animated || undefined} aria-hidden="true">
    <svg viewBox="0 0 320 180" preserveAspectRatio="xMidYMid meet" /* NOSONAR: decorative drawing in the theme's colours, an <img> cannot take them */>{DRAWINGS[kind]}</svg>
  </span>;
}
