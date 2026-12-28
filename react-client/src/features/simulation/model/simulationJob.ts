import { latestJob } from "../../../shared/api/longJob";
import { heldNames, holdName } from "../../../shared/lib/tab";

/** The AI work this tab waits for, so a reload finds its own even when another tab started one later. */
export type RememberedJob = { id: string; text: string; savedId?: string };

const waiting = (id: string) => `physlive.simulationJob.${id}`;
const key = (userId: number) => `physlive.simulationJob.${userId}`;

export function rememberedJob(userId?: number): RememberedJob | null {
  try { return userId === undefined ? null : JSON.parse(sessionStorage.getItem(key(userId)) ?? "null") as RememberedJob | null; } catch { return null; }
}
export function rememberJob(userId: number | undefined, job: RememberedJob) {
  void holdName(waiting(job.id));
  try { if (userId !== undefined) sessionStorage.setItem(key(userId), JSON.stringify(job)); } catch { /* storage is off: the server still knows the work */ }
}
export function forgetJob(userId: number | undefined) {
  try { if (userId !== undefined) sessionStorage.removeItem(key(userId)); } catch { /* nothing was kept */ }
}

/** The latest work whose page is gone, or was on another computer; work an open tab waits for stays with that tab. */
export async function leftJob() {
  const job = await latestJob("SIMULATION");
  return job && (await heldNames()).has(waiting(job.id)) ? null : job;
}
