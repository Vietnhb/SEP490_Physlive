import { useEffect, useState, type FormEvent } from "react";
import { Link, useSearchParams } from "react-router-dom";
import axios from "axios";
import { confirmSchoolPayment, recoverSchoolCheckout } from "../api/billingApi";
import "../../auth/styles/account.css";
import BrandMark from "../../../shared/ui/BrandMark";
import { useSessionStore } from "../../../shared/auth/sessionStore";
import { ROLE_NAMES } from "../../../shared/auth/roles";

/** The headline for where the payment stands, or the recovery prompt when there is no payment to look up. */
function resultHeading(id: string | null, status: string, signedIn: boolean) {
  if (!id) return "Tiếp tục đăng ký trường";
  if (status === "PAID") return signedIn ? "Thanh toán thành công" : "Nhà trường đã sẵn sàng";
  if (status === "FAILED") return "Thanh toán chưa thành công";
  if (status === "EXPIRED") return "Phiên thanh toán đã hết hạn";
  if (status === "REQUIRES_REVIEW") return "Giao dịch cần đối soát";
  return "Đang xác nhận thanh toán";
}

function resultMessage(id: string | null, status: string, signedIn: boolean) {
  if (!id) return "Dùng email và mật khẩu đã đăng ký để khôi phục phiên thanh toán.";
  if (status === "PAID") return signedIn ? "Gói của trường đã được cập nhật." : "Gói đã được cập nhật. Quản trị viên đã nhận thông báo thanh toán của trường.";
  if (status === "REQUIRES_REVIEW") return "Quản trị viên cần đối soát giao dịch này trước khi cập nhật gói. Vui lòng cung cấp mã giao dịch bên dưới khi liên hệ hỗ trợ.";
  if (status === "FAILED" || status === "EXPIRED") return "Bạn có thể tiếp tục đăng ký. PhysLive sẽ xác minh giao dịch trước khi tạo thanh toán mới.";
  return "PhysLive đang chờ xác nhận từ VNPAY. Bạn có thể kiểm tra lại sau ít phút.";
}

function recoveryError(err: unknown) {
  if (!axios.isAxiosError<{ message?: string }>(err)) return "Không thể kết nối máy chủ.";
  return err.response?.data?.message || "Không thể tiếp tục thanh toán.";
}

/** The manager signs in again to pick the payment up where it stopped. */
function RecoveryForm({ email, password, busy, onEmail, onPassword, onSubmit }: Readonly<{
  email: string; password: string; busy: boolean; onEmail: (value: string) => void; onPassword: (value: string) => void; onSubmit: (event: FormEvent) => void;
}>) {
  return <form onSubmit={onSubmit}><div className="school-signup-fields"><label className="school-signup-wide">Email quản lý<input type="email" autoComplete="email" required value={email} onChange={e => onEmail(e.target.value)} /></label><label className="school-signup-wide">Mật khẩu<input type="password" autoComplete="current-password" required value={password} onChange={e => onPassword(e.target.value)} /></label></div><button type="submit" className="school-signup-primary" disabled={busy}>{busy ? "Đang xác minh…" : "Tiếp tục thanh toán"}</button><p>Đã kích hoạt trường? <Link to="/school/billing">Quản lý gói và lấy báo giá mới</Link></p></form>;
}

const FINAL_STATUSES = new Set(["PAID", "FAILED", "EXPIRED", "REQUIRES_REVIEW"]);

function ResultAction({ paid, signedIn, checking, canCheck, onCheck }: Readonly<{ paid: boolean; signedIn: boolean; checking: boolean; canCheck: boolean; onCheck: () => void }>) {
  if (paid && signedIn) return <Link className="school-signup-primary" to="/school/billing">Về trang gói dịch vụ</Link>;
  if (paid) return <Link className="school-signup-primary" to="/login">Đăng nhập tài khoản quản lý</Link>;
  return <button type="button" className="school-signup-primary" disabled={checking || !canCheck} onClick={onCheck}>{checking ? "Đang kiểm tra…" : "Kiểm tra trạng thái"}</button>;
}

export default function SchoolPaymentResult() {
  const [params] = useSearchParams();
  // A signed-in school manager lands here after renewing or upgrading, not after signing the school up.
  const signedIn = useSessionStore(state => state.user?.role === ROLE_NAMES.SCHOOL);
  const id = params.get("vnp_TxnRef") || sessionStorage.getItem("physlive.schoolPayment");
  // the address stays the same while the page is open; VNPAY signed every value on it
  const [returned] = useState(() => Object.fromEntries([...params].filter(([name]) => name.startsWith("vnp_"))));
  const [status, setStatus] = useState("PENDING");
  const [error, setError] = useState("");
  const [checking, setChecking] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [recoveryOpen, setRecoveryOpen] = useState(!id);
  const recover = async (event: FormEvent) => {
    event.preventDefault(); if (busy) { return; } setBusy(true); setError("");
    try {
      const payment = await recoverSchoolCheckout(email, password);
      sessionStorage.setItem("physlive.schoolPayment", payment.paymentId);
      if (payment.paymentUrl) globalThis.location.assign(payment.paymentUrl);
      else { setPassword(""); globalThis.location.assign(`/signup/payment-result?vnp_TxnRef=${encodeURIComponent(payment.paymentId)}`); }
    } catch (err) { setError(recoveryError(err)); setBusy(false); }
  };
  const check = async () => {
    if (!id) { setError("Không tìm thấy mã giao dịch."); return; }
    setChecking(true); setError("");
    try { setStatus((await confirmSchoolPayment(id, returned)).status); }
    catch { setError("Không thể kiểm tra giao dịch. Vui lòng thử lại."); }
    finally { setChecking(false); }
  };
  useEffect(() => {
    let active = true;
    if (!id) return;
    // The server decides: from VNPAY's signature on this address, its own call, or by asking it. Asked again ever less often,
    // since VNPAY may still be working on it, and at once when the page is looked at again or the network is back.
    const waits = [3, 5, 9, 10, 15, 20, 30, 60, 60, 90];
    let timer: ReturnType<typeof globalThis.setTimeout> | undefined;
    let settled = false, asking = false, turn = 0;
    const ask = async () => {
      if (!active || settled || asking) return;
      globalThis.clearTimeout(timer);
      asking = true;
      try {
        const { status: now } = await confirmSchoolPayment(id, returned);
        if (!active) return;
        setStatus(now); setError("");
        settled = FINAL_STATUSES.has(now);
      } catch { if (active) setError("Chưa kiểm tra được giao dịch. Hệ thống sẽ tự thử lại."); }
      finally { asking = false; }
      if (active && !settled && turn < waits.length) timer = globalThis.setTimeout(() => void ask(), waits[turn++] * 1000);
    };
    const again = () => { if (!document.hidden) void ask(); };
    void ask();
    document.addEventListener("visibilitychange", again);
    globalThis.addEventListener("online", again);
    return () => { active = false; globalThis.clearTimeout(timer); document.removeEventListener("visibilitychange", again); globalThis.removeEventListener("online", again); };
  }, [id, returned]);
  return <main className="school-signup"><header className="school-signup-header"><Link to="/" className="school-signup-brand" aria-label="PhysLive — về trang chủ"><BrandMark size={28} caption="Dành cho nhà trường" /></Link>{signedIn ? <Link to="/school/billing">Gói dịch vụ</Link> : <Link to="/login">Đăng nhập</Link>}</header>
    <section className="school-signup-payment-result"><p className="school-signup-eyebrow">Kết quả thanh toán</p><div aria-live="polite"><h1>{resultHeading(id, status, signedIn)}</h1>
      <p>{resultMessage(id, status, signedIn)}</p></div>
      {id && <small>Mã giao dịch: {id}</small>}{error && <p role="alert">{error}</p>}
      {!signedIn && status !== "PAID" && status !== "REQUIRES_REVIEW" && <div className="school-signup-recovery">{recoveryOpen
        ? <RecoveryForm email={email} password={password} busy={busy} onEmail={setEmail} onPassword={setPassword} onSubmit={recover} />
        : <button type="button" className="school-signup-secondary" onClick={() => setRecoveryOpen(true)}>Tiếp tục đăng ký / thanh toán lại</button>}</div>}
      <div className="school-signup-form-footer"><ResultAction paid={status === "PAID"} signedIn={signedIn} checking={checking} canCheck={Boolean(id)} onCheck={() => void check()} />{signedIn ? null : <Link to="/">Về trang chủ</Link>}</div>
    </section>
  </main>;
}