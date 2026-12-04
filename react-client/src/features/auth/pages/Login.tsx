import { useEffect, useRef, useState, type FormEvent } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import axios from "axios";
import { LOGIN_TIMEOUT_SECONDS, login } from "../api/authApi";
import { getRememberedEmail, setRememberedEmail, setToken } from "../../../shared/lib/token";
import { useSessionStore } from "../../../shared/auth/sessionStore";
import LearningIcon from "../../../shared/ui/LearningIcon";
import { landingPath } from "../model/landing";
import { startGoogle } from "../api/googleAuth";
import GoogleMark from "../components/GoogleMark";
import TrajectoryFigure from "../components/TrajectoryFigure";
import DotField from "../../../shared/effects/DotField";
import Aurora from "../../../shared/effects/Aurora";
import { SplitWords } from "../../../shared/effects/Motion";
import { useEffectiveTheme } from "../../../shared/theme/themeStore";
import { inAndroidApp } from "../../../shared/lib/appShell";
import "../styles/account.css";

const AURORA_DARK: [string, string, string] = ["#1d4ed8", "#22d3ee", "#8b5cf6"];
const AURORA_LIGHT: [string, string, string] = ["#3b82f6", "#06b6d4", "#8b5cf6"];


function loginErrorMessage(err: unknown) {
  if (axios.isCancel(err)) return "Đã hủy đăng nhập. Bạn có thể thử lại.";
  if (axios.isAxiosError(err) && (err.code === "ECONNABORTED" || err.code === "ETIMEDOUT")) return `Máy chủ chưa phản hồi sau ${LOGIN_TIMEOUT_SECONDS} giây. Vui lòng thử đăng nhập lại.`;
  if (axios.isAxiosError<{ message?: string }>(err) && err.response) return err.response.data?.message ?? (err.response.status === 401 ? "Email hoặc mật khẩu không đúng." : "Không thể đăng nhập.");
  return "Không thể kết nối tới máy chủ.";
}

export default function Login() {
  const navigate = useNavigate();
  const theme = useEffectiveTheme();
  const setUser = useSessionStore((state) => state.setUser);
  const [email, setEmail] = useState(getRememberedEmail);
  const [remember, setRemember] = useState(true);
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [capsLock, setCapsLock] = useState(false);
  const [loading, setLoading] = useState(false);
  const [slow, setSlow] = useState(false);
  const location = useLocation();
  const [error, setError] = useState(() => (location.state as { googleError?: string } | null)?.googleError ?? "");
  const [leaving, setLeaving] = useState(false);
  const requestRef = useRef<AbortController | null>(null);

  useEffect(() => () => {
    const request = requestRef.current;
    requestRef.current = null;
    request?.abort();
  }, []);
  useEffect(() => {
    if (!loading) return;
    const timer = globalThis.setTimeout(() => setSlow(true), 5000);
    return () => globalThis.clearTimeout(timer);
  }, [loading]);

  const handleLogin = async (event: FormEvent) => {
    event.preventDefault();
    if (requestRef.current) return;
    const controller = new AbortController();
    requestRef.current = controller;
    setError(""); setSlow(false); setLoading(true);
    try {
      const response = await login(email.trim(), password, controller.signal);
      if (controller.signal.aborted || requestRef.current !== controller) return;
      setToken(response.token, remember);
      setRememberedEmail(remember ? email.trim() : null);
      setUser(response.user);
      navigate(landingPath(response.user), { replace: true });
    }
    catch (err: unknown) {
      if (requestRef.current !== controller) return;
      setError(loginErrorMessage(err));
    } finally {
      if (requestRef.current === controller) { requestRef.current = null; setLoading(false); setSlow(false); }
    }
  };

  const signInWithGoogle = async () => {
    setError(""); setLeaving(true);
    try { await startGoogle({ purpose: "login", remember }); }
    catch (err: unknown) { setError(loginErrorMessage(err)); setLeaving(false); }
  };

  return <main className="account-auth-page">
    <Aurora key={theme} colors={theme === "dark" ? AURORA_DARK : AURORA_LIGHT} intensity={0.85} />
    <DotField gap={26} radius={130} />
    <div className="account-auth-inner">
      <aside className="account-auth-aside" aria-label="Giới thiệu PhysLive">
        <h2><SplitWords text="Thay một thông số," /> <SplitWords text="thấy ngay kết quả." wordClassName="text-shine" delay={0.25} /></h2>
        <TrajectoryFigure />
      </aside>
    <section className="account-auth-form">
      <div className="account-heading">
        <h1>Chào mừng trở lại</h1>
        <p>Dùng tài khoản do nhà trường hoặc PhysLive cấp.</p>
      </div>
      <form onSubmit={handleLogin} className="account-form">
        <label htmlFor="login-email">
          <span>Email</span>
          <span className="account-field">
            <svg className="account-field__icon" viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="2.5" /><path d="m4 7.5 8 6 8-6" /></svg>
            <input id="login-email" type="email" value={email} onChange={(event) => setEmail(event.target.value)} placeholder="ten@truong.edu.vn" autoComplete="email" required disabled={loading} />
          </span>
        </label>
        <label htmlFor="login-password">
          <span>Mật khẩu</span>
          <span className="account-field account-password">
            <svg className="account-field__icon" viewBox="0 0 24 24" aria-hidden="true"><rect x="4.5" y="10.5" width="15" height="10" rx="2.5" /><path d="M8 10.5V7.5a4 4 0 0 1 8 0v3" /></svg>
            <input id="login-password" type={showPassword ? "text" : "password"} value={password} onChange={(event) => setPassword(event.target.value)}
              onKeyUp={(event) => setCapsLock(event.getModifierState("CapsLock"))} onBlur={() => setCapsLock(false)} placeholder="Nhập mật khẩu của bạn" autoComplete="current-password" required disabled={loading} />
            <button type="button" className="account-password-toggle" onClick={() => setShowPassword((value) => !value)} aria-pressed={showPassword}
              aria-label={showPassword ? "Ẩn mật khẩu" : "Hiện mật khẩu"} title={showPassword ? "Ẩn mật khẩu" : "Hiện mật khẩu"}>
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2.5 12s3.5-6.5 9.5-6.5S21.5 12 21.5 12s-3.5 6.5-9.5 6.5S2.5 12 2.5 12Z" /><circle cx="12" cy="12" r="2.8" />{showPassword && <path d="m4 4 16 16" />}</svg>
            </button>
          </span>
          {capsLock && <span className="account-caps" aria-live="polite" aria-atomic="true">Caps Lock đang bật</span>}
        </label>
        <label className="account-remember" htmlFor="login-remember">
          <input id="login-remember" type="checkbox" checked={remember} onChange={(event) => setRemember(event.target.checked)} disabled={loading} />
          <span>Ghi nhớ đăng nhập</span>
        </label>
        {error && <div className="account-error" role="alert"><LearningIcon name="close" /><span>{error}</span></div>}
        <button type="submit" className="account-submit" disabled={loading} aria-busy={loading}>
          {loading ? <><span className="account-spinner" aria-hidden="true" />Đang đăng nhập…</> : <>Đăng nhập<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14m-6-6 6 6-6 6" /></svg></>}
        </button>
        {loading && <div className="account-login-progress"><span aria-live="polite" aria-atomic="true">{slow ? "Máy chủ đang phản hồi chậm. Bạn có thể chờ thêm hoặc hủy để thử lại." : "Đang kiểm tra tài khoản…"}</span><button type="button" onClick={() => requestRef.current?.abort()}>Hủy đăng nhập</button></div>}
      </form>
      {/* Google refuses to sign in inside an embedded app browser, so the Android app keeps to passwords */}
      {!inAndroidApp() && <>
        <div className="account-divider" aria-hidden="true"><span>hoặc</span></div>
        <button type="button" className="account-google" onClick={() => void signInWithGoogle()} disabled={loading || leaving} aria-busy={leaving}>
          {leaving ? <span className="account-spinner" aria-hidden="true" /> : <GoogleMark />}
          {leaving ? "Đang chuyển sang Google…" : "Đăng nhập bằng Google"}
        </button>
      </>}
      <p className="account-hint">
        <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9" /><path d="M12 11v5.5M12 7.8v.2" /></svg>
        <span>Quên mật khẩu? Liên hệ quản lý trường để được đặt lại. Giáo viên và học sinh nhận tài khoản từ quản lý trường.</span>
      </p>
      {/* schools sign up and pay on the website; the app is for the accounts they hand out */}
      {!inAndroidApp() && <div className="account-links">
        <span>Trường chưa dùng PhysLive?</span>
        <Link to="/signup">Đăng ký cho trường</Link>
      </div>}
    </section>
    </div>
  </main>;
}
