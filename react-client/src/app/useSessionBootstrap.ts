import { useEffect, useState } from "react";
import axios from "axios";
import { getMe } from "../features/account/api/userApi";
import { useSessionStore } from "../shared/auth/sessionStore";
import { clearToken, getToken } from "../shared/lib/token";
import { isTokenExpired } from "../shared/lib/jwt";

export function useSessionBootstrap() {
  const setUser = useSessionStore(state => state.setUser);
  const [authReady, setAuthReady] = useState(false);
  /** The server cannot be reached; the sign-in is kept and asked about again until it can. */
  const [serverAway, setServerAway] = useState(false);
  useEffect(() => {
    const token = getToken();
    if (!token || isTokenExpired(token)) {
      if (token) clearToken();
      setUser(null);
      void Promise.resolve().then(() => setAuthReady(true));
      return;
    }
    let active = true;
    let timer: ReturnType<typeof globalThis.setTimeout> | undefined;
    let wait = 1_000;
    const ready = () => { setServerAway(false); setAuthReady(true); };
    const ask = () => void getMe()
      .then((user) => {
        if (!active) return;
        if (getToken() === token) setUser(user);
        ready();
      })
      .catch((error) => {
        if (!active) return;
        if (getToken() !== token) return ready();
        if (axios.isAxiosError(error) && (error.response?.status === 401 || error.response?.status === 403)) {
          clearToken();
          setUser(null);
          return ready();
        }
        // a server being updated or a lost network says nothing about the sign-in: sending to the login page would lose the page
        setServerAway(true);
        timer = globalThis.setTimeout(ask, wait);
        wait = Math.min(wait * 2, 5_000);
      });
    ask();
    return () => {
      active = false;
      globalThis.clearTimeout(timer);
    };
  }, [setUser]);

  return { authReady, serverAway };
}