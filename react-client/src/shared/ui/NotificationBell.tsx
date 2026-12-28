import { ShimmerRows } from "./Shimmer";
import { useEffect, useId, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import api from "../api/client";
import { useResource } from "../hooks/operationsData";
import LearningIcon from "./LearningIcon";
import s from "./NotificationBell.module.css";
import { dayText } from "../lib/dateText";

export type NotificationItem = { key: string; kind: string; title: string; body: string; link: string; at: string; unread: boolean; ref?: string | null };
export type NotificationFeed = { unreadCount: number; items: NotificationItem[] };

const ago = (at: string) => {
  const minutes = Math.round((Date.now() - new Date(at).getTime()) / 60000);
  if (minutes < 1) return "vừa xong";
  if (minutes < 60) return minutes + " phút trước";
  if (minutes < 60 * 24) return Math.round(minutes / 60) + " giờ trước";
  if (minutes < 60 * 24 * 7) return Math.round(minutes / 1440) + " ngày trước";
  return dayText(at);
};

/**
 * The bell every account has: notices built by the server for the signed-in account, read state kept on the server
 * so the web and the mobile app agree. `studio` matches the teacher workspace's own top bar.
 */
export default function NotificationBell({ variant = "app" }: Readonly<{ variant?: "app" | "studio" }>) {
  const feed = useResource<NotificationFeed>("/notifications");
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [failed, setFailed] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const panelId = useId();
  const unread = feed.data?.unreadCount ?? 0;

  useEffect(() => {
    if (!open) return;
    const away = (event: MouseEvent) => { if (!root.current?.contains(event.target as Node)) setOpen(false); };
    const escape = (event: KeyboardEvent) => { if (event.key === "Escape") setOpen(false); };
    document.addEventListener("mousedown", away);
    document.addEventListener("keydown", escape);
    return () => { document.removeEventListener("mousedown", away); document.removeEventListener("keydown", escape); };
  }, [open]);

  const markRead = async (keys: string[], all = false) => {
    setFailed(false);
    const wanted = new Set(keys);
    feed.setData(previous => ({
      unreadCount: all ? 0 : Math.max(0, previous.unreadCount - previous.items.filter(item => item.unread && wanted.has(item.key)).length),
      items: previous.items.map(item => (all || wanted.has(item.key) ? { ...item, unread: false } : item)),
    }));
    try {
      await (all ? api.post("/notifications/read-all") : api.post("/notifications/read", { keys }));
    } catch {
      setFailed(true);
    }
    void feed.refresh();
  };

  const openItem = (item: NotificationItem) => {
    setOpen(false);
    if (item.unread) void markRead([item.key]);
    navigate(item.link);
  };

  const label = "Thông báo" + (unread ? " · " + unread + " chưa đọc" : "");
  const renderList = () => {
    if (feed.error && !feed.data) return <div className={s.state}><p>Không tải được thông báo.</p><button type="button" onClick={() => void feed.refresh()}>Thử lại</button></div>;
    if (!feed.data) return <div style={{ padding: 16 }}><ShimmerRows rows={4} label="Đang tải thông báo…" /></div>;
    if (feed.data.items.length === 0) return <p className={s.state}>Chưa có thông báo nào.</p>;
    return <ul className={s.list}>{feed.data.items.map(item => <li key={item.key}>
      <button type="button" className={s.item + (item.unread ? " " + s.unread : "")} onClick={() => openItem(item)}>
        <span className={s.dot} aria-hidden="true" />
        <span className={s.text}>
          <strong>{item.title}</strong>
          {item.body && <span className={s.body}>{item.body}</span>}
          <small>{ago(item.at)}{item.unread && <span className="sr-only"> · chưa đọc</span>}</small>
        </span>
      </button>
    </li>)}</ul>;
  };

  // studio-keep: the bell keeps its own look inside the teacher studio, whose canvas resets app-wide element styles
  return <div ref={root} className={s.root + " studio-keep " + (variant === "studio" ? s.studio : s.app)}>
    <button type="button" className={variant === "studio" ? "btn btn-ghost btn-sm btn-icon " + s.trigger : s.trigger}
      aria-label={label} title={label} aria-haspopup="dialog" aria-expanded={open} aria-controls={open ? panelId : undefined}
      onClick={() => { setOpen(value => !value); if (!open) void feed.refresh(); }}>
      <LearningIcon name="bell" />
      {unread > 0 && <span className={s.count}>{unread > 99 ? "99+" : unread}</span>}
    </button>
    {open && <div id={panelId} className={s.panel} role="dialog" aria-label="Thông báo">
      <div className={s.head}>
        <strong>Thông báo</strong>
        <button type="button" disabled={unread === 0} onClick={() => void markRead([], true)}>Đánh dấu tất cả đã đọc</button>
      </div>
      {failed && <p className={s.error} role="alert">Chưa lưu được trạng thái đã đọc. Thử lại sau.</p>}
      {feed.error && feed.data && <p className={s.error} role="alert">Không cập nhật được thông báo mới nhất.</p>}
      {renderList()}
    </div>}
  </div>;
}
