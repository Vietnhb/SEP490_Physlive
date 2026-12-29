import DateField from "../../../shared/ui/DateField";
import { PageLoading, ShimmerLines } from "../../../shared/ui/Shimmer";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import axios from "axios";
import { changePassword, updateAvatar, updateProfile } from "../api/userApi";
import type { User } from "../../../shared/auth/types";
import { useSessionStore } from "../../../shared/auth/sessionStore";
import BackHome from "../../../shared/ui/BackHome";
import LearningIcon from "../../../shared/ui/LearningIcon";
import { shrinkAvatar } from "../../../shared/lib/avatarImage";
import { NoticeToast } from "../../../shared/ui/NoticeToast";
import { clearToken } from "../../../shared/lib/token";
import { canUseSupport } from "../../../shared/auth/permissions";
import { STRONG_PASSWORD_HINT, strongPasswordError } from "../../../shared/lib/passwordRules";
import s from "./Profile.module.css";
import { getRoleLabel } from "../../../shared/auth/roles";
import { identityLinks, startGoogle, unlinkGoogle, type IdentityLinks } from "../../auth/api/googleAuth";
import GoogleMark from "../../auth/components/GoogleMark";
import { initialsOf } from "../../../shared/lib/personName";

/** Which card an error belongs to, so it shows beside the form that caused it. */
type Area = "avatar" | "details" | "security" | "google";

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
  const [failure, setFailure] = useState<{ area: Area; text: string } | null>(returned?.googleError ? { area: "google", text: returned.googleError } : null);
  const navigate = useNavigate();
  const logout = () => { clearToken(); setUser(null); navigate("/login", { replace: true }); };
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
    event.preventDefault(); setFailure(null); setMessage("");
    const validationError = dateOfBirthError(dateOfBirth);
    if (validationError) { setFailure({ area: "details", text: validationError }); return; }
    setSavingProfile(true);
    try { const updated = await updateProfile({ fullName, dateOfBirth: dateOfBirth || undefined }); setUser(updated); setMessage("Cập nhật thông tin thành công."); }
    catch (err: unknown) { setFailure({ area: "details", text: apiError(err, "Không thể cập nhật thông tin.") }); }
    finally { setSavingProfile(false); }
  };
  const handlePasswordSubmit = async (event: FormEvent) => {
    event.preventDefault(); setFailure(null); setMessage("");
    if (newPassword !== confirmPassword) { setFailure({ area: "security", text: "Mật khẩu xác nhận không khớp." }); return; }
    const weak = strongPasswordError(newPassword);
    if (weak) { setFailure({ area: "security", text: weak }); return; }
    setSavingPassword(true);
    try { await changePassword(currentPassword, newPassword); setCurrentPassword(""); setNewPassword(""); setConfirmPassword(""); setMessage("Đổi mật khẩu thành công."); }
    catch (err: unknown) { setFailure({ area: "security", text: apiError(err, "Không thể đổi mật khẩu.") }); }
    finally { setSavingPassword(false); }
  };
  const handleLinkGoogle = async () => {
    setFailure(null); setMessage(""); setLinking(true);
    try { await startGoogle({ purpose: "link" }); }
    catch (err: unknown) { setFailure({ area: "google", text: apiError(err, "Chưa mở được trang đăng nhập Google.") }); setLinking(false); }
  };
  const handleUnlinkGoogle = async () => {
    if (!globalThis.confirm("Hủy liên kết Google? Sau đó bạn chỉ đăng nhập được bằng email và mật khẩu.")) return;
    setFailure(null); setMessage(""); setLinking(true);
    try { setLinks(await unlinkGoogle()); setMessage("Đã hủy liên kết Google."); }
    catch (err: unknown) { setFailure({ area: "google", text: apiError(err, "Chưa hủy được liên kết Google.") }); }
    finally { setLinking(false); }
  };
  const renderGoogle = () => {
    if (linksFailed) return <p className={s.hint}>Không tải được trạng thái liên kết.</p>;
    if (!links) return <div className={s.linkInfo}><ShimmerLines lines={2} /></div>;
    if (googleLink) return <><div className={s.linkInfo}><strong>Đã liên kết</strong><span>{googleLink.email || "Tài khoản Google"}</span></div>
      <button type="button" className={s.button} onClick={() => void handleUnlinkGoogle()} disabled={linking}>Hủy liên kết</button></>;
    if (!links.googleAvailable) return <p className={s.hint}>Đăng nhập bằng Google chưa được bật trên hệ thống.</p>;
    return <><div className={s.linkInfo}><strong>Chưa liên kết</strong><span>Liên kết để đăng nhập bằng Google thay cho mật khẩu.</span></div>
      <button type="button" className={`${s.button} ${s.primary}`} onClick={() => void handleLinkGoogle()} disabled={linking} aria-busy={linking}>{linking ? "Đang chuyển…" : "Liên kết Google"}</button></>;
  };
  const handleAvatar = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    event.target.value = "";
    if (!file.type.startsWith("image/") || file.size > 10 * 1024 * 1024) { setFailure({ area: "avatar", text: "Avatar phải là ảnh và dung lượng tối đa 10 MB." }); return; }
    setUploading(true); setFailure(null);
    void (async () => {
      let image: string;
      try { image = await shrinkAvatar(file); }
      catch { setFailure({ area: "avatar", text: "Không thể đọc ảnh. Vui lòng chọn ảnh khác." }); setUploading(false); return; }
      try { const updated = await updateAvatar(image); setAvatarUrl(updated.avatarUrl ?? image); setUser(updated); setMessage("Cập nhật ảnh đại diện thành công."); }
      catch (err: unknown) { setFailure({ area: "avatar", text: apiError(err, "Không thể cập nhật ảnh đại diện.") }); }
      finally { setUploading(false); }
    })();
  };

  const errorIn = (area: Area) => failure?.area === area && <p className={s.error} role="alert">{failure.text}</p>;

  return <main className={s.page}>
    <BackHome user={user} />
    <aside className={s.sidebar} aria-label="Tài khoản và lối tắt">
      <div className={s.identity}>
        <button type="button" className={s.avatar} onClick={() => fileInputRef.current?.click()} disabled={uploading} aria-label="Đổi ảnh đại diện" title="Đổi ảnh đại diện">
          {avatarUrl ? <img src={avatarUrl} alt="" /> : <span>{initialsOf(user.fullName) || "U"}</span>}
          <span className={s.avatarHint}>{uploading ? "Đang tải…" : "Đổi"}</span>
        </button>
        <input ref={fileInputRef} type="file" accept="image/*" hidden onChange={handleAvatar} />
        <strong>{user.fullName}</strong><span>{getRoleLabel(user.role)}</span><small>{user.email}</small>
      </div>
      <nav className={s.navigation}>
        <a href="#profile-details"><LearningIcon name="users" />Thông tin cá nhân</a>
        <a href="#profile-security"><LearningIcon name="shield" />Đổi mật khẩu</a>
        <a href="#profile-links"><LearningIcon name="settings" />Liên kết đăng nhập</a>
        {canUseSupport(user) && <Link to="/support"><LearningIcon name="message" />Hỗ trợ & khiếu nại</Link>}
        <button type="button" className={`${s.separated} ${s.logout}`} onClick={logout}><LearningIcon name="logout" />Đăng xuất</button>
      </nav>
    </aside>
    <div className={s.main}>
      <header className={s.heading}><h1>Hồ sơ cá nhân</h1><p>Cập nhật thông tin và cách đăng nhập của bạn.</p></header>
      <NoticeToast message={message} onDismiss={() => setMessage("")} />
      {errorIn("avatar")}
      <section id="profile-details" className={s.panel}>
        <h2>Thông tin cá nhân</h2><p>Email và vai trò do nhà trường hoặc PhysLive cấp nên không tự đổi được.</p>
        {errorIn("details")}
        <form onSubmit={handleProfileSubmit} className={s.form}>
          <label>Họ và tên<input value={fullName} onChange={(event) => setFullName(event.target.value)} required maxLength={120} autoComplete="name" /></label>
          <label>Ngày sinh<DateField min={MINIMUM_DATE_OF_BIRTH} max={maximumDateOfBirth} value={dateOfBirth} aria-invalid={Boolean(birthDateError)} aria-describedby={birthDateError ? "profile-date-of-birth-error" : undefined} onChange={value => setDateOfBirth(value)} />{birthDateError && <span id="profile-date-of-birth-error" className={s.fieldError} role="alert">{birthDateError}</span>}</label>
          <label>Email<input value={user.email} readOnly /></label>
          <label>Vai trò<input value={getRoleLabel(user.role)} readOnly /></label>
          <div className={s.formFoot}><p className={s.hint}>Mã người dùng #{user.id}</p><button type="submit" className={`${s.button} ${s.primary}`} disabled={savingProfile}>{savingProfile ? "Đang lưu…" : "Lưu thay đổi"}</button></div>
        </form>
      </section>
      <section id="profile-security" className={s.panel}>
        <h2>Đổi mật khẩu</h2><p>{STRONG_PASSWORD_HINT}</p>
        {errorIn("security")}
        <form onSubmit={handlePasswordSubmit} className={`${s.form} ${s.passwords}`}>
          <label>Mật khẩu hiện tại<input type="password" value={currentPassword} onChange={(event) => setCurrentPassword(event.target.value)} autoComplete="current-password" required /></label>
          <label>Mật khẩu mới<input type="password" value={newPassword} onChange={(event) => setNewPassword(event.target.value)} autoComplete="new-password" required /></label>
          <label>Xác nhận mật khẩu mới<input type="password" value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} autoComplete="new-password" required /></label>
          <div className={s.formFoot}><button type="submit" className={s.button} disabled={savingPassword}>{savingPassword ? "Đang cập nhật…" : "Đổi mật khẩu"}</button></div>
        </form>
      </section>
      <section id="profile-links" className={s.panel}>
        <h2>Liên kết đăng nhập</h2><p>Đăng nhập nhanh bằng tài khoản Google đã liên kết.</p>
        {errorIn("google")}
        <div className={s.link}><span className={s.linkMark}><GoogleMark /></span>{renderGoogle()}</div>
      </section>
    </div>
  </main>;
}

export default function ProfilePage() {
  const navigate = useNavigate();
  const user = useSessionStore((state) => state.user);
  useEffect(() => { if (!user) navigate("/login", { replace: true }); }, [user, navigate]);
  if (!user) return <main className="route-loading"><PageLoading label="Đang tải hồ sơ…" /></main>;
  return <ProfileContent key={user.id} user={user} />;
}
