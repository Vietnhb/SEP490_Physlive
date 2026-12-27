import { changesData, invalidateServerData } from "./queryClient";
import axios, { type InternalAxiosRequestConfig } from "axios";
import { API_URL } from "../../config/api";
import { clearToken, getToken } from "../lib/token";
import { noteServerDate } from "../lib/serverClock";
import { useSessionStore } from "../auth/sessionStore";

export function newId(): string {
  const random = globalThis.crypto;
  if (typeof random.randomUUID === "function") return random.randomUUID();
  // randomUUID needs a secure context (https or localhost); getRandomValues works everywhere
  const bytes = random.getRandomValues(new Uint8Array(16));
  // the same shape as randomUUID, version 4
  bytes[6] = (bytes[6] & 0x0f) | 0x40; bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, byte => byte.toString(16).padStart(2, "0")).join("");
  return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join("-");
}

/** This tab's id, so it can tell its own changes from other tabs' in realtime events. */
export const realtimeClientId = newId();

const axiosClient = axios.create({
    baseURL: API_URL
});
axiosClient.interceptors.request.use((config) => {
    // Bound reads without shortening long-running AI/solver requests.
    if (config.method === "get" && !config.timeout) config.timeout = 15000;
    const token = getToken();
    if (token) {
        config.headers.Authorization = `Bearer ${token}`
    }
    config.headers["X-PhysLive-Client"] = realtimeClientId;
    return config;
});
type ReadRetryConfig = InternalAxiosRequestConfig & { readRetryCount?: number };
/** The Authorization header a request sent now would carry. */
const currentAuthorization = () => {
    const token = getToken();
    return token ? `Bearer ${token}` : undefined;
};
axiosClient.interceptors.response.use(response => {
    noteServerDate(response.headers.date);
    // accepted only: the change comes with the end of the work (see longJob.ts)
    if (response.status !== 202 && ["post", "put", "patch", "delete"].includes(response.config.method ?? "")
      && changesData(response.config.url)) invalidateServerData(response.config.url);
    return response;
}, async (error: unknown) => {
    if (!axios.isAxiosError(error) || axios.isCancel(error)) throw error;
    const config = error.config as ReadRetryConfig | undefined;
    const status = error.response?.status;
    if (status === 403 && error.response?.data?.code === "PASSWORD_CHANGE_REQUIRED" && config) {
        const currentToken = getToken();
        const store = useSessionStore.getState();
        if (currentToken && config.headers.Authorization === `Bearer ${currentToken}` && store.user) {
            store.setUser({ ...store.user, mustChangePassword: true });
        }
    }
    if (status === 401 && config) {
        if (config.headers.Authorization === currentAuthorization()) {
            clearToken();
            useSessionStore.getState().setUser(null);
        }
    }
    const transient = error.code !== "ECONNABORTED" && (status === undefined || [502, 503, 504].includes(status));
    if (!config) throw error;
    if (config?.method !== "get" || !transient || (config.readRetryCount ?? 0) >= 1) throw error;
    const authorization = config.headers.Authorization;
    config.readRetryCount = (config.readRetryCount ?? 0) + 1;
    await new Promise(resolve => setTimeout(resolve, 500 * config.readRetryCount!));
    // Never replay a previous user's request after a login/logout.
    if (config.signal?.aborted || authorization !== currentAuthorization()) throw error;
    return axiosClient.request(config);
});
export default axiosClient;