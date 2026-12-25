import AppSidebarLayout, { type SidebarGroup } from "../../../shared/layout/AppSidebar";
export { default as AdminOverviewPage } from "./AdminOverview";

const groups: SidebarGroup[] = [
  { items: [{ to: "/admin", label: "Tổng quan", icon: "grid", end: true }] },
  { label: "Quản lý", items: [{ to: "/admin/users", label: "Người dùng", icon: "users" }, { to: "/admin/quick-examples", label: "Ví dụ mô tả nhanh", icon: "file" }] },
];

/** ADMIN sees every account and manages manager accounts through the directory. */
export default function AdminAreaLayout() {
  return <AppSidebarLayout id="admin" subtitle="Quản trị hệ thống" home="/admin" groups={groups} />;
}
