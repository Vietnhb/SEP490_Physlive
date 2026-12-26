import { useEffect, useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import axios from "axios";
import { checkSchoolRegistration, createSchoolCheckout, getRegistrationPlans, type LicensePlan } from "../../billing/api/billingApi";
import PlanCard from "../../billing/components/PlanCard";
import { STRONG_PASSWORD_HINT, strongPasswordError } from "../../../shared/lib/passwordRules";
import BrandMark from "../../../shared/ui/BrandMark";
import DotField from "../../../shared/effects/DotField";
import Aurora from "../../../shared/effects/Aurora";
import "../styles/account.css";
import { CardLoadingSkeleton } from "../../../shared/ui/LoadingSkeleton";

const money = (value: number) => new Intl.NumberFormat("vi-VN", { style: "currency", currency: "VND", maximumFractionDigits: 0 }).format(value);
const count = (value: number) => value.toLocaleString("vi-VN");
const steps = ["Chọn gói", "Thông tin trường", "Thanh toán"];
const initial = { planCode: "", schoolName: "", schoolCode: "", address: "", fullName: "", email: "", phoneNumber: "", password: "" };

export default function Signup() {
  const navigate = useNavigate();
  const [plans, setPlans] = useState<LicensePlan[]>([]);
  const [form, setForm] = useState(initial);
  const [confirmation, setConfirmation] = useState("");
  const [step, setStep] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [accepted, setAccepted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [conflicts, setConflicts] = useState<Partial<Record<"email" | "schoolCode" | "schoolName", string>>>({});
  const [checking, setChecking] = useState(false);
  const selected = plans.find(plan => plan.code === form.planCode);
  const loadPlans = async () => {
    setLoading(true); setError("");
    try { setPlans(await getRegistrationPlans()); }
    catch { setError("Không thể tải danh sách gói. Vui lòng thử lại."); }
    finally { setLoading(false); }
  };
  useEffect(() => { void loadPlans(); }, []);
  const field = (name: keyof typeof initial, value: string) => {
    setForm(current => ({ ...current, [name]: value }));
    setConflicts(current => (name in current ? { ...current, [name]: undefined } : current));
  };
  // a used email or an already registered school is told here, not at the payment step
  const next = async (event: FormEvent) => {
    event.preventDefault(); setError(""); setChecking(true);
    try {
      const found = await checkSchoolRegistration({ email: form.email, schoolCode: form.schoolCode, schoolName: form.schoolName });
      setConflicts(found);
      if (Object.values(found).some(Boolean)) return;
      setStep(2);
    } catch {
      setError("Chưa kiểm tra được thông tin đăng ký. Vui lòng thử lại.");
    } finally { setChecking(false); }
  };
  const checkout = async () => {
    if (!selected || !accepted || busy) return;
    setBusy(true); setError("");
    try {
      const payment = await createSchoolCheckout(form);
      sessionStorage.setItem("physlive.schoolPayment", payment.paymentId);
      if (payment.paymentUrl) globalThis.location.assign(payment.paymentUrl);
      else navigate(`/signup/payment-result?vnp_TxnRef=${encodeURIComponent(payment.paymentId)}`);
    } catch (err) {
      setError(axios.isAxiosError<{ message?: string }>(err) ? err.response?.data?.message || "Không thể tạo thanh toán. Vui lòng thử lại." : "Không thể kết nối tới máy chủ.");
      setBusy(false);
    }
  };

  const pickSelected = () => {
    if (selected) return money(selected.annualPriceVnd);
    return "";
  };
  const renderLoading = () => {
    if (loading) return <CardLoadingSkeleton cards={3} height={250} label="Đang tải các gói…" />;
    if (plans.length === 0) {
      if (error) return null;
      return <p>Chưa có gói đăng ký khả dụng.</p>;
    }
    return <div className="school-signup-plans" role="radiogroup" aria-label="Gói đăng ký">{plans.map(plan => <PlanCard key={plan.code} plan={plan} name="plan" selected={selected?.code === plan.code} onSelect={(code) => field("planCode", code)} />)}</div>;
  };
  return <main className="school-signup">
    
    <section className="school-signup-hero"><Aurora intensity={0.9} /><DotField gap={24} radius={120} /><header className="school-signup-header"><Link to="/" className="school-signup-brand" aria-label="PhysLive — về trang chủ"><BrandMark size={28} caption="Dành cho nhà trường" /></Link><span>Đã có tài khoản? <Link to="/login">Đăng nhập</Link></span></header><div className="school-signup-hero-inner"><div className="school-signup-intro"><p className="school-signup-eyebrow">Đăng ký cho nhà trường</p><h1>Bắt đầu cùng <span className="text-shine">PhysLive</span></h1><p>Chọn gói phù hợp và thiết lập tài khoản quản lý cho trường của bạn.</p></div>
      <ol className="school-signup-steps" aria-label="Tiến trình đăng ký">{steps.map((label, index) => <li key={label} aria-current={step === index ? "step" : undefined} className={index <= step ? "is-current" : ""}><span>{index < step ? "✓" : index + 1}</span>{label}</li>)}</ol></div></section>
    <div className="school-signup-body">
      
      {error && <div className="school-signup-error" role="alert">{error}{step === 0 && <button type="button" onClick={() => void loadPlans()}>Thử lại</button>}</div>}
      {step === 0 ? <section aria-labelledby="plans-heading">
        <div className="school-signup-section-heading"><div><h2 id="plans-heading">Một gói cho cả nhà trường</h2><p>Thanh toán theo năm. Hạn mức AI tính theo lượng văn bản AI thực sự xử lý (đơn vị token).</p></div><span className="school-signup-billing">Gói năm</span></div>
        {renderLoading()}
        <div className="school-signup-bottom"><p>Giáo viên và học sinh nhận tài khoản từ quản lý trường.</p><button type="button" className="school-signup-primary" disabled={!selected || loading} onClick={() => setStep(1)}>Tiếp tục <span aria-hidden="true">→</span></button></div>
      </section> : <div className="school-signup-layout"><section className="school-signup-card">
        {step === 1 ? <form onSubmit={event => void next(event)}>
          <h2>Thiết lập nhà trường</h2><p className="school-signup-muted">Thông tin trường và người phụ trách quản lý.</p>
          <fieldset><legend>Thông tin trường</legend><div className="school-signup-fields">
            <label className="school-signup-wide">Tên trường<input required maxLength={200} autoComplete="organization" value={form.schoolName} onChange={e => field("schoolName", e.target.value)} placeholder="Tên đầy đủ của nhà trường" />{conflicts.schoolName && <small role="alert" className="school-signup-conflict">{conflicts.schoolName}</small>}</label>
            <label>Mã trường<input required maxLength={80} pattern={String.raw`[A-Za-z0-9_\-]+`} title="Chỉ dùng chữ không dấu, số, dấu gạch ngang hoặc gạch dưới" value={form.schoolCode} onChange={e => field("schoolCode", e.target.value.toUpperCase())} placeholder="THPT-NGUYENTRAI" />{conflicts.schoolCode && <small role="alert" className="school-signup-conflict">{conflicts.schoolCode}</small>}</label>
            <label>Số điện thoại liên hệ<input required type="tel" maxLength={20} pattern={String.raw`(\+84|0)([ .\-]?\d){9,10}`} title="Số điện thoại Việt Nam, ví dụ 0901234567" autoComplete="tel" value={form.phoneNumber} onChange={e => field("phoneNumber", e.target.value)} /></label>
            <label className="school-signup-wide">Địa chỉ<input required maxLength={300} autoComplete="street-address" value={form.address} onChange={e => field("address", e.target.value)} /></label>
          </div></fieldset>
          <fieldset><legend>Tài khoản quản lý</legend><div className="school-signup-fields">
            <label className="school-signup-wide">Họ và tên<input required maxLength={200} autoComplete="name" value={form.fullName} onChange={e => field("fullName", e.target.value)} /></label>
            <label className="school-signup-wide">Email liên hệ và đăng nhập<input required type="email" maxLength={100} pattern={String.raw`[^\s@]+@[^\s@]+\.[^\s@]+`} title="Email đầy đủ, ví dụ ten@truong.edu.vn" autoComplete="email" value={form.email} onChange={e => field("email", e.target.value)} />{conflicts.email && <small role="alert" className="school-signup-conflict">{conflicts.email}</small>}</label>
            <label className="school-signup-wide">Mật khẩu<input required type="password" minLength={8} maxLength={72} autoComplete="new-password" value={form.password} ref={input => input?.setCustomValidity(form.password ? strongPasswordError(form.password) : "")} onChange={e => field("password", e.target.value)} /><small>{STRONG_PASSWORD_HINT} Không chia sẻ tài khoản quản lý.</small></label>
            <label className="school-signup-wide">Xác nhận mật khẩu<input required type="password" maxLength={72} autoComplete="new-password" value={confirmation} ref={input => input?.setCustomValidity(confirmation && confirmation !== form.password ? "Mật khẩu xác nhận chưa trùng khớp." : "")} onChange={e => setConfirmation(e.target.value)} />{confirmation && confirmation !== form.password && <small role="alert">Mật khẩu xác nhận chưa trùng khớp.</small>}</label>
          </div></fieldset><div className="school-signup-form-footer"><button type="button" className="school-signup-secondary" onClick={() => setStep(0)}>Quay lại</button><button className="school-signup-primary" type="submit" disabled={checking}>{checking ? "Đang kiểm tra…" : "Tiếp tục thanh toán →"}</button></div>
        </form> : <div>
          <h2>Kiểm tra & thanh toán</h2><p className="school-signup-muted">Gói được kích hoạt sau khi thanh toán thành công.</p>
          <div className="school-signup-review-heading"><h3>Thông tin đăng ký</h3><button type="button" onClick={() => setStep(1)}>Chỉnh sửa</button></div>
          <dl className="school-signup-review">{[["Nhà trường", form.schoolName], ["Mã trường", form.schoolCode], ["Địa chỉ", form.address], ["Người quản lý", form.fullName], ["Email", form.email], ["Điện thoại", form.phoneNumber]].map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
          <div className="school-signup-total"><span>Tổng thanh toán / năm</span><strong>{selected && money(selected.annualPriceVnd)}</strong></div>
          <div className="school-signup-note"><strong>Kích hoạt tự động</strong><p>Sau khi xác nhận thanh toán thành công, PhysLive mở tài khoản quản lý, kích hoạt gói và thông báo cho admin.</p></div>
          <label className="school-signup-consent"><input type="checkbox" checked={accepted} onChange={e => setAccepted(e.target.checked)} /> <span>Tôi đại diện nhà trường và đồng ý với <Link to="/terms" target="_blank" rel="noopener noreferrer">Điều khoản dịch vụ</Link>.</span></label>
          <div className="school-signup-form-footer"><button type="button" className="school-signup-secondary" disabled={busy} onClick={() => setStep(1)}>Quay lại</button><button type="button" className="school-signup-primary" disabled={!accepted || busy} onClick={() => void checkout()}>{busy ? "Đang chuyển đến VNPAY…" : `Thanh toán ${pickSelected()}`}</button></div><p className="school-signup-muted">Bạn sẽ thanh toán trên VNPAY Sandbox — môi trường thử nghiệm.</p>
        </div>}
      </section><aside className="school-signup-summary"><p className="school-signup-eyebrow">Gói đã chọn</p><h2>{selected?.name}</h2><div className="school-signup-price">{selected && money(selected.annualPriceVnd)}<span>/ năm</span></div><hr /><p>{selected && count(selected.studentQuota)} học sinh</p><p>{selected?.monthlyTokenQuota == null ? "Token AI không giới hạn" : `${count(selected.monthlyTokenQuota)} token AI mỗi tháng`}</p><button type="button" onClick={() => setStep(0)}>Đổi gói</button><div className="school-signup-note">Một tài khoản quản lý cho mỗi trường. Bạn có thể cấp tài khoản giáo viên và học sinh sau khi kích hoạt.</div></aside></div>}
      <footer className="school-signup-help"><Link to="/signup/payment-result">Đã đăng ký nhưng chưa thanh toán? Tiếp tục đăng ký</Link><p>Bạn là giáo viên hoặc học sinh? Liên hệ quản lý trường để được cấp tài khoản.</p></footer>
    </div>
  </main>;
}
