import { useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import PhysicsMark, { type PhysicsDrawing } from "./PhysicsMark";
import s from "./NoticeToast.module.css";

type Tone = "success" | "error";

/** Floating notice for the result of an action, so the page layout never jumps; detail names what it was about. */
export function NoticeToast({ message, detail, drawing, onDismiss, tone = "success", duration = 4000 }: Readonly<{ message: string; detail?: string; drawing?: PhysicsDrawing; onDismiss?: () => void; tone?: Tone; duration?: number }>) {
  const dismiss = useRef(onDismiss);
  useEffect(() => { dismiss.current = onDismiss; });
  useEffect(() => {
    if (!message) return;
    const timer = globalThis.setTimeout(() => dismiss.current?.(), duration);
    return () => globalThis.clearTimeout(timer);
  }, [message, duration]);
  if (!message) return null;
  return createPortal(
    <div className={s.toast} data-tone={tone} role={tone === "error" ? "alert" : "status"} aria-live="polite" aria-atomic="true">
      {drawing ? <PhysicsMark drawing={drawing} size={40} /> : <span className={s.icon}><svg viewBox="0 0 20 20" aria-hidden="true">
        {tone === "success"
          ? <path d="M5 10.5l3.2 3.2L15 7" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
          : <path d="M10 6v5M10 14h.01" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />}
      </svg></span>}
      <span className={s.text}>{message}{detail && <small title={detail}>{detail}</small>}</span>
      {onDismiss && <button type="button" className={s.close} aria-label="Đóng thông báo" onClick={onDismiss}><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4 4l8 8M12 4l-8 8" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" /></svg></button>}
    </div>,
    document.body,
  );
}
