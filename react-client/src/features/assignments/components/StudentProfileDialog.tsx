import { useState } from "react";
import { Dialog } from "radix-ui";
import { useResource } from "../../../shared/hooks/operationsData";
import { initialsOf } from "../../../shared/lib/personName";
import { useStudioPortal } from "./useStudioPortal";
import { dayText } from "../../../shared/lib/dateText";

type Profile = {
  id: number; fullName: string; email: string; avatarUrl: string | null; dateOfBirth: string | null;
  active: boolean; accountStatus: string; schoolName: string;
  classes: { id: string; name: string; gradeLevel: number; schoolYear: string; subject: string | null }[];
};
const icon = (name: string) => <svg className="icon" aria-hidden="true"><use href={`#i-${name}`} /></svg>;

/** A student's account, as far as the teacher's class allows — the canvas dialog "Hồ sơ tài khoản". */
function accountBadge(profile: Pick<Profile, "active" | "accountStatus">) {
  if (!profile.active) return { label: "Tạm khóa", tone: "b-warn" };
  return profile.accountStatus === "WARNED" ? { label: "Cảnh báo", tone: "b-warn" } : { label: "Hoạt động", tone: "b-success" };
}

export default function StudentProfileDialog({ classId, userId, onClose }: Readonly<{ classId: string; userId: number; onClose: () => void }>) {
  const [opener] = useState(() => document.activeElement instanceof HTMLElement ? document.activeElement : null);
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const portal = useStudioPortal(anchor);
  const resource = useResource<Profile>(`/assignments/mine/teacher/classes/${classId}/students/${userId}/profile`);
  const profile = resource.data;
  const state = profile ? accountBadge(profile) : null;
  return <>
    <span ref={setAnchor} hidden />
    <Dialog.Root open={Boolean(anchor)} onOpenChange={open => { if (!open) onClose(); }}>
      <Dialog.Portal container={portal}><Dialog.Overlay className="scrim is-fixed" />
        <Dialog.Content className="dialog is-fixed" style={{ width: "min(520px, calc(100% - 32px))" }} onCloseAutoFocus={event => { if (opener?.isConnected) { event.preventDefault(); opener.focus({ preventScroll: true }); } }}>
          <div className="card-h" style={{ alignItems: "flex-start" }}>
            <div style={{ display: "flex", gap: 14, alignItems: "center", minWidth: 0 }}>
              {profile?.avatarUrl ? <img className="avatar" src={profile.avatarUrl} alt="" style={{ width: 48, height: 48, objectFit: "cover" }} /> : <span className="avatar" style={{ width: 48, height: 48, fontSize: 16 }}>{profile ? initialsOf(profile.fullName) : "…"}</span>}
              <div style={{ minWidth: 0 }}><Dialog.Title className="h2">{profile?.fullName ?? "Hồ sơ học sinh"}</Dialog.Title><Dialog.Description className="muted clamp-1" style={{ fontSize: 13, marginTop: 2 }}>{profile ? profile.email : "Đang tải…"}</Dialog.Description></div>
            </div>
            <Dialog.Close className="btn btn-sm btn-ghost" aria-label="Đóng hồ sơ">{icon("x")}</Dialog.Close>
          </div>
          <div className="card-b dialog-scroll">
            {resource.error && <p className="badge b-danger" role="alert" style={{ margin: 0 }}>{resource.error}</p>}
            {resource.loading ? <div aria-live="polite" aria-atomic="true" aria-label="Đang tải hồ sơ" style={{ display: "flex", flexDirection: "column", gap: 10 }}><span className="sk" style={{ width: "40%", height: 14 }} /><span className="sk" style={{ width: "70%", height: 12 }} /><span className="sk" style={{ width: "55%", height: 12 }} /></div>
              : profile && <>
                <div style={{ display: "flex", gap: 8, alignItems: "center" }}>{state && <span className={"badge " + state.tone}>{state.label}</span>}<span className="badge">Học sinh</span></div>
                <dl style={{ display: "grid", gridTemplateColumns: "160px minmax(0, 1fr)", gap: "10px 16px", margin: 0, fontSize: 14 }}>
                  <dt className="muted">Ngày sinh</dt><dd style={{ margin: 0 }}>{profile.dateOfBirth ? dayText(profile.dateOfBirth) : "Chưa cập nhật"}</dd>
                  <dt className="muted">Trường</dt><dd style={{ margin: 0 }}>{profile.schoolName}</dd>
                </dl>
                <div><b style={{ fontSize: 13, fontWeight: 500 }}>Lớp trong phạm vi phụ trách</b>
                  {profile.classes.length ? <div className="chips" style={{ marginTop: 8 }}>{profile.classes.map(item => <span key={item.id} className="badge b-info">{item.name} · {item.schoolYear}</span>)}</div>
                    : <p className="muted" style={{ margin: "8px 0 0", fontSize: 13 }}>Học sinh đã rời lớp này. Bài nộp và kết quả cũ vẫn được giữ lại.</p>}</div>
              </>}
          </div>
          <div className="card-h" style={{ borderTop: "1px solid var(--border)", borderBottom: 0, justifyContent: "flex-end", gap: 8 }}>
            <button type="button" className="btn btn-ghost" disabled={resource.refreshing} onClick={() => void resource.refresh()}>{icon("refresh")}Làm mới</button>
            <Dialog.Close className="btn btn-primary">Đóng</Dialog.Close></div>
        </Dialog.Content></Dialog.Portal>
    </Dialog.Root>
  </>;
}
