import { useState } from "react";
import { Avatar, Button, Dialog, IconButton, Select, TextField } from "@radix-ui/themes";
import { useSearchParams } from "react-router-dom";
import type { AccountPage } from "../../../shared/api/page";
import { permissionSummary, permissionsForRole } from "../../../shared/auth/permissions";
import { ROLE_LABELS, ROLE_NAMES, getRoleLabel, type RoleType } from "../../../shared/auth/roles";
import type { User } from "../../../shared/auth/types";
import { useResource } from "../../../shared/hooks/operationsData";
import { useDebouncedValue } from "../../../shared/hooks/useDebouncedValue";
import LearningIcon from "../../../shared/ui/LearningIcon";
import { TableLoadingSkeleton } from "../../../shared/ui/LoadingSkeleton";
import { initialsOf } from "../../../shared/lib/personName";
import modal from "../../../shared/ui/ModalScroll.module.css";
import { NoticeToast } from "../../../shared/ui/NoticeToast";
import PageArt from "../../../shared/ui/PageArt";
import RefreshButton from "../../../shared/ui/RefreshButton";
import AccountStatusBadge from "../components/AccountStatusBadge";
import ManagerAccountActions from "../components/ManagerAccountActions";
import s from "./Admin.module.css";

const ALL = "ALL";
const PAGE_SIZE = 20;
const ROLES: RoleType[] = ["MANAGER", "REVIEWER", "SCHOOL", "STAFF", "STUDENT", "ADMIN"];
const STATUSES = [["ACTIVE", "Hoạt động"], ["WARNED", "Bị cảnh báo"], ["SUSPENDED", "Tạm khóa"]] as const;
const HEADERS = ["Người dùng", "Vai trò", "Đơn vị", "Trạng thái", "Đăng nhập gần nhất", ""];
const number = (value: number) => value.toLocaleString("vi-VN");
const time = (value?: string | null) => value ? new Date(value).toLocaleString("vi-VN", { dateStyle: "short", timeStyle: "short" }) : "Chưa đăng nhập";
const isOperator = (user: User) => user.role === ROLE_NAMES.MANAGER;
const inSchool = (role: string) => role === ROLE_NAMES.SCHOOL || role === ROLE_NAMES.STAFF || role === ROLE_NAMES.STUDENT;
const unit = (user: User) => inSchool(user.role) ? user.schoolName || user.institutionId || "Chưa có trường" : "PhysLive";
/** Who changes this account; the admin only keeps the operations accounts. */
const keeper = (role: string) => {
  if (role === ROLE_NAMES.STAFF || role === ROLE_NAMES.STUDENT) return "Nhà trường hoặc vận hành";
  return role === ROLE_NAMES.SCHOOL || role === ROLE_NAMES.REVIEWER ? "Vận hành" : "Quản trị hệ thống";
};

function Person({ user, size = "2" }: Readonly<{ user: User; size?: "2" | "4" }>) {
  return <Avatar size={size} radius="full" color="gray" src={user.avatarUrl || undefined} fallback={initialsOf(user.fullName || user.email)} />;
}

function AccountDialog({ user, onClose, onSaved }: Readonly<{ user: User; onClose: () => void; onSaved: (user: User, message: string) => void }>) {
  const facts: [string, string][] = [
    ["Đơn vị", unit(user)],
    ...(permissionsForRole(user.role).length ? [["Quyền được cấp", permissionSummary(user)] as [string, string]] : []),
    ["Ngày sinh", user.dateOfBirth ? new Date(user.dateOfBirth + "T00:00:00").toLocaleDateString("vi-VN") : "Chưa cập nhật"],
    ["Đăng nhập gần nhất", time(user.lastLogin)],
    ...(user.mustChangePassword ? [["Mật khẩu", "Phải đổi ở lần đăng nhập tới"] as [string, string]] : []),
    ...(user.suspensionReason ? [["Lý do tạm khóa", user.suspensionReason] as [string, string]] : []),
    ...(user.suspendedUntil ? [["Khóa đến", time(user.suspendedUntil)] as [string, string]] : []),
    ["Mã tài khoản", String(user.id)],
    ["Người quản lý", keeper(user.role)],
  ];
  return <Dialog.Root open onOpenChange={open => { if (!open) onClose(); }}>
    <Dialog.Content className={modal.dialog} maxWidth="560px" aria-describedby={undefined}><div className={modal.body}>
      <div className={s.panelHead}><Dialog.Title mb="0" size="4">Tài khoản</Dialog.Title>
        <Dialog.Close><IconButton variant="soft" color="gray" aria-label="Đóng"><LearningIcon name="close" /></IconButton></Dialog.Close></div>
      <div className={s.identity}><Person user={user} size="4" /><div><strong>{user.fullName || "Chưa có họ tên"}</strong><p>{user.email}</p><p>{getRoleLabel(user.role)}</p></div></div>
      <AccountStatusBadge user={user} />
      {isOperator(user) && <ManagerAccountActions key={user.id} user={user} onSaved={onSaved} />}
      <dl className={s.facts}>{facts.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
    </div></Dialog.Content>
  </Dialog.Root>;
}

/** Every account of the platform, found by one search and two filters kept in the address; the admin changes operations accounts only. */
export default function AdminDirectory() {
  const [params, setParams] = useSearchParams();
  const role = params.get("role") ?? ALL, status = params.get("status") ?? ALL;
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(1);
  const [notice, setNotice] = useState("");
  const [opened, setOpened] = useState<User | null>(null);
  const search = useDebouncedValue(query);
  const resource = useResource<AccountPage<User>>("/admin/users/page?" + new URLSearchParams({
    page: String(page - 1), size: String(PAGE_SIZE), query: search, role, status: status === ALL ? "" : status,
  }));
  const users = resource.data?.items ?? [], counts = resource.data?.counts, total = resource.data?.totalElements ?? 0;
  const pages = Math.max(1, resource.data?.totalPages ?? 1), current = resource.data ? resource.data.page + 1 : page;
  const filter = (key: "role" | "status", value: string) => {
    setPage(1);
    setParams(old => { if (value === ALL) { old.delete(key); } else { old.set(key, value); } return old; }, { replace: true });
  };
  const clear = () => { setQuery(""); setPage(1); setParams({}, { replace: true }); };
  const filtered = Boolean(query) || role !== ALL || status !== ALL;
  const saved = (user: User, message: string) => { setNotice(message); setOpened(user); void resource.refresh(); };
  const withCount = (label: string, count?: number) => count === undefined ? label : `${label} (${number(count)})`;

  const content = () => {
    if (resource.error) return <div className={s.empty} role="alert"><p className={s.muted}>{resource.error}</p><Button variant="soft" onClick={() => void resource.refresh()}>Thử lại</Button></div>;
    if (resource.loading) return <TableLoadingSkeleton label="Đang tải tài khoản…" headers={HEADERS} widths={[31, 13, 22, 13, 15, 6]} right={[5]} head={44} headSize={13} rowHeight={67} />;
    if (!users.length) return <div className={s.empty}><p className={s.muted}>Không có tài khoản nào khớp.</p>{filtered && <Button variant="soft" onClick={clear}>Xóa bộ lọc</Button>}</div>;
    return <><table className={s.table}>
      <thead><tr>{HEADERS.map(header => <th key={header} scope="col">{header || <span className="sr-only">Thao tác</span>}</th>)}</tr></thead>
      <tbody>{users.map(user => <tr key={user.id}>
        <th scope="row"><span className={s.person}><Person user={user} /><span><strong title={user.fullName}>{user.fullName || "Chưa có họ tên"}</strong><small title={user.email}>{user.email}</small></span></span></th>
        <td>{getRoleLabel(user.role)}</td><td>{unit(user)}</td><td><AccountStatusBadge user={user} /></td><td className={s.date}>{time(user.lastLogin)}</td>
        <td><Button size="2" variant="soft" color={isOperator(user) ? undefined : "gray"} aria-label={(isOperator(user) ? "Quản lý " : "Xem ") + (user.fullName || user.email)} onClick={() => setOpened(user)}>{isOperator(user) ? "Quản lý" : "Xem"}</Button></td>
      </tr>)}</tbody>
    </table>
    <div className={s.pager}><span aria-live="polite">{number((current - 1) * PAGE_SIZE + 1)}–{number(Math.min(current * PAGE_SIZE, total))} trong {number(total)} tài khoản</span>
      {pages > 1 && <div><Button size="2" variant="soft" color="gray" disabled={current <= 1} onClick={() => setPage(current - 1)}>Trước</Button><span>Trang {number(current)}/{number(pages)}</span>
        <Button size="2" variant="soft" color="gray" disabled={current >= pages} onClick={() => setPage(current + 1)}>Sau</Button></div>}</div></>;
  };

  return <div className={s.page}>
    <RefreshButton disabled={resource.refreshing} onClick={() => void resource.refresh()} />
    <header className={s.heading}>
      <div><h1>Người dùng</h1><p>Bạn quản lý tài khoản vận hành. Các tài khoản khác chỉ xem.</p></div>
      <div className={s.headingSide}><ManagerAccountActions onSaved={saved} /><PageArt name="users" /></div>
    </header>
    <NoticeToast message={notice} onDismiss={() => setNotice("")} />
    <section className={s.list} aria-label="Danh sách tài khoản">
      <div className={s.toolbar}>
        <TextField.Root size="3" type="search" aria-label="Tìm tài khoản" placeholder="Tìm tên, email, mã hoặc trường…" maxLength={160} value={query} onChange={event => { setQuery(event.target.value); setPage(1); }}><TextField.Slot><LearningIcon name="search" /></TextField.Slot></TextField.Root>
        <Select.Root size="3" value={role} onValueChange={value => filter("role", value)}><Select.Trigger aria-label="Vai trò" /><Select.Content position="popper">
          <Select.Item value={ALL}>{withCount("Tất cả vai trò", counts?.total)}</Select.Item>
          {ROLES.map(item => <Select.Item key={item} value={item}>{withCount(ROLE_LABELS[item], counts && (counts[item] ?? 0))}</Select.Item>)}
        </Select.Content></Select.Root>
        <Select.Root size="3" value={status} onValueChange={value => filter("status", value)}><Select.Trigger aria-label="Trạng thái" /><Select.Content position="popper">
          <Select.Item value={ALL}>Tất cả trạng thái</Select.Item>{STATUSES.map(([value, label]) => <Select.Item key={value} value={value}>{label}</Select.Item>)}
        </Select.Content></Select.Root>
        {filtered && <Button size="3" variant="ghost" color="gray" onClick={clear}>Xóa bộ lọc</Button>}
      </div>
      {content()}
    </section>
    {opened && <AccountDialog user={users.find(user => user.id === opened.id) ?? opened} onClose={() => setOpened(null)} onSaved={saved} />}
  </div>;
}
