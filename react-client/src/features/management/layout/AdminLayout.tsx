import { usePendingSupport } from "../../../shared/hooks/usePendingSupport";
import { useEffect, useState } from "react";
import { paymentNotifications, type PaymentNotification } from "../../billing/api/billingApi";
import AppSidebarLayout, { type SidebarGroup } from "../../../shared/layout/AppSidebar";
import { affectedBy, type DataChange } from "../../../shared/api/queryClient";

/** MANAGER area: platform operations. Every menu item is its own route under /manager; the shared bell sits in the top bar. */
export default function AdminLayout() {
  const [notifications, setNotifications] = useState<PaymentNotification[]>([]);
  const pendingSupport = usePendingSupport();
  useEffect(() => {
    let active = true;
    const load = () => void paymentNotifications().then(items => { if (active) setNotifications(items); }).catch(() => { /* the payments badge keeps its last count; the bell shows payments too */ });
    load();
    // the realtime stream announces every payment change (checkout, IPN, reconciliation), so no timer is needed
    const changed = (event: Event) => { if (affectedBy("/api/admin/payment-notifications", (event as CustomEvent<DataChange>).detail?.path)) load(); };
    globalThis.addEventListener("physlive:data-change", changed);
    return () => { active = false; globalThis.removeEventListener("physlive:data-change", changed); };
  }, []);
  const toReconcile = notifications.filter(item => item.status === "REQUIRES_REVIEW").length;

  const groups: SidebarGroup[] = [
    { items: [{ to: "/manager", label: "Tổng quan", icon: "grid", end: true }] },
    { label: "Khách hàng", items: [
      { to: "/manager/schools", label: "Trường học", icon: "book" },
      { to: "/manager/users", label: "Người dùng", icon: "users", title: "Quản lý người dùng" },
      { to: "/manager/plans", label: "Gói dịch vụ", icon: "sliders" },
      { to: "/manager/customer-usage", label: "Sử dụng khách hàng", icon: "activity" },
      { to: "/manager/payments", label: "Thanh toán", icon: "chart", badge: toReconcile },
    ] },
    { label: "Hỗ trợ", items: [
      { to: "/manager/support", label: "Yêu cầu hỗ trợ", icon: "message", badge: pendingSupport },
      { to: "/manager/emails", label: "Nhật ký email", icon: "message" },
    ] },
    { label: "Nội dung", items: [
      { to: "/manager/curriculum", label: "Chương trình học", icon: "file" },
      { to: "/manager/validation", label: "Kiểm định", icon: "activity" },
    ] },
  ];

  return <AppSidebarLayout id="manager" subtitle="Vận hành" home="/manager" groups={groups} contentClassName="admin-shell" />;
}
