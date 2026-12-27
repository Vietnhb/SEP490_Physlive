import { useSessionStore } from "../../../shared/auth/sessionStore";
import AppSidebarLayout, { type SidebarGroup } from "../../../shared/layout/AppSidebar";
import { usePendingSupport } from "../../../shared/hooks/usePendingSupport";

/** SCHOOL area. */
export default function SchoolLayout() {
  const user = useSessionStore(state => state.user);
  const pending = usePendingSupport(!!user && user.active !== false && user.accountStatus !== "SUSPENDED_READ_ONLY");
  const groups: SidebarGroup[] = [
      { items: [{ to: "/school", label: "Tổng quan", icon: "grid", end: true }] },
      { label: "Nhà trường", items: [
        { to: "/school/users", label: "Tài khoản", icon: "users" },
        { to: "/school/classes", label: "Quản lý lớp học", icon: "book", childTitle: "Chi tiết lớp học" },
        { to: "/school/import", label: "Nhập dữ liệu", icon: "upload" },
        { to: "/school/appeals", label: "Yêu cầu mở khóa", icon: "message", badge: pending },
        { to: "/school/reports", label: "Báo cáo", icon: "chart" },
      ] },
      { label: "Gói dịch vụ", items: [{ to: "/school/billing", label: "Mua & gia hạn gói", icon: "activity" }] },
    ];
  return <AppSidebarLayout id="school" subtitle="Quản lý trường" home="/school" groups={groups} contentClassName="admin-shell school-shell" />;
}
