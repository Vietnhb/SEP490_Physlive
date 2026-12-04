import { useEffect, useRef } from "react";
import { useNavigate } from "react-router-dom";
import axios from "axios";
import { linkGoogle, loginWithGoogle, takeGoogleIntent } from "../api/googleAuth";
import { setToken } from "../../../shared/lib/token";
import { useSessionStore } from "../../../shared/auth/sessionStore";
import { landingPath } from "../model/landing";
import "../styles/account.css";

function failure(err: unknown, fallback: string) {
  return axios.isAxiosError<{ message?: string }>(err) ? err.response?.data?.message ?? fallback : fallback;
}

/**
 * Where Supabase sends the browser back after Google: the access token arrives in the address fragment, is taken out
 * of the address at once, and handed to the PhysLive server, which signs in or links the account.
 */
export default function GoogleCallback() {
  const navigate = useNavigate();
  const setUser = useSessionStore(state => state.setUser);
  const started = useRef(false);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    const fragment = new URLSearchParams(globalThis.location.hash.slice(1));
    const query = new URLSearchParams(globalThis.location.search);
    globalThis.history.replaceState(null, "", globalThis.location.pathname);
    const token = fragment.get("access_token");
    const refused = fragment.get("error_description") ?? query.get("error_description") ?? fragment.get("error") ?? query.get("error");
    const intent = takeGoogleIntent();
    const back = (path: string, state: Record<string, string>) => navigate(path, { replace: true, state });

    if (!intent) { back("/login", { googleError: "Phiên đăng nhập Google không hợp lệ hoặc đã dùng. Vui lòng thử lại." }); return; }
    if (intent.purpose === "link") {
      if (!token) { back("/profile", { googleError: refused ? "Google từ chối liên kết: " + refused : "Chưa liên kết được Google." }); return; }
      linkGoogle(token)
        .then(links => {
          const email = links.links.find(link => link.provider === "google")?.email;
          back("/profile", { googleMessage: "Đã liên kết Google" + (email ? " (" + email + ")" : "") + ". Từ nay bạn có thể đăng nhập bằng Google." });
        })
        .catch((err: unknown) => back("/profile", { googleError: failure(err, "Chưa liên kết được Google.") }));
      return;
    }
    if (!token) { back("/login", { googleError: refused ? "Google từ chối đăng nhập: " + refused : "Chưa đăng nhập được bằng Google." }); return; }
    loginWithGoogle(token)
      .then(response => {
        setToken(response.token, intent.remember);
        setUser(response.user);
        navigate(landingPath(response.user), { replace: true });
      })
      .catch((err: unknown) => back("/login", { googleError: failure(err, "Chưa đăng nhập được bằng Google.") }));
  }, [navigate, setUser]);

  return <main className="account-auth-page">
    <div className="account-callback" role="status" aria-live="polite">
      <span className="account-spinner" aria-hidden="true" />
      <p>Đang hoàn tất đăng nhập Google…</p>
    </div>
  </main>;
}
