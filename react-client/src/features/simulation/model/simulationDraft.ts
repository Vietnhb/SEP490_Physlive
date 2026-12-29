import type { GeneratedSimulationResult, IntentResult, SimulationValidation } from "../api/simulationUnderstandingApi";
import type { SolverTimeline } from "./svgScene";
import type { TeacherPresentation } from "./teacherPresentation";
import { heldNames, isNamed, tabName } from "../../../shared/lib/tab";

/** A workspace tab's unsaved work as it stands: a described situation, with its simulation and slider values once built. */
export type SimulationDraft = {
  text: string; intent: IntentResult | null; simulation: GeneratedSimulationResult | null; liveTimeline: SolverTimeline | null;
  presentation: TeacherPresentation | null; validation: SimulationValidation | null; values: Record<string, number>; runValues: Record<string, number>;
};

// a run holds thousands of instants, too much for localStorage; a flag there tells at once whether there is a draft to wait for
const DATABASE = "physlive", STORE = "simulation-drafts";
const flag = (userId: number) => `physlive.simulationDraft.${userId}`;
type KeptDraft = SimulationDraft & { at?: number };

function inStore<T>(mode: IDBTransactionMode, act: (store: IDBObjectStore, answer: (value: T) => void) => void): Promise<T | undefined> {
  return new Promise((resolve, reject) => {
    const opening = indexedDB.open(DATABASE, 1);
    opening.onupgradeneeded = () => { opening.result.createObjectStore(STORE); };
    opening.onerror = () => reject(opening.error ?? new Error("IndexedDB unavailable"));
    opening.onsuccess = () => {
      const database = opening.result;
      const transaction = database.transaction(STORE, mode);
      let answer: T | undefined;
      act(transaction.objectStore(STORE), value => { answer = value; });
      transaction.oncomplete = () => { database.close(); resolve(answer); };
      transaction.onabort = () => { database.close(); reject(transaction.error ?? new Error("IndexedDB write refused")); };
    };
  });
}

/** An account's drafts are kept under its tabs' names; one kept before tabs had names is under the account's number. */
const isOf = (userId: number, key: IDBValidKey) => key === userId || String(key).startsWith(`${flag(userId)}.`);

/** Whether this browser keeps an unsaved simulation of the account, in this tab or another. */
export const hasDraft = (userId?: number) => {
  try { return userId !== undefined && localStorage.getItem(flag(userId)) !== null; } catch { return false; }
};

/** A new tab takes over the latest draft whose tab was closed; a draft of an open tab stays there. */
async function takeOver(userId: number, tab: string) {
  const open = await heldNames();
  await inStore("readwrite", store => {
    let latest: { key: IDBValidKey; draft: KeptDraft } | undefined;
    const drafts = store.openCursor();
    drafts.onsuccess = () => {
      const entry = drafts.result;
      if (entry) {
        const draft = entry.value as KeptDraft;
        if (isOf(userId, entry.key) && !open.has(String(entry.key)) && (draft.at ?? 0) >= (latest?.draft.at ?? 0)) latest = { key: entry.key, draft };
        entry.continue();
      } else if (latest) {
        store.delete(latest.key);
        store.put(latest.draft, tab);
      }
    };
  });
}

const takenOver = new Map<number, Promise<void>>();

/** This tab's own draft. */
export async function readDraft(userId: number): Promise<SimulationDraft | undefined> {
  if (!isNamed(flag(userId))) takenOver.set(userId, tabName(flag(userId)).then(tab => takeOver(userId, tab)));
  await takenOver.get(userId);
  const tab = await tabName(flag(userId));
  return inStore<SimulationDraft>("readonly", (store, answer) => {
    const own = store.get(tab);
    own.onsuccess = () => answer(own.result as SimulationDraft);
  });
}

export async function writeDraft(userId: number, draft: SimulationDraft) {
  const tab = await tabName(flag(userId));
  await inStore("readwrite", store => { store.put({ ...draft, at: Date.now() } satisfies KeptDraft, tab); });
  localStorage.setItem(flag(userId), "1");
}

export async function clearDraft(userId: number) {
  const tab = await tabName(flag(userId));
  const others = await inStore<boolean>("readwrite", (store, answer) => {
    store.delete(tab);
    const keys = store.getAllKeys();
    keys.onsuccess = () => answer(keys.result.some(key => isOf(userId, key)));
  });
  if (!others) try { localStorage.removeItem(flag(userId)); } catch { /* storage is off: there was no draft either */ }
}
