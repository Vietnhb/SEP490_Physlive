import { failedLoads } from "../../../shared/hooks/failedLoad";
import LoadFailed from "../../../shared/ui/LoadFailed";
import { ShimmerRows, ShimmerText } from "../../../shared/ui/Shimmer";
import { useResource } from "../../../shared/hooks/operationsData";
import { useRef, useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Badge, Button, Dialog, IconButton, Select, TextArea, TextField } from "@radix-ui/themes";
import { Cross2Icon, ExitIcon, EyeOpenIcon, MagnifyingGlassIcon, PlusIcon } from "@radix-ui/react-icons";
import { createAppeal, appealErrorMessage, type Appeal } from "../../account/api/appealApi";
import { AppealEvidencePicker, AppealEvidenceGallery } from "../../account/components/AppealEvidence";
import { submitSupportRequest, type SupportItem } from "../api/supportApi";
import { useSessionStore } from "../../../shared/auth/sessionStore";
import { isAccountSuspended } from "../../../shared/auth/permissions";
import { getRoleLabel } from "../../../shared/auth/roles";
import { clearToken } from "../../../shared/lib/token";
import BackHome from "../../../shared/ui/BackHome";
import LearningIcon from "../../../shared/ui/LearningIcon";
import s from "./MySupport.module.css";
import RefreshButton from "../../../shared/ui/RefreshButton";
import { NoticeToast } from "../../../shared/ui/NoticeToast";
import { dayTimeText } from "../../../shared/lib/dateText";
import { initialsOf } from "../../../shared/lib/personName";
import { matchesSearch } from "../../../shared/lib/searchText";

type Category = "ALL" | "ACCOUNT" | "SUPPORT";
type Phase = "ALL" | "WAITING" | "PROCESSING" | "DONE";
type Case = {
  key: string; code: string; subject: string; content: string; category: Exclude<Category, "ALL">;
  typeLabel: string; phase: Exclude<Phase, "ALL">; statusLabel: string; color: "orange" | "blue" | "green" | "red";
  createdAt: string; response?: string | null; respondedAt?: string | null; responder?: string | null; referred?: boolean;
};
const timestamp = (value: string) => dayTimeText(value);
const reference = (prefix: string, id: string) => `${prefix}-${id.replaceAll("-", "").slice(0, 8).toUpperCase()}`;
const PAGE_SIZE = 5;

/** When the reply came, or whether there is one yet when its time was not recorded. */
function ReplyDate({ item }: Readonly<{ item: Case }>) {
  if (item.respondedAt) return <><b>Ngày phản hồi:</b> <time dateTime={item.respondedAt}>{timestamp(item.respondedAt)}</time></>;
  return <>{item.response ? "Đã có phản hồi" : "Chưa có phản hồi"}</>;
}

function CaseRow({ item, onOpen }: Readonly<{ item: Case; onOpen: (key: string) => void }>) {
  return <li className={s.row}>
    <div className={s.rowMain}><h3>{item.subject}</h3><p><span className={s.code}>{item.code}</span><span>{item.typeLabel}</span>{item.referred && <span>Người kiểm duyệt xử lý</span>}</p></div>
    <div className={s.rowStatus}><Badge color={item.color}>{item.statusLabel}</Badge></div>
    <div className={s.rowDates}><span><b>Ngày gửi:</b> <time dateTime={item.createdAt}>{timestamp(item.createdAt)}</time></span><span><ReplyDate item={item} /></span></div>
    <Button variant="soft" onClick={() => onOpen(item.key)} aria-label={`Xem chi tiết: ${item.subject}`}><EyeOpenIcon />Chi tiết</Button>
  </li>;
}

export default function MySupport() {
  const navigate = useNavigate();
  const user = useSessionStore(state => state.user);
  const logout = () => {
    clearToken();
    useSessionStore.getState().setUser(null);
    navigate("/login", { replace: true });
  };
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState("");
  const [notice, setNotice] = useState("");
  const [kind, setKind] = useState<"MESSAGE" | "FEEDBACK">("MESSAGE");
  const [subject, setSubject] = useState("");
  const [content, setContent] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const [uploadProgress, setUploadProgress] = useState("");
  const [createOpen, setCreateOpen] = useState(false);
  const [selectedKey, setSelectedKey] = useState("");
  const [category, setCategory] = useState<Category>("ALL");
  const [query, setQuery] = useState("");
  const [phase, setPhase] = useState<Phase>("ALL");
  const [page, setPage] = useState(1);
  const lock = useRef(false);
  const supportResource = useResource<SupportItem[]>("/support/mine");
  const appealsResource = useResource<Appeal[]>("/appeals/my");
  const appeals = appealsResource.data ?? [];
  const setItems = supportResource.setData;
  const setAppeals = appealsResource.setData;
  const loading = supportResource.loading || appealsResource.loading;
  const error = supportResource.error || appealsResource.error || "";
  const load = () => Promise.all([supportResource.refresh(), appealsResource.refresh()]);
  const suspended = isAccountSuspended(user);
  const items = supportResource.data ?? [];
  const internalAdmin = suspended && ["MANAGER", "ADMIN"].includes(user?.role ?? "");
  const pendingAppeal = appeals.some(item => item.status === "PENDING" && item.currentSuspension !== false);
  const cases: Case[] = [
    ...appeals.map((item): Case => ({ key: `account:${item.id}`, code: reference("TK", item.id), subject: item.reason, content: item.content,
      category: "ACCOUNT", typeLabel: "Khiếu nại tài khoản", phase: item.status === "PENDING" ? "WAITING" : "DONE",
      statusLabel: { PENDING: "Chờ xử lý", APPROVED: "Đã duyệt mở khóa", REJECTED: "Đã từ chối" }[item.status],
      color: ({ PENDING: "orange", APPROVED: "green", REJECTED: "red" } as const)[item.status],
      createdAt: item.createdAt, response: item.resolutionNote, respondedAt: item.resolvedAt })),
    ...items.map((item): Case => ({ key: `support:${item.id}`, code: reference(item.kind === "COMPLAINT" ? "KN" : "YC", item.id), subject: item.subject, content: item.content,
      category: "SUPPORT", typeLabel: { MESSAGE: "Yêu cầu hỗ trợ", FEEDBACK: "Góp ý / phản hồi", COMPLAINT: "Báo lỗi mô phỏng" }[item.kind],
      phase: ({ OPEN: "WAITING", READ: "PROCESSING", RESOLVED: "DONE" } as const)[item.status],
      statusLabel: { OPEN: "Chờ xử lý", READ: "Đang xử lý", RESOLVED: "Đã xử lý" }[item.status],
      color: ({ OPEN: "orange", READ: "blue", RESOLVED: "green" } as const)[item.status],
      createdAt: item.createdAt, response: item.adminResponse, respondedAt: item.respondedAt,
      responder: item.responderName, referred: item.reviewerReferred })),
  ].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const completed = cases.filter(item => item.phase === "DONE").length;
  const filtered = cases.filter(item => (category === "ALL" || item.category === category)
    && (phase === "ALL" || item.phase === phase)
    && matchesSearch(`${item.code} ${item.subject}`, query));
  const pages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE)), currentPage = Math.min(page, pages);
  const selected = cases.find(item => item.key === selectedKey);
  const changeCategory = (value: Category) => { setCategory(value); setPage(1); };
  const resetFilters = () => { setQuery(""); setPhase("ALL"); setCategory("ALL"); setPage(1); };
  const filtering = Boolean(query.trim()) || phase !== "ALL" || category !== "ALL";
  const submit = async (event: FormEvent) => {
    event.preventDefault(); if (lock.current || !subject.trim() || !content.trim()) return;
    lock.current = true; setBusy(true); setFormError(""); setNotice("");
    try {
      if (suspended) {
        const item = await createAppeal({ reason: subject.trim(), content: content.trim() }, files, setUploadProgress); setAppeals(current => [item, ...current.filter(value => value.id !== item.id)]);
      } else {
        const item = await submitSupportRequest(kind, subject.trim(), content.trim()); setItems(current => [item, ...current.filter(value => value.id !== item.id)]);
      }
      setSubject(""); setContent(""); setFiles([]); setCreateOpen(false); resetFilters();
      setNotice("Đã gửi yêu cầu. Bạn có thể theo dõi trạng thái và phản hồi trong danh sách bên dưới.");
    } catch (err) { setFormError(appealErrorMessage(err, "Không thể gửi yêu cầu. Vui lòng thử lại.")); }
    finally { lock.current = false; setBusy(false); }
  };
  // the page keeps its menu then: a locked account signs out from it
  const failed = failedLoads(supportResource, appealsResource);
  const unknown = loading || failed.length > 0;
  const renderCases = () => {
    if (failed.length) return <LoadFailed parts={failed} />;
    if (loading) return <div style={{ padding: "0 20px" }}><ShimmerRows rows={4} rowHeight={72} label="Đang tải yêu cầu…" /></div>;
    if (filtered.length === 0) return <div className={s.empty}><LearningIcon name="file" /><h3>{cases.length ? "Không tìm thấy yêu cầu phù hợp" : "Bạn chưa có yêu cầu nào"}</h3><p>{cases.length ? "Thử thay đổi từ khóa hoặc trạng thái tìm kiếm." : "Các yêu cầu đã gửi và kết quả xử lý sẽ hiển thị tại đây."}</p></div>;
    return <ul className={s.rows}>{filtered.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE).map(item => <CaseRow key={item.key} item={item} onOpen={setSelectedKey} />)}</ul>;
  };
  const renderCategory = () => {
    if (category === "ACCOUNT") return "Khiếu nại tài khoản";
    if (category === "SUPPORT") return "Hỗ trợ & góp ý";
    return "Danh sách yêu cầu";
  };
  const renderInternalAdmin = () => {
    if (internalAdmin) return "Tài khoản đã bị tạm khóa. Vui lòng liên hệ quản trị viên hệ thống để được mở lại; không gửi yêu cầu trong ứng dụng.";
    if (pendingAppeal) return "Bạn đã có đơn khiếu nại tài khoản đang chờ xử lý. Vui lòng theo dõi kết quả bên dưới.";
    return "";
  };
  const renderNavigation = () => (
    <nav className={s.navigation}>
      {!suspended && <Link to="/profile"><LearningIcon name="users" />Thông tin tài khoản<LearningIcon name="chevronRight" /></Link>}
      <button type="button" aria-current={category === "ALL" ? "page" : undefined} onClick={() => changeCategory("ALL")}><LearningIcon name="file" />Tất cả yêu cầu<span>{unknown ? "—" : cases.length}</span></button>
      <button type="button" aria-current={category === "ACCOUNT" ? "page" : undefined} onClick={() => changeCategory("ACCOUNT")}><LearningIcon name="shield" />Khiếu nại tài khoản<span>{unknown ? "—" : appeals.length}</span></button>
      <button type="button" aria-current={category === "SUPPORT" ? "page" : undefined} onClick={() => changeCategory("SUPPORT")}><LearningIcon name="message" />Hỗ trợ & góp ý<span>{unknown ? "—" : items.length}</span></button>
      <button type="button" className={s.logout} onClick={logout}><ExitIcon />Đăng xuất</button>
    </nav>
  );

  return <main className={s.page}>
    {!suspended && <BackHome user={user} />}
    <aside className={s.sidebar} aria-label="Thông tin và danh mục yêu cầu">
      <div className={s.identity}><span className={s.avatar}>{user?.avatarUrl ? <img src={user.avatarUrl} alt="" /> : initialsOf(user?.fullName ?? "") || "U"}</span><strong>{user?.fullName}</strong><span>{getRoleLabel(user?.role ?? "")}</span><small>{user?.email}</small></div>
      <div className={s.stats} aria-label="Thống kê yêu cầu" data-skeleton={loading || undefined}><div><strong className={s.completed}>{unknown ? "—" : completed}</strong><span>Đã hoàn tất</span></div><div><strong className={s.pending}>{unknown ? "—" : cases.length - completed}</strong><span>Chưa hoàn tất</span></div></div>
      {renderNavigation()}
    </aside>
    <div className={s.main}>
      <header className={s.heading}>
        <div><h1>Hỗ trợ & khiếu nại</h1><p>Gửi yêu cầu và theo dõi phản hồi từ bộ phận hỗ trợ.</p></div>
        <div className={s.actions}><RefreshButton onClick={() => void load()} disabled={loading} />{!internalAdmin && <Button size="2" disabled={loading || (suspended && pendingAppeal)} onClick={() => { setFormError(""); setCreateOpen(true); }}><PlusIcon />{suspended ? "Gửi khiếu nại" : "Gửi yêu cầu"}</Button>}</div>
      </header>
      {suspended && renderInternalAdmin() && <p className={s.info}>{renderInternalAdmin()}</p>}
      {error && !failed.length && <p className={s.error} role="alert">{error}</p>}<NoticeToast message={notice} onDismiss={() => setNotice("")} />
      <section className={s.panel} aria-label="Danh sách yêu cầu" aria-busy={loading}>
        <div className={s.panelHead}><h2>{renderCategory()}</h2><span aria-live="polite">{loading ? <ShimmerText width="5em" /> : !failed.length && `${filtered.length} yêu cầu`}</span></div>
        <div className={s.filters}>
          <TextField.Root size="2" type="search" maxLength={160} aria-label="Tìm theo tiêu đề hoặc mã" value={query} onChange={e => { setQuery(e.target.value); setPage(1); }} placeholder="Tìm theo tiêu đề hoặc mã…"><TextField.Slot><MagnifyingGlassIcon /></TextField.Slot></TextField.Root>
          <Select.Root size="2" value={phase} onValueChange={value => { setPhase(value as Phase); setPage(1); }}><Select.Trigger aria-label="Trạng thái yêu cầu" /><Select.Content position="popper"><Select.Item value="ALL">Tất cả trạng thái</Select.Item><Select.Item value="WAITING">Chờ xử lý</Select.Item><Select.Item value="PROCESSING">Đang xử lý</Select.Item><Select.Item value="DONE">Đã hoàn tất</Select.Item></Select.Content></Select.Root>
          {filtering && <Button type="button" variant="ghost" color="gray" onClick={resetFilters}>Xóa bộ lọc</Button>}
        </div>
        {renderCases()}
        {!loading && filtered.length > PAGE_SIZE && <div className={s.pagination}><span>{(currentPage - 1) * PAGE_SIZE + 1}–{Math.min(currentPage * PAGE_SIZE, filtered.length)} / {filtered.length}</span><div><Button size="1" variant="soft" disabled={currentPage <= 1} onClick={() => setPage(currentPage - 1)}>Trước</Button><span>Trang {currentPage}/{pages}</span><Button size="1" variant="soft" disabled={currentPage >= pages} onClick={() => setPage(currentPage + 1)}>Sau</Button></div></div>}
      </section>
    </div>
    <Dialog.Root open={!!selected} onOpenChange={open => { if (!open) setSelectedKey(""); }}><Dialog.Content maxWidth="900px" className={s.dialog}>
      <div className={s.dialogHeader}><div><Dialog.Title className={s.dialogTitle}>Chi tiết yêu cầu</Dialog.Title><Dialog.Description className={s.dialogDescription}>{selected?.code} · {selected?.typeLabel}</Dialog.Description></div><Dialog.Close><IconButton variant="ghost" color="gray" aria-label="Đóng chi tiết"><Cross2Icon /></IconButton></Dialog.Close></div>
      <section className={s.dialogBody} aria-label="Nội dung chi tiết yêu cầu">
        <h3 className={s.detailSubject}>{selected?.subject}</h3>
        <dl className={s.detailMeta}><div><dt>Thời gian gửi</dt><dd>{selected && timestamp(selected.createdAt)}</dd></div><div><dt>Trạng thái</dt><dd>{selected && <Badge color={selected.color}>{selected.statusLabel}</Badge>}</dd></div></dl>
        <section className={s.detailSection}><h3>Nội dung yêu cầu</h3><p>{selected?.content}</p></section>
        {selected?.category === "ACCOUNT" && <AppealEvidenceGallery key={selected.key} appealId={selected.key.slice("account:".length)} />}
        {selected?.referred && <p className={s.info}>Người kiểm duyệt tiếp nhận trực tiếp báo lỗi mô phỏng để kiểm tra chuyên môn.</p>}
        <section className={`${s.detailSection} ${s.reply}`}><h3>Phản hồi từ bộ phận hỗ trợ</h3>{selected?.response ? <><div className={s.replyMeta}>{selected.responder && <strong>{selected.responder}</strong>}{selected.respondedAt && <time dateTime={selected.respondedAt}>{timestamp(selected.respondedAt)}</time>}</div><p>{selected.response}</p></> : <p>Yêu cầu đang chờ phản hồi. Bạn có thể quay lại trang này để theo dõi kết quả xử lý.</p>}</section>
      </section>
      <div className={s.dialogFooter}><Dialog.Close><Button variant="outline" color="gray">Đóng</Button></Dialog.Close></div>
    </Dialog.Content></Dialog.Root>
    <Dialog.Root open={createOpen} onOpenChange={open => { if (!lock.current) setCreateOpen(open); }}><Dialog.Content maxWidth="700px" className={s.dialog} onInteractOutside={event => event.preventDefault()}>
      <div className={s.dialogHeader}><div><Dialog.Title className={s.dialogTitle}>{suspended ? "Gửi khiếu nại tài khoản" : "Gửi yêu cầu hỗ trợ"}</Dialog.Title><Dialog.Description className={s.dialogDescription}>Nhập thông tin để bộ phận phụ trách tiếp nhận và phản hồi.</Dialog.Description></div><Dialog.Close><IconButton disabled={busy} variant="ghost" color="gray" aria-label="Đóng form gửi yêu cầu"><Cross2Icon /></IconButton></Dialog.Close></div>
      <form onSubmit={submit} className={s.dialogForm}><div className={s.dialogBody}>
        {formError && <p className={s.error} role="alert">{formError}</p>}
        {!suspended && <label className={s.formField}>Loại yêu cầu<Select.Root size="3" value={kind} onValueChange={value => setKind(value as "MESSAGE" | "FEEDBACK")} disabled={busy}><Select.Trigger /><Select.Content position="popper"><Select.Item value="MESSAGE">Hỗ trợ sử dụng, gói dịch vụ, thanh toán</Select.Item><Select.Item value="FEEDBACK">Góp ý / phản hồi</Select.Item></Select.Content></Select.Root></label>}
        <label className={s.formField}>Tiêu đề<TextField.Root size="3" required maxLength={suspended ? 200 : 180} value={subject} disabled={busy} onChange={e => setSubject(e.target.value)} placeholder="Tóm tắt vấn đề cần hỗ trợ" /></label>
        <label className={s.formField}>Nội dung<TextArea size="3" required rows={7} maxLength={10000} value={content} disabled={busy} onChange={e => setContent(e.target.value)} placeholder="Mô tả vấn đề, thời điểm xảy ra và thông tin cần kiểm tra…" /></label><span className={s.characterCount}>{content.length.toLocaleString("vi-VN")} / 10.000 ký tự</span>
        {suspended && <AppealEvidencePicker files={files} onChange={setFiles} disabled={busy} />}
        {suspended && busy && <p aria-live="polite" aria-atomic="true">{uploadProgress}</p>}
      </div><div className={s.dialogFooter}><Dialog.Close><Button type="button" variant="outline" color="gray" disabled={busy}>Hủy</Button></Dialog.Close><Button type="submit" loading={busy} disabled={busy || !subject.trim() || !content.trim()}>Gửi yêu cầu</Button></div></form>
    </Dialog.Content></Dialog.Root>
  </main>;
}
