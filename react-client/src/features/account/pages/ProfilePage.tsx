import { useEffect, useRef, useState, type FormEvent } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import axios from "axios";
import { changePassword, updateAvatar, updateProfile } from "../api/userApi";
import type { User } from "../../../shared/auth/types";
import { useSessionStore } from "../../../shared/auth/sessionStore";
import LearningIcon from "../../../shared/ui/LearningIcon";
import { shrinkAvatar } from "../../../shared/lib/avatarImage";
import "../styles/profile.css";
import { getRoleLabel } from "../../../shared/auth/roles";
import { identityLinks, startGoogle, unlinkGoogle, type IdentityLinks } from "../../auth/api/googleAuth";
import GoogleMark from "../../auth/components/GoogleMark";

const MINIMUM_DATE_OF_BIRTH = "1900-01-01";
const localDateValue = (date: Date) => {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
};
const dateOfBirthError = (value: string) => {
  if (!value) return "";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return "Ngày sinh không đúng định dạng.";
  if (value < MINIMUM_DATE_OF_BIRTH) return "Ngày sinh không được trước 01/01/1900.";
  if (value > localDateValue(new Date())) return "Ngày sinh không được ở tương lai.";
  return "";
};

function ProfileContent({ user }: Readonly<{ user: User }>) {
  const setUser = useSessionStore((state) => state.setUser);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [fullName, setFullName] = useState(user.fullName);
  const [dateOfBirth, setDateOfBirth] = useState(user.dateOfBirth ?? "");
  const [avatarUrl, setAvatarUrl] = useState(user.avatarUrl ?? "");
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [savingProfile, setSavingProfile] = useState(false);
  const [savingPassword, setSavingPassword] = useState(false);
  const [uploading, setUploading] = useState(false);
  const location = useLocation();
  const returned = location.state as { googleMessage?: string; googleError?: string } | null;
  const [message, setMessage] = useState(returned?.googleMessage ?? "");
  const [error, setError] = useState(returned?.googleError ?? "");
  const [links, setLinks] = useState<IdentityLinks | null>(null);
  const [linksFailed, setLinksFailed] = useState(false);
  const [linking, setLinking] = useState(false);
  useEffect(() => {
    let active = true;
    identityLinks().then(value => { if (active) setLinks(value); }).catch(() => { if (active) setLinksFailed(true); });
    return () => { active = false; };
  }, []);
  const googleLink = links?.links.find(link => link.provider === "google");
  const birthDateError = dateOfBirthError(dateOfBirth);
  const maximumDateOfBirth = localDateValue(new Date());

  const apiError = (err: unknown, fallback: string) => axios.isAxiosError<{ message?: string }>(err) ? err.response?.data?.message ?? fallback : fallback;
  const handleProfileSubmit = async (event: FormEvent) => {
    event.preventDefault(); setError(""); setMessage("");
    const validationError = dateOfBirthError(dateOfBirth);
    if (validationError) { setError(validationError); return; }
    setSavingProfile(true);
    try { const updated = await updateProfile({ fullName, dateOfBirth: dateOfBirth || undefined }); setUser(updated); setMessage("Cập nhật thông tin thành công."); }
    catch (err: unknown) { setError(apiError(err, "Không thể cập nhật thông tin.")); }
    finally { setSavingProfile(false); }
  };
  const handlePasswordSubmit = async (event: FormEvent) => {
    event.preventDefault(); setError(""); setMessage("");
    if (newPassword !== confirmPassword) { setError("Mật khẩu xác nhận không khớp."); return; }
    if (newPassword.length < 8) { setError("Mật khẩu mới phải có ít nhất 8 ký tự."); return; }
    setSavingPassword(true);
    try { await changePassword(currentPassword, newPassword); setCurrentPassword(""); setNewPassword(""); setConfirmPassword(""); setMessage("Đổi mật khẩu thành công."); }
    catch (err: unknown) { setError(apiError(err, "Không thể đổi mật khẩu.")); }
    finally { setSavingPassword(false); }
  };
  const handleLinkGoogle = async () => {
    setError(""); setMessage(""); setLinking(true);
    try { await startGoogle({ purpose: "link" }); }
    catch (err: unknown) { setError(apiError(err, "Chưa mở được trang đăng nhập Google.")); setLinking(false); }
  };
  const handleUnlinkGoogle = async () => {
    if (!globalThis.confirm("Hủy liên kết Google? Sau đó bạn chỉ đăng nhập được bằng email và mật khẩu.")) return;
    setError(""); setMessage(""); setLinking(true);
    try { setLinks(await unlinkGoogle()); setMessage("Đã hủy liên kết Google."); }
    catch (err: unknown) { setError(apiError(err, "Chưa hủy được liên kết Google.")); }
    finally { setLinking(false); }
  };
  const renderGoogle = () => {
    if (linksFailed) return <p className="profile-link-note">Không tải được trạng thái liên kết.</p>;
    if (!links) return <p className="profile-link-note">Đang tải…</p>;
    if (googleLink) return <><div className="profile-link-info"><strong>Đã liên kết</strong><span>{googleLink.email || "Tài khoản Google"}</span></div>
      <button type="button" className="profile-link-button" onClick={() => void handleUnlinkGoogle()} disabled={linking}>Hủy liên kết</button></>;
    if (!links.googleAvailable) return <p className="profile-link-note">Đăng nhập bằng Google chưa được bật trên hệ thống.</p>;
    return <><div className="profile-link-info"><strong>Chưa liên kết</strong><span>Liên kết để đăng nhập bằng Google thay cho mật khẩu.</span></div>
      <button type="button" className="profile-link-button primary" onClick={() => void handleLinkGoogle()} disabled={linking} aria-busy={linking}>{linking ? "Đang chuyển…" : "Liên kết Google"}</button></>;
  };
  const handleAvatar = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    event.target.value = "";
    if (!file.type.startsWith("image/") || file.size > 10 * 1024 * 1024) { setError("Avatar phải là ảnh và dung lượng tối đa 10 MB."); return; }
    setUploading(true); setError("");
    void (async () => {
      let image: string;
      try { image = await shrinkAvatar(file); }
      catch { setError("Không thể đọc ảnh. Vui lòng chọn ảnh khác."); setUploading(false); return; }
      try { const updated = await updateAvatar(image); setAvatarUrl(updated.avatarUrl ?? image); setUser(updated); setMessage("Cập nhật ảnh đại diện thành công."); }
      catch (err: unknown) { setError(apiError(err, "Không thể cập nhật ảnh đại diện.")); }
      finally { setUploading(false); }
    })();
  };

  return <div className="profile-page">
    <div className="profile-container">
      <div className="profile-back"><Link to="/"><LearningIcon name="back" />Quay lại PhysLive</Link> · <Link to="/support">Hỗ trợ & khiếu nại của tôi</Link></div>
      <div className="profile-grid">
        <aside className="profile-sidebar">
          <section className="profile-card profile-identity-card">
            <div className="profile-cover" />
            <div className="profile-identity-content">
              <button type="button" className="profile-avatar-button" onClick={() => fileInputRef.current?.click()} disabled={uploading} title="Đổi ảnh đại diện">
                {avatarUrl ? <img src={avatarUrl} alt={fullName} /> : <span>{fullName.slice(0, 1).toUpperCase() || "U"}</span>}
                <span className="profile-avatar-overlay">{uploading ? "…" : "Đổi"}</span>
              </button>
              <input ref={fileInputRef} type="file" accept="image/*" hidden onChange={handleAvatar} />
              <h2>{fullName || "User"}</h2><p>{user.email}</p>
              <span className="profile-role"><LearningIcon name="settings" />{getRoleLabel(user.role)}</span>
            </div>
          </section>
          <section className="profile-card profile-note"><LearningIcon name="bulb" /><div><strong>Hồ sơ PhysLive</strong><p>Thông tin của bạn được dùng để cá nhân hóa workspace và lịch sử mô phỏng.</p></div></section>
        </aside>
        <main className="profile-main">
          <section id="profile-details" className="profile-card profile-section"><div className="profile-section-heading"><div><h1>Thông tin cá nhân</h1><p>Cập nhật hồ sơ công khai của bạn.</p></div><LearningIcon name="settings" /></div>
            <form onSubmit={handleProfileSubmit} className="profile-form"><label>Họ và tên<input value={fullName} onChange={(event) => setFullName(event.target.value)} required maxLength={120} /></label><label>Ngày sinh<input type="date" min={MINIMUM_DATE_OF_BIRTH} max={maximumDateOfBirth} value={dateOfBirth} aria-invalid={Boolean(birthDateError)} aria-describedby={birthDateError ? "profile-date-of-birth-error" : undefined} onChange={(event) => setDateOfBirth(event.target.value)} />{birthDateError && <span id="profile-date-of-birth-error" className="profile-field-error" role="alert">{birthDateError}</span>}</label><label>Email<input value={user.email} readOnly /></label><button type="submit" disabled={savingProfile || Boolean(birthDateError)}>{savingProfile ? "Đang lưu…" : "Lưu thay đổi"}</button></form>
          </section>
          <section id="profile-security" className="profile-card profile-section"><div className="profile-section-heading"><div><h2>Bảo mật & tài khoản</h2><p>Giữ tài khoản của bạn an toàn.</p></div><LearningIcon name="settings" /></div>
            <form onSubmit={handlePasswordSubmit} className="profile-form profile-password-form"><label>Mật khẩu hiện tại<input type="password" value={currentPassword} onChange={(event) => setCurrentPassword(event.target.value)} required /></label><label>Mật khẩu mới<input type="password" value={newPassword} onChange={(event) => setNewPassword(event.target.value)} minLength={8} required /></label><label>Xác nhận mật khẩu<input type="password" value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} minLength={8} required /></label><button type="submit" className="profile-outline-button" disabled={savingPassword}>{savingPassword ? "Đang cập nhật…" : "Đổi mật khẩu"}</button></form>
          </section>
          <section id="profile-links" className="profile-card profile-section"><div className="profile-section-heading"><div><h2>Liên kết đăng nhập</h2><p>Đăng nhập nhanh bằng tài khoản Google đã liên kết.</p></div><LearningIcon name="settings" /></div>
            <div className="profile-link-row"><span className="profile-link-mark"><GoogleMark /></span>{renderGoogle()}</div>
          </section>
          {(message || error) && <div className={error ? "profile-alert error" : "profile-alert success"}>{error || message}</div>}
          <div className="profile-account-meta"><div><span>Vai trò</span><strong>{getRoleLabel(user.role)}</strong></div><div><span>Mã người dùng</span><strong>#{user.id}</strong></div></div>
        </main>
      </div>
    </div>
  </div>;
}

export default function ProfilePage() {
  const navigate = useNavigate();
  const user = useSessionStore((state) => state.user);
  useEffect(() => { if (!user) navigate("/login", { replace: true }); }, [user, navigate]);
  if (!user) return <div className="profile-loading">Đang tải hồ sơ…</div>;
  return <ProfileContent key={user.id} user={user} />;
}
