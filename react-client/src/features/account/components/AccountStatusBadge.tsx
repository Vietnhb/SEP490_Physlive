import { Badge } from "@radix-ui/themes";
import type { User } from "../../../shared/auth/types";

/** Whether an account can be used: switched off or read-only, warned, or working. */
export default function AccountStatusBadge({ user }: Readonly<{ user: User }>) {
  if (user.active === false || user.accountStatus === "SUSPENDED_READ_ONLY") return <Badge color="red">Tạm khóa</Badge>;
  return user.accountStatus === "WARNED" ? <Badge color="amber">Bị cảnh báo</Badge> : <Badge color="green">Hoạt động</Badge>;
}
