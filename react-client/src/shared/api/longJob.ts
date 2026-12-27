import axios, { AxiosError, type AxiosResponse, type InternalAxiosRequestConfig } from "axios";
import { API_HEADERS, API_URL } from "../../config/api";
import { getToken } from "../lib/token";
import axiosClient, { newId } from "./client";
import { invalidateServerData } from "./queryClient";

/**
 * Work the server does apart from the page: the page names it, may be reloaded or closed while it runs, and finds it
 * again by its id. Sending the same id twice never starts the work twice.
 */
const JOB_HEADER = "X-PhysLive-Job";
/** The server gives a sign of life every fifteen seconds; a connection silent for longer than this is dead. */
const SILENCE_MS = 45_000;

export type JobState<T = unknown> = {
  id: string; kind: string; startedAt: string; status: "RUNNING" | "DONE" | "FAILED"; asked: unknown; httpStatus?: number; answer?: T;
};
export type JobHeaders = Record<string, string>;

const REFUSED = "ERR_JOB_REFUSED", LOST = "ERR_JOB_LOST";
export const JOB_LOST = "Máy chủ vừa khởi động lại nên lượt này bị ngắt giữa chừng. Nội dung của bạn vẫn còn, hãy bấm gửi lại.";
/** Work that ended badly reads like a request that did, so a page tells both the same way. */
const jobError = (code: string, status: number, data: { message?: string }) => new AxiosError(data.message, code, undefined, undefined,
  { status, data, statusText: "", headers: {}, config: {} as InternalAxiosRequestConfig });
/** The server no longer knows the work: it was restarted while the work ran, or the result was kept too long ago. */
export const isJobLost = (cause: unknown) => axios.isAxiosError(cause) && cause.code === LOST;

export const newJobId = newId;
export const getJob = <T>(id: string, signal?: AbortSignal) => axiosClient.get<JobState<T>>(`/jobs/${id}`, { signal }).then(response => response.data);
/** The newest work of a kind this person started and has not taken the result of, from any browser. */
export const latestJob = (kind: string, signal?: AbortSignal) =>
  axiosClient.get<JobState | "">("/jobs/latest", { params: { kind }, signal }).then(response => response.data || null);
/** The page keeps the result itself now, or does not want it: the server need not offer it again. */
export const jobTaken = (id: string) => axiosClient.post<void>(`/jobs/${id}/taken`);

const statusOf = (cause: unknown) => axios.isAxiosError(cause) ? cause.response?.status : undefined;
const pause = (ms: number, signal?: AbortSignal) => new Promise<void>(resolve => {
  const timer = globalThis.setTimeout(resolve, ms);
  signal?.addEventListener("abort", () => { globalThis.clearTimeout(timer); resolve(); }, { once: true });
});

/** Returns once the server says the work is done; true only then, false when the connection ended before. */
async function untilDone(id: string, signal?: AbortSignal) {
  const silence = new AbortController();
  const stop = () => silence.abort();
  signal?.addEventListener("abort", stop, { once: true });
  let timer = globalThis.setTimeout(stop, SILENCE_MS);
  try {
    const response = await fetch(`${API_URL}/jobs/${id}/events`, {
      headers: { ...API_HEADERS, Accept: "text/event-stream", Authorization: `Bearer ${getToken()}` }, cache: "no-store", signal: silence.signal,
    });
    if (!response.ok || !response.body) return false;
    const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
    let tail = "";
    for (;;) {
      const { done, value } = await reader.read();
      if (done) return false;
      globalThis.clearTimeout(timer);
      timer = globalThis.setTimeout(stop, SILENCE_MS);
      tail = (tail + value).slice(-64);
      if (/event:\s*done/.test(tail)) return true;
    }
  } finally {
    globalThis.clearTimeout(timer);
    signal?.removeEventListener("abort", stop);
  }
}

/** Waits for work already started, through lost connections and a sleeping computer, until it ends or the page is left. */
export async function waitForJob<T>(id: string, signal?: AbortSignal): Promise<T> {
  let wait = 1_000;
  for (;;) {
    signal?.throwIfAborted();
    try {
      const state = await getJob<T>(id, signal);
      if (state.status === "DONE") return state.answer as T;
      if (state.status === "FAILED") {
        const told = (state.answer as { message?: string } | undefined)?.message;
        throw jobError(REFUSED, state.httpStatus ?? 500, { message: told || "Máy chủ không thể hoàn tất bước này. Vui lòng thử lại." });
      }
      if (await untilDone(id, signal)) { wait = 1_000; continue; }
    } catch (cause) {
      if (signal?.aborted || axios.isAxiosError(cause) && cause.code === REFUSED) throw cause;
      const status = statusOf(cause);
      if (status === 404) throw jobError(LOST, 404, { message: JOB_LOST });
      if (status === 401 || status === 403) throw cause;
    }
    await pause(wait, signal);
    wait = Math.min(wait * 2, 15_000);
  }
}

/** Whether the server got a request whose answer never came back. */
async function received(id: string, signal?: AbortSignal) {
  for (const wait of [1_000, 3_000, 8_000, 15_000]) {
    await pause(wait, signal);
    if (signal?.aborted) return false;
    try { await getJob(id, signal); return true; }
    catch (cause) { if (statusOf(cause) !== undefined) return false; }
  }
  return false;
}

/**
 * Sends work and waits for its result. A server from before this existed answers when the work is done, which is
 * taken as it comes.
 */
export async function runJob<T>(send: (headers: JobHeaders) => Promise<AxiosResponse<T>>, id = newJobId(), signal?: AbortSignal): Promise<T> {
  let response: AxiosResponse<T>;
  try {
    response = await send({ [JOB_HEADER]: id });
  } catch (cause) {
    const unanswered = axios.isAxiosError(cause) && !axios.isCancel(cause) && (!cause.response || [502, 504, 522, 524].includes(cause.response.status));
    if (!unanswered || !await received(id, signal)) throw cause;
    return waitForJob<T>(id, signal);
  }
  if (response.status !== 202) return response.data;
  const result = await waitForJob<T>(id, signal);
  invalidateServerData(response.config.url);
  return result;
}
