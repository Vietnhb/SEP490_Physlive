import { useState, type FormEvent } from "react";
import { Dialog } from "radix-ui";
import DateField from "../../../shared/ui/DateField";
import { apiMessage } from "../../../shared/lib/apiError";
import { dayTimeText } from "../../../shared/lib/dateText";
import { serverNow } from "../../../shared/lib/serverClock";
import { extendDeadline } from "../api/assignmentApi";
import { latestDueAt, localDateTime } from "./assignmentComposer";
import { useStudioPortal } from "./useStudioPortal";

const DAY = 86_400_000;
const STEPS = [[1, "Thêm 1 ngày"], [3, "Thêm 3 ngày"], [7, "Thêm 1 tuần"]] as const;

/** Work already given is never rewritten; the one thing a teacher can still do is give more time. */
export default function ExtendDeadlineDialog({ assignmentId, title, current, onClose, onSaved }: Readonly<{
  assignmentId: string; title: string; current: string; onClose: () => void; onSaved: () => void;
}>) {
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const portal = useStudioPortal(anchor);
  const [dueAt, setDueAt] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const before = new Date(current).getTime();

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (busy) return;
    const next = new Date(dueAt).getTime();
    if (!Number.isFinite(next)) { setError("Chọn hạn nộp mới."); return; }
    if (next <= before) { setError(`Hạn mới phải sau hạn hiện tại (${dayTimeText(current)}).`); return; }
    if (next <= serverNow()) { setError("Hạn mới phải ở tương lai."); return; }
    setBusy(true); setError("");
    try {
      await extendDeadline(assignmentId, new Date(next).toISOString());
      onSaved();
      onClose();
    } catch (problem) { setError(apiMessage(problem, "Chưa gia hạn được. Vui lòng thử lại.")); }
    finally { setBusy(false); }
  };

  return <>
    <span ref={setAnchor} hidden />
    <Dialog.Root open={Boolean(anchor)} onOpenChange={open => { if (!open && !busy) onClose(); }}>
      <Dialog.Portal container={portal}>
        <Dialog.Overlay className="scrim is-fixed" />
        <Dialog.Content className="dialog is-fixed" style={{ width: "min(460px, calc(100% - 32px))" }}>
          <form onSubmit={event => void submit(event)} style={{ display: "contents" }}>
            <div className="card-h"><div style={{ minWidth: 0 }}><Dialog.Title className="h2">Gia hạn nộp</Dialog.Title>
              <Dialog.Description className="muted clamp-2" style={{ fontSize: 13, marginTop: 2 }}>{title}</Dialog.Description></div></div>
            <div className="card-b form" style={{ gap: 14 }}>
              <p style={{ margin: 0 }}>Hạn hiện tại: <b>{dayTimeText(current)}</b></p>
              <label className="field"><span>Hạn mới</span>
                <DateField time className="input" min={localDateTime(Math.max(before, serverNow()) + 60_000)} max={latestDueAt(serverNow())} value={dueAt} disabled={busy} onChange={value => { setDueAt(value); setError(""); }} /></label>
              <div className="actions" style={{ gap: 8, flexWrap: "wrap" }}>{STEPS.map(([days, label]) =>
                <button key={days} type="button" className="btn btn-sm" disabled={busy} onClick={() => { setDueAt(localDateTime(Math.max(before, serverNow()) + days * DAY)); setError(""); }}>{label}</button>)}</div>
              <span className="hint">Em nào bị 0 điểm vì quá hạn sẽ được mở lại để làm. Bài đã nộp và điểm giữ nguyên.</span>
              {error && <p className="badge b-danger" role="alert" style={{ margin: 0, whiteSpace: "normal" }}>{error}</p>}
            </div>
            <div className="card-h" style={{ borderTop: "1px solid var(--border)", borderBottom: 0, justifyContent: "flex-end", gap: 8 }}>
              <Dialog.Close type="button" className="btn btn-ghost" disabled={busy}>Hủy</Dialog.Close>
              <button type="submit" className="btn btn-primary" disabled={busy || !dueAt}>{busy ? "Đang lưu…" : "Gia hạn"}</button>
            </div>
          </form>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  </>;
}
