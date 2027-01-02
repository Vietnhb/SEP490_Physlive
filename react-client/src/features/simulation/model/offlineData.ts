import type { GeneratedSimulationResult, IntentResult } from "../api/simulationUnderstandingApi";
import type { OfflinePlan, PackedRun } from "./offlineRuns";

/** What one offline page is made of: the simulation without the plan's signature, and every run its sliders can reach. */
export type OfflineData = {
  simulation: Pick<GeneratedSimulationResult, "description" | "parameters" | "simulationSpec">;
  explanation?: string;
  formulas?: IntentResult["formulas"];
  defaults?: string[];
  plan: OfflinePlan;
  runs: Record<string, PackedRun>;
  exportedAt: string;
};

/** The element that carries the data inside the page: gzip, then base64. */
export const OFFLINE_DATA_ID = "physlive-data";

const through = (stream: ReadableStream, change: GenericTransformStream) => new Response(stream.pipeThrough(change as ReadableWritablePair));

export async function packText(content: string): Promise<string> {
  const bytes = new Uint8Array(await through(new Blob([content]).stream(), new CompressionStream("gzip")).arrayBuffer());
  let text = "";
  for (let index = 0; index < bytes.length; index += 0x8000) text += String.fromCharCode(...bytes.subarray(index, index + 0x8000));
  return btoa(text);
}

export async function unpackData(text: string): Promise<OfflineData> {
  const bytes = Uint8Array.from(atob(text.trim()), letter => letter.codePointAt(0)!);
  return await through(new Blob([bytes]).stream(), new DecompressionStream("gzip")).json() as OfflineData;
}
