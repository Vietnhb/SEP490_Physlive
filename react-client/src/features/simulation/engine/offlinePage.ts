import offline from "virtual:offline-page";
import { computeSimulationRuns, type GeneratedSimulationResult, type IntentResult, type SimulationValidation } from "../api/simulationUnderstandingApi";
import { OFFLINE_DATA_ID, packText, type OfflineData } from "../model/offlineData";
import { MOST_RUNS, offlineKey, offlinePlan, offlineValues, packRun, type PackedRun } from "../model/offlineRuns";
import type { SolverTimeline } from "../model/svgScene";
import type { TeacherPresentation } from "../model/teacherPresentation";

/** Unpacks the page's own code. Packed, no text inside it can end the element that holds it, and the file is half the size. */
const LOADER = `(async()=>{const bytes=Uint8Array.from(atob(document.getElementById("physlive-page").textContent),letter=>letter.charCodeAt(0));`
  + `const script=document.createElement("script");script.textContent=await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip"))).text();document.body.append(script)})()`
  + `.catch(()=>{document.getElementById("root").textContent="Trình duyệt này quá cũ để mở mô phỏng. Hãy dùng bản mới của Chrome, Edge, Firefox hoặc Safari."})`;

/** How long the teacher may be kept waiting, in milliseconds; a run that takes seconds to solve gets fewer stops instead. */
const PATIENCE = 40_000;
const AT_ONCE = 30;
const FIRST = 6;

type Shown = { timeline: SolverTimeline; presentation: TeacherPresentation; validation: SimulationValidation; parameters: Record<string, number> };

/**
 * One file with the whole simulation as the teacher sees it: the scene, its sliders, the tables and charts, the laws and
 * the explanation. Each stop of each slider is solved on the server now, so the file needs no connection later.
 */
export async function offlinePage(simulation: GeneratedSimulationResult, intent: Pick<IntentResult, "explanation" | "formulas" | "defaults"> | null,
  shown: Shown, onProgress: (done: number, all: number) => void, signal: AbortSignal): Promise<string> {
  let plan = offlinePlan(simulation.parameters, shown.parameters), wanted = offlineValues(plan);
  const runs: Record<string, PackedRun> = { [offlineKey(plan.levels, shown.parameters)]: packRun({ solverTimeline: shown.timeline, presentation: shown.presentation, validation: shown.validation }) };
  /** What one run takes, in milliseconds; known after the first few. */
  let each = 0;
  for (let done = 0; done < wanted.length;) {
    onProgress(done, wanted.length);
    const asked = performance.now();
    const solved = await computeSimulationRuns(simulation, wanted.slice(done, done + (each ? AT_ONCE : FIRST)), signal);
    for (const run of solved) {
      // where the physics has no answer (a ramp too flat to slide) the stop is left out, and the page says so there
      if (run) runs[offlineKey(plan.levels, wanted[done])] = packRun(run);
      done++;
    }
    if (each) continue;
    each = Math.max(1, (performance.now() - asked) / Math.max(1, solved.length));
    if (each * wanted.length > PATIENCE) {
      plan = offlinePlan(simulation.parameters, shown.parameters, Math.max(simulation.parameters.length * 3, Math.min(MOST_RUNS, Math.floor(PATIENCE / each))));
      wanted = offlineValues(plan).filter(values => !runs[offlineKey(plan.levels, values)]);
      done = 0;
      const kept = new Set([offlineKey(plan.levels, plan.start), ...offlineValues(plan).map(values => offlineKey(plan.levels, values))]);
      for (const key of Object.keys(runs)) if (!kept.has(key)) delete runs[key];
    }
  }
  const spec = { ...simulation.simulationSpec };
  delete spec.solverTimeline;
  const data: OfflineData = { plan, runs, exportedAt: new Date().toISOString(),
    simulation: { description: simulation.description, parameters: simulation.parameters, simulationSpec: spec },
    explanation: intent?.explanation ?? simulation.explanation, formulas: intent?.formulas ?? simulation.formulas, defaults: intent?.defaults };
  const style = offline.style.replaceAll(/<\/style/gi, String.raw`<\/style`);
  // the page may reach nothing outside itself; the frame the scene runs in takes over this policy
  return `<!doctype html><html lang="vi" data-theme-effective="light"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">`
    + `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline' 'unsafe-eval'; worker-src blob:; img-src blob: data:; font-src data:; frame-src 'self' about: blob: data:; style-src 'unsafe-inline'; connect-src 'none'">`
    + `<title>PhysLive</title><style>${style}</style></head><body><div id="root"></div>`
    + `<script type="text/plain" id="${OFFLINE_DATA_ID}">${await packText(JSON.stringify(data))}</script>`
    + `<script type="text/plain" id="physlive-page">${await packText(offline.script)}</script><script>${LOADER}</script></body></html>`;
}
