import { ShimmerLines, ShimmerRows } from "../../../shared/ui/Shimmer";
import { Avatar, Badge, Button, Dialog, IconButton } from "@radix-ui/themes";
import { Cross2Icon, PersonIcon, ReloadIcon } from "@radix-ui/react-icons";
import { useState } from "react";
import { useResource } from "../../../shared/hooks/operationsData";
import { getRoleLabel } from "../../../shared/auth/roles";
import { PERMISSION_LABELS, type PermissionCode } from "../../../shared/auth/permissions";
import modal from "../../../shared/ui/ModalScroll.module.css";
import s from "./SchoolAccountProfileDialog.module.css";

type Profile = {
  id: number; fullName: string; email: string; avatarUrl: string | null; dateOfBirth: string | null;
  role: "STAFF" | "STUDENT"; permissions: PermissionCode[]; active: boolean; accountStatus: string;
  lastLogin: string | null; schoolId: string; schoolName: string;
  classes: { id: string; name: string; gradeLevel: number; schoolYear: string; subject: string | null }[];
};

/** Seen from a teacher's class, only that class counts; otherwise the person's own classes (taught or attended). */
function classesHeading(fromTeacherClass: boolean, role: string) {
  if (fromTeacherClass) return "Lớp trong phạm vi phụ trách";
  return role === "STAFF" ? "Lớp đang được phân công" : "Lớp đang học";
}

function noClassText(fromTeacherClass: boolean, role: string) {
  if (fromTeacherClass) return "Học sinh đã rời lớp này. Bài nộp và kết quả cũ vẫn được giữ lại.";
  return role === "STAFF" ? "Chưa được phân công vào lớp đang hoạt động." : "Chưa được xếp vào lớp đang hoạt động.";
}

function accountStateLabel(profile: Pick<Profile, "active" | "accountStatus">) {
  if (!profile.active) return "Tạm khóa";
  return profile.accountStatus === "WARNED" ? "Cảnh báo" : "Hoạt động";
}

function accountStateColor(profile: Pick<Profile, "active" | "accountStatus">) {
  if (!profile.active) return "amber";
  return profile.accountStatus === "WARNED" ? "orange" : "green";
}

export default function SchoolAccountProfileDialog({ schoolId, teacherClassId, userId, onClose }: Readonly<{
  schoolId?: string; teacherClassId?: string; userId: number; onClose: () => void;
}>) {
  const [opener] = useState(() => document.activeElement instanceof HTMLElement ? document.activeElement : null);
  const resource = useResource<Profile>(teacherClassId ? "/assignments/mine/teacher/classes/" + teacherClassId + "/students/" + userId + "/profile" : "/schools/" + schoolId + "/users/" + userId + "/profile");
  const profile = resource.data;
  return <Dialog.Root open onOpenChange={open => { if (!open) onClose(); }}>
    <Dialog.Content className={modal.dialog} maxWidth="720px" aria-describedby="school-profile-description" onCloseAutoFocus={event => { if (opener?.isConnected) { event.preventDefault(); opener.focus({ preventScroll: true }); } }}>
      <div className={s.heading}>
        <div><Dialog.Title mb="1">Hồ sơ tài khoản</Dialog.Title><Dialog.Description id="school-profile-description" size="2">{teacherClassId ? "Thông tin học sinh trong phạm vi lớp bạn phụ trách." : "Thông tin giáo viên, học sinh và các lớp đang tham gia trong trường."}</Dialog.Description></div>
        <Dialog.Close><IconButton variant="soft" color="gray" aria-label="Đóng hồ sơ"><Cross2Icon /></IconButton></Dialog.Close>
      </div>
      <div className={modal.body}>
        {resource.error && <div className={s.error} role="alert"><span>{resource.error}</span><Button variant="soft" size="1" onClick={() => void resource.refresh()}>Thử lại</Button></div>}
        {resource.loading ? <><ShimmerRows rows={1} thumb={{ width: 80, height: 80 }} rowHeight={96} label="Đang tải hồ sơ tài khoản…" /><ShimmerLines lines={6} /></> : profile && <>
          <div className={s.identity}>
            <Avatar size="6" radius="full" src={profile.avatarUrl || undefined} fallback={<PersonIcon width="36" height="36" aria-hidden="true" />} />
            <div className={s.identityText}><h2>{profile.fullName}</h2><p>{profile.email}</p><div className={s.badges}>
              <Badge color={profile.role === "STAFF" ? "orange" : "blue"}>{getRoleLabel(profile.role)}</Badge>
              <Badge color={accountStateColor(profile)}>{accountStateLabel(profile)}</Badge>
            </div></div>
          </div>
          <dl className={s.details}>
            <div><dt>Ngày sinh</dt><dd>{profile.dateOfBirth ? new Date(profile.dateOfBirth + "T00:00:00").toLocaleDateString("vi-VN") : "Chưa cập nhật"}</dd></div>
            <div><dt>Trường</dt><dd>{profile.schoolName}</dd></div>
            {!teacherClassId && <div><dt>Đăng nhập gần nhất</dt><dd>{profile.lastLogin ? new Date(profile.lastLogin).toLocaleString("vi-VN") : "Chưa đăng nhập"}</dd></div>}
            {profile.role === "STAFF" && <div><dt>Quyền trong trường</dt><dd>{profile.permissions.map(code => PERMISSION_LABELS[code] ?? code).join(" · ") || "Chưa cấp quyền"}</dd></div>}
          </dl>
          <section aria-labelledby="profile-classes-heading" className={s.classes}>
            <div className={s.sectionHeading}><h3 id="profile-classes-heading">{classesHeading(Boolean(teacherClassId), profile.role)}</h3></div>
            {profile.classes.length ? <ul>{profile.classes.map(item => <li key={item.id}>
              <div><strong>{item.name}</strong><p>Khối {item.gradeLevel} · {item.schoolYear}{item.subject ? " · " + item.subject : ""}</p></div>
            </li>)}</ul> : <p className={s.empty}>{noClassText(Boolean(teacherClassId), profile.role)}</p>}
          </section>
        </>}
      </div>
      <div className={s.footer}><Button variant="outline" disabled={resource.refreshing} onClick={() => void resource.refresh()}><ReloadIcon />Làm mới</Button><Dialog.Close><Button>Đóng</Button></Dialog.Close></div>
    </Dialog.Content>
  </Dialog.Root>;
}
