import { useCustomerEmailAlerts, threadUrl } from "../components/useCustomerEmailAlerts";
import s from "./EmailAlerts.module.css";
import { usePendingSupport } from "../../../shared/hooks/usePendingSupport";
import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { paymentNotifications, type PaymentNotification } from "../../billing/api/billingApi";
import AppSidebarLayout, { type SidebarGroup } from "../../../shared/layout/AppSidebar";

/** MANAGER area: platform operations. Every menu item is its own route under /manager; the shared bell sits in the top bar. */
export default function AdminLayout() {
  const navigate = useNavigate();
  const [notifications, setNotifications] = useState<PaymentNotification[]>([]);
  const pendingSupport = usePendingSupport();
  const emailAlerts = useCustomerEmailAlerts();
  const unreadEmails = emailAlerts.data?.unreadCount ?? 0;
  useEffect(() => {
    let active = true;
    const load = () => void paymentNotifications().then(items => { if (active) setNotifications(items); }).catch(() => { /* the payments badge keeps its last count; the bell shows payments too */ });
    load(); const timer = globalThis.setInterval(load, 30000);
    return () => { active = false; globalThis.clearInterval(timer); };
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
      { to: "/manager/emails", label: "Nhật ký email", icon: "message", badge: unreadEmails },
    ] },
    { label: "Nội dung", items: [
      { to: "/manager/curriculum", label: "Chương trình học", icon: "file" },
      { to: "/manager/validation", label: "Kiểm định", icon: "activity" },
    ] },
  ];

  return <>{emailAlerts.notice&&<div className={s.toast} aria-live="polite" aria-atomic="true"><div><strong>Trường vừa phản hồi email</strong><span>{emailAlerts.notice.schoolName}</span></div><button onClick={()=>{navigate(threadUrl(emailAlerts.notice!));emailAlerts.dismiss();}}>Xem thư</button><button aria-label="Đóng thông báo email" onClick={emailAlerts.dismiss}>×</button></div>}<AppSidebarLayout id="manager" subtitle="Vận hành" home="/manager" groups={groups} contentClassName="admin-shell" /></>;
}
