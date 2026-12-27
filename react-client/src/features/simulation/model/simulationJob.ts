/** The AI work this tab waits for, so a reload finds its own even when another tab started one later. */
export type RememberedJob = { id: string; text: string; savedId?: string };

const key = (userId: number) => `physlive.simulationJob.${userId}`;

export function rememberedJob(userId?: number): RememberedJob | null {
  try { return userId === undefined ? null : JSON.parse(sessionStorage.getItem(key(userId)) ?? "null") as RememberedJob | null; } catch { return null; }
}
export function rememberJob(userId: number | undefined, job: RememberedJob) {
  try { if (userId !== undefined) sessionStorage.setItem(key(userId), JSON.stringify(job)); } catch { /* storage is off: the server still knows the work */ }
}
export function forgetJob(userId: number | undefined) {
  try { if (userId !== undefined) sessionStorage.removeItem(key(userId)); } catch { /* nothing was kept */ }
}
