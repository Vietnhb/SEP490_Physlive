import { niceStep } from "../../simulation/model/sceneModel";
import { viNumber } from "../model/personalVersions";
import s from "./TrialChart.module.css";

const WIDTH = 340, HEIGHT = 210, LEFT = 52, RIGHT = 14, TOP = 12, BOTTOM = 42;

/** Round marks that cover the values, with room around a single one. */
function scale(values: readonly number[]) {
  const low = Math.min(...values), high = Math.max(...values);
  const size = Math.max(Math.abs(low), Math.abs(high));
  // values that differ only by the solver's rounding are one level line, not a slope
  const room = high - low > size * 1e-3 ? 0 : size * 0.5 || 0.5;
  const step = niceStep(high - low + 2 * room, 4);
  const first = Math.floor((low - room) / step) * step, last = Math.ceil((high + room) / step) * step;
  return { min: first, max: last, marks: Array.from({ length: Math.round((last - first) / step) + 1 }, (_, index) => Number((first + index * step).toPrecision(8))) };
}

/** The recorded runs of an investigation as points: the parameter across, what was read then upwards. */
export function TrialChart({ points, x, y }: Readonly<{ points: readonly { x: number; y: number }[]; x: string; y: string }>) {
  const drawn = points.filter(point => Number.isFinite(point.x) && Number.isFinite(point.y)).sort((a, b) => a.x - b.x);
  if (new Set(drawn.map(point => point.x)).size < 2) return null;
  const across = scale(drawn.map(point => point.x)), up = scale(drawn.map(point => point.y));
  const left = (value: number) => LEFT + (value - across.min) / (across.max - across.min) * (WIDTH - LEFT - RIGHT);
  const top = (value: number) => HEIGHT - BOTTOM - (value - up.min) / (up.max - up.min) * (HEIGHT - TOP - BOTTOM);
  return <figure className={s.chart}>
    <figcaption>{y}</figcaption>
    <svg viewBox={`0 0 ${WIDTH} ${HEIGHT}`} role="img" aria-label={`Đồ thị ${y} theo ${x}: ${drawn.map(point => `${viNumber(point.x)} → ${viNumber(point.y)}`).join("; ")}`}>
      {up.marks.map(mark => <g key={mark}><line x1={LEFT} x2={WIDTH - RIGHT} y1={top(mark)} y2={top(mark)} /><text x={LEFT - 7} y={top(mark) + 4} textAnchor="end">{viNumber(mark)}</text></g>)}
      {across.marks.map(mark => <text key={mark} x={left(mark)} y={HEIGHT - BOTTOM + 17} textAnchor="middle">{viNumber(mark)}</text>)}
      <text x={(LEFT + WIDTH - RIGHT) / 2} y={HEIGHT - 6} textAnchor="middle">{x}</text>
      <polyline points={drawn.map(point => `${left(point.x)},${top(point.y)}`).join(" ")} />
      {drawn.map((point, index) => <circle key={index} /* NOSONAR: read-only points rebuilt from the same runs on every render */ cx={left(point.x)} cy={top(point.y)} r={5}><title>{`${viNumber(point.x)} → ${viNumber(point.y)}`}</title></circle>)}
    </svg>
  </figure>;
}
