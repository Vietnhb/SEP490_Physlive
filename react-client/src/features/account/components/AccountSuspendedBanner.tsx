import { Badge } from "@radix-ui/themes";
import { LockClosedIcon } from "@radix-ui/react-icons";
import { isAccountSuspended } from "../../../shared/auth/permissions";
import { useSessionStore } from "../../../shared/auth/sessionStore";
import s from "./AccountSuspendedBanner.module.css";

/** Why the account is locked and until when. The appeal itself is sent from the support page, the only one a locked account opens. */
export default function AccountSuspendedBanner() {
  const user = useSessionStore(state => state.user);
  if (!user || !isAccountSuspended(user)) return null;
  return <div role="alert" className={s.banner}>
    <Badge color="red" size="2" variant="solid"><LockClosedIcon />Tài khoản tạm khóa</Badge>
    <p><strong>Lý do:</strong> {user.suspensionReason || "Chưa có lý do cụ thể."}</p>
    <span>{user.suspendedUntil ? `Đến ${new Date(user.suspendedUntil).toLocaleString("vi-VN", { dateStyle: "short", timeStyle: "short" })}` : "Đến khi được mở lại"}</span>
  </div>;
}
