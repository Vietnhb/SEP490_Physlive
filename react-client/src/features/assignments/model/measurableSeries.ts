import type { Simulation } from "../../../shared/types/physlive";
import { prettyUnit, quantityName, type SceneDescriptor } from "../../simulation/model/sceneModel";
import type { SolverTimeline } from "../../simulation/model/svgScene";
import { withoutUnitSuffix } from "../../../shared/lib/textEdges";

export type MeasurableSeries = { source: string; label: string; unit: string };
type StoredScene = { presentation?: { scene?: SceneDescriptor }; simulationSpec?: { solverTimeline?: SolverTimeline; solverFieldMeta?: Record<string, { label?: string; unit?: string; participantLabel?: string }> } };

/** The stored solver timeline of a scene built by the new pipeline (its run carries no `time` series of its own). */
const storedTimeline = (simulation: Simulation | null) => (simulation?.result as StoredScene | undefined)?.simulationSpec?.solverTimeline;

/**
 * What a measurement can sample. Older runs list their series in `visualization`; scenes built by the new pipeline keep
 * theirs in the stored solver timeline, named by the scene's fields (the backend samples them as `timeline.<field>`).
 */
export function measurableSeries(simulation: Simulation | null): MeasurableSeries[] {
  const listed = simulation?.visualization?.series ?? [];
  if (listed.length) return listed.map(item => ({ source: item.source, label: item.label, unit: item.unit ?? "" }));
  const scene = (simulation?.result as StoredScene | undefined)?.presentation?.scene;
  const frame = storedTimeline(simulation)?.frames?.[0]?.values;
  const frames = storedTimeline(simulation)?.frames ?? [];
  const varies = (key: string) => frames.some(item => item.values[key] !== frame?.[key]);
  if (!frame) return [];
  if (!scene?.fields) return solverSeries(simulation, frame, varies);
  // values that change over time come first: a constant (a stopping time, say) reads the same at every instant
  const keys = [...new Set([...(scene.observables ?? []), ...Object.keys(scene.fields)])]
    .filter(key => scene.fields[key] && typeof frame[key] === "number")
    .sort((a, b) => Number(varies(b)) - Number(varies(a)));
  return keys.map(key => {
    const field = scene.fields[key];
    const unit = prettyUnit(field.unit ?? "");
    // labels often end with their unit already ("Vận tốc (m/s)"); the form adds it back once
    const name = withoutUnitSuffix(field.caption || field.label || key).trim() || key;
    return { source: `timeline.${key}`, label: quantityName(name, field.object), unit };
  });
}

/** Saved scenes without a stored presentation still name every solved value in the solver's field metadata. */
function solverSeries(simulation: Simulation | null, frame: Record<string, number>, varies: (key: string) => boolean): MeasurableSeries[] {
  const meta = (simulation?.result as StoredScene | undefined)?.simulationSpec?.solverFieldMeta ?? {};
  // the oldest saves name nothing: their keys are offered as they are rather than no quantity at all
  const keys = Object.keys(meta).length ? Object.keys(meta) : Object.keys(frame).filter(key => !/(^|\.)(t|time|present)$/i.test(key));
  return keys.filter(key => typeof frame[key] === "number")
    .sort((a, b) => Number(varies(b)) - Number(varies(a)))
    .map(key => {
      const field = meta[key] ?? {};
      const name = withoutUnitSuffix(field.label || key).trim() || key;
      return { source: `timeline.${key}`, label: quantityName(name, field.participantLabel), unit: prettyUnit(field.unit ?? "") };
    });
}

/** The last time a measurement can be taken at, in seconds, rounded to the millisecond (solver ends land on 7.4999…). */
export function simulationEnd(simulation: Simulation | null) {
  const end = simulation?.time?.at(-1) ?? storedTimeline(simulation)?.frames?.at(-1)?.t ?? 0;
  return Math.round(end * 1000) / 1000;
}

export const hasSolvedScene = (simulation: Simulation | null) => Boolean(storedTimeline(simulation)?.frames?.length);

/** What every quantity of a stored scene reads when the run ends. */
export const solvedEnd = (simulation: Simulation | null) => storedTimeline(simulation)?.frames?.at(-1)?.values ?? {};

/** The quantity to watch at the end of the motion: one that is not back at zero there, such as the height of a body that has landed. */
export function endQuantity(simulation: Simulation | null) {
  const series = measurableSeries(simulation);
  const frames = storedTimeline(simulation)?.frames ?? [];
  const at = (index: number, source: string) => Math.abs(frames.at(index)?.values[source.replace(/^timeline\./, "")] ?? 0);
  const telling = series.find(({ source }) => at(-1, source) > 0.01 * Math.max(...frames.map((_, index) => at(index, source))));
  return (telling ?? series[0])?.source ?? "";
}
