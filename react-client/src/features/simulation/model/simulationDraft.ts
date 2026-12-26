import type { GeneratedSimulationResult, IntentResult, SimulationValidation } from "../api/simulationUnderstandingApi";
import type { SolverTimeline } from "./svgScene";
import type { TeacherPresentation } from "./teacherPresentation";

/** The workspace's unsaved work as it stands: a described situation, with its simulation and slider values once built. */
export type SimulationDraft = {
  text: string; intent: IntentResult | null; simulation: GeneratedSimulationResult | null; liveTimeline: SolverTimeline | null;
  presentation: TeacherPresentation | null; validation: SimulationValidation | null; values: Record<string, number>; runValues: Record<string, number>;
};

// a run holds thousands of instants, too much for localStorage; a flag there tells at once whether there is a draft to wait for
const DATABASE = "physlive", STORE = "simulation-drafts";
const flag = (userId: number) => `physlive.simulationDraft.${userId}`;

function inStore<T>(mode: IDBTransactionMode, act: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    const opening = indexedDB.open(DATABASE, 1);
    opening.onupgradeneeded = () => { opening.result.createObjectStore(STORE); };
    opening.onerror = () => reject(opening.error ?? new Error("IndexedDB unavailable"));
    opening.onsuccess = () => {
      const database = opening.result;
      const transaction = database.transaction(STORE, mode);
      const request = act(transaction.objectStore(STORE));
      transaction.oncomplete = () => { database.close(); resolve(request.result); };
      transaction.onabort = () => { database.close(); reject(transaction.error ?? new Error("IndexedDB write refused")); };
    };
  });
}

/** Each account keeps its own draft on this browser: the latest unsaved simulation. */
export const hasDraft = (userId?: number) => {
  try { return userId !== undefined && localStorage.getItem(flag(userId)) !== null; } catch { return false; }
};
export const readDraft = (userId: number) => inStore<SimulationDraft | undefined>("readonly", store => store.get(userId));
export async function writeDraft(userId: number, draft: SimulationDraft) {
  await inStore("readwrite", store => store.put(draft, userId));
  localStorage.setItem(flag(userId), "1");
}
export async function clearDraft(userId: number) {
  try { localStorage.removeItem(flag(userId)); } catch { /* storage is off: there was no draft either */ }
  await inStore("readwrite", store => store.delete(userId));
}
