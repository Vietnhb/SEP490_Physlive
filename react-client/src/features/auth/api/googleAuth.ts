import axios from "axios";
import { API_URL } from "../../../config/api";
import axiosClient from "../../../shared/api/client";
import type { LoginResponse } from "../../../shared/auth/types";

/** What the browser went to Google for: to sign in, or to link Google to the account already signed in. */
export type GoogleIntent = { purpose: "login"; remember: boolean } | { purpose: "link" };
export type IdentityLink = { provider: string; email: string | null; linkedAt: string; lastUsedAt: string | null };
export type IdentityLinks = { googleAvailable: boolean; links: IdentityLink[] };

const INTENT_KEY = "physlive.googleIntent";

/** Sends the browser to Google (through Supabase Auth); it comes back to /auth/google. */
export async function startGoogle(intent: GoogleIntent) {
  const response = await axios.get<{ url: string }>(`${API_URL}/auth/google/start`, { params: { origin: globalThis.location.origin }, timeout: 60000 });
  sessionStorage.setItem(INTENT_KEY, JSON.stringify(intent));
  globalThis.location.assign(response.data.url);
}

/** The intent saved before leaving for Google, read once. */
export function takeGoogleIntent(): GoogleIntent | null {
  const raw = sessionStorage.getItem(INTENT_KEY);
  sessionStorage.removeItem(INTENT_KEY);
  try { return raw ? JSON.parse(raw) as GoogleIntent : null; } catch { return null; }
}

export const loginWithGoogle = (accessToken: string) =>
  axios.post<LoginResponse>(`${API_URL}/auth/google`, { accessToken }, { timeout: 60000 }).then(response => response.data);
export const identityLinks = () => axiosClient.get<IdentityLinks>("/user/me/identities").then(response => response.data);
export const linkGoogle = (accessToken: string) => axiosClient.post<IdentityLinks>("/user/me/identities/google", { accessToken }).then(response => response.data);
export const unlinkGoogle = () => axiosClient.delete<IdentityLinks>("/user/me/identities/google").then(response => response.data);
