import DateField from "../../../shared/ui/DateField";
import { failedLoads } from "../../../shared/hooks/failedLoad";
import LoadFailed from "../../../shared/ui/LoadFailed";
import { ShimmerText } from "../../../shared/ui/Shimmer";
import PageArt from "../../../shared/ui/PageArt";
import Figures from "../../../shared/ui/Figures";
import { useResource } from "../../../shared/hooks/operationsData";
import { AppealEvidenceGallery } from "../../account/components/AppealEvidence";
import { useDebouncedValue } from "../../../shared/hooks/useDebouncedValue";
import { useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Avatar, Badge, Button, Dialog, Flex, Select, TextArea, TextField } from "@radix-ui/themes";
import { resolveAppeal, type Appeal } from "../../account/api/appealApi";
import { updateSupportItem, type SupportItem } from "../api/supportApi";
import { apiMessage } from "../../../shared/lib/apiError";
import { TableLoadingSkeleton } from "../../../shared/ui/LoadingSkeleton";
import { initialsOf } from "../../../shared/lib/personName";
import modal from "../../../shared/ui/ModalScroll.module.css";
import "../styles/support-pages.css";
import RefreshButton from "../../../shared/ui/RefreshButton";
import filters from "../styles/SupportFilters.module.css";
import styles from "../styles/SchoolUnlockRequests.module.css";
import detail from "./SupportDetail.module.css";
import ms from "./ManagerSupport.module.css";
import { UnlockStatistics, UnlockMonthlyChart, type SchoolAppealStatistics } from "../components/SchoolUnlockAnalytics";
import { MagnifyingGlassIcon, ArrowRightIcon } from "@radix-ui/react-icons";
import { NoticeToast } from "../../../shared/ui/NoticeToast";
import { dayText, dayTimeText } from "../../../shared/lib/dateText";

const KINDS = { COMPLAINT: "Báo lỗi mô phỏng", MESSAGE: "Yêu cầu hỗ trợ", FEEDBACK: "Góp ý", ACCOUNT: "Yêu cầu mở khóa" };
const STATUS: Record<string, string> = { OPEN: "Chờ xử lý", READ: "Đang xử lý", RESOLVED: "Đã hoàn tất", PENDING: "Chờ xử lý", APPROVED: "Đã duyệt mở khóa", REJECTED: "Đã từ chối" };
type Entry = {
  key: string;
  id: string;
  kind: keyof typeof KINDS;
  subject: string;
  content: string;
  sender: string;
  email: string;
  createdAt: string;
  completedAt?: string | null;
  status: string;
  response?: string | null;
  support?: SupportItem;
  appeal?: Appeal;
};
type Handler = "ALL" | "MANAGER" | "SCHOOL" | "REVIEWER";
type InboxPayload = { support: SupportItem[]; appeals: Appeal[]; totalElements: number; totalPages: number; page: number };

function toEntries(payload?: InboxPayload): Entry[] {
  const items = payload?.support ?? [];
  const appeals = payload?.appeals ?? [];
  return [
    ...items.map(item => ({
      key: `support:${item.id}`,
      id: item.id,
      kind: item.kind,
      subject: item.subject,
      content: item.content,
      sender: item.senderName,
      email: item.senderEmail,
      createdAt: item.createdAt,
      completedAt: item.respondedAt ?? null,
      status: item.status,
      response: item.adminResponse,
      support: item,
    })),
    ...appeals.map(item => ({
      key: `account:${item.id}`,
      id: item.id,
      kind: "ACCOUNT" as const,
      subject: item.reason,
      content: item.content,
      sender: item.userName,
      email: item.userEmail,
      createdAt: item.createdAt,
      completedAt: item.resolvedAt ?? null,
      status: item.status,
      response: item.resolutionNote,
      appeal: item,
    })),
  ].sort((a, b) => b.createdAt.localeCompare(a.createdAt) || b.id.localeCompare(a.id));
}

function ownerOf(item: Entry): { label: string; group: "MANAGER" | "SCHOOL" | "REVIEWER" } {
  if (item.kind === "COMPLAINT") return { label: "Kiểm duyệt xử lý", group: "REVIEWER" };
  if (item.appeal) {
    return item.appeal.authority === "SCHOOL"
      ? { label: "Nhà trường xử lý", group: "SCHOOL" }
      : { label: "Cấp hệ thống", group: "MANAGER" };
  }
  return { label: "Vận hành quản lý", group: "MANAGER" };
}

function isDoneStatus(status: string): boolean {
  return ["RESOLVED", "APPROVED", "REJECTED"].includes(status);
}


function FilterIcon() {
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M3 5h18M6 12h12M10 19h4" />
    </svg>
  );
}

function StatusPillIcon({ status }: Readonly<{ status: string }>) {
  if (status === "REJECTED") {
    return (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <circle cx="12" cy="12" r="9" />
        <path d="m9.2 9.2 5.6 5.6M14.8 9.2l-5.6 5.6" />
      </svg>
    );
  }
  if (isDoneStatus(status)) {
    return (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <circle cx="12" cy="12" r="9" />
        <path d="m8.4 12.4 2.5 2.5 4.9-5.3" />
      </svg>
    );
  }
  if (status === "READ") {
    return (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <circle cx="12" cy="12" r="9" />
        <path d="M12 7.5V12l3 2" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M10.3 4.1 2.6 17.6A2 2 0 0 0 4.3 20.6h15.4a2 2 0 0 0 1.7-3L13.7 4.1a2 2 0 0 0-3.4 0z" />
      <path d="M12 9.5v4M12 17h.01" />
    </svg>
  );
}


function formatAvgResponse(hours: number | null): string {
  if (hours == null) return "—";
  if (hours < 1) return "< 1 giờ";
  if (hours < 24) return `${Math.round(hours)} giờ`;
  return `${(hours / 24).toLocaleString("vi-VN", { maximumFractionDigits: 1 })} ngày`;
}

export default function SupportInbox({ schoolOnly = false }: Readonly<{ schoolOnly?: boolean }>) {
  const [params] = useSearchParams();
  const [kind, setKind] = useState(schoolOnly ? "ACCOUNT" : params.get("kind") ?? "ALL");
  const [status, setStatus] = useState("ALL");
  const [handler, setHandler] = useState<Handler>("ALL");
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [showFilters, setShowFilters] = useState(false);
  const invalidDates = Boolean(from && to && from > to);
  // a school inbox is always account requests of its own school, so kind and handler are not filters there
  const scopeFilters = schoolOnly ? [] : [kind !== "ALL", handler !== "ALL"];
  const activeFilterCount = [...scopeFilters, status !== "ALL", Boolean(from), Boolean(to)]
    .filter(Boolean).length;
  const hasFilters = Boolean(query || activeFilterCount > 0);
  const filtersHighlighted = showFilters || activeFilterCount > 0;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [selectedKey, setSelectedKey] = useState("");
  const [response, setResponse] = useState("");
  const lock = useRef(false);
  const tableRef = useRef<HTMLDivElement>(null);
  const resetPage = () => { setPage(1); tableRef.current?.scrollTo({ top: 0 }); };
  const search = useDebouncedValue(query);
  const inboxParams = new URLSearchParams({ page: String(page - 1), size: String(pageSize), kind: schoolOnly ? "ACCOUNT" : kind, handler, status, query: search });
  if (from) inboxParams.set("from", from);
  if (to) inboxParams.set("to", to);

  const resource = useResource<InboxPayload>("/support/inbox?" + inboxParams, !invalidDates);
  const overviewResource = useResource<InboxPayload>("/support/inbox?page=0&size=100&kind=ALL&handler=ALL&status=ALL", !schoolOnly);
  const statistics = useResource<SchoolAppealStatistics>("/support/inbox/school-statistics", schoolOnly);

  const loading = !invalidDates && resource.loading && resource.data === undefined;
  const load = () => {
    void resource.refresh();
    if (schoolOnly) void statistics.refresh();
    else void overviewResource.refresh();
  };

  const total = resource.data?.totalElements ?? 0;
  const entries = toEntries(resource.data);
  const selected = entries.find(item => item.key === selectedKey);
  const canProcessItem = (item: Entry) => (item.appeal ? item.appeal.canResolve === true : item.kind !== "COMPLAINT");
  const canProcess = !!selected && canProcessItem(selected);
  const done = (item: Entry) => isDoneStatus(item.status);
  const statusColor = (item: Entry) => {
    if (item.status === "REJECTED") return "red";
    return done(item) ? "green" : "orange";
  };
  const filtered = entries;
  const pages = Math.max(1, resource.data?.totalPages ?? 1);
  const currentPage = resource.data ? resource.data.page + 1 : page;

  // Manager overview analytics derived from latest 100 unfiltered items
  const overviewKnown = overviewResource.data !== undefined;
  const overviewEntries = toEntries(overviewResource.data);
  const nowMs = Date.now();
  const dayMs = 86_400_000;
  const last30 = overviewEntries.filter(item => nowMs - Date.parse(item.createdAt) <= 30 * dayMs);

  const pendingEntries = overviewEntries.filter(item => item.status === "OPEN" || item.status === "PENDING");
  const pendingManager = pendingEntries.filter(item => ownerOf(item).group === "MANAGER").length;
  const inProgressEntries = overviewEntries.filter(item => item.status === "READ");

  const completedEntries = overviewEntries.filter(item => isDoneStatus(item.status));
  const completedThisWeek = completedEntries.filter(item => nowMs - Date.parse(item.completedAt || item.createdAt) <= 7 * dayMs);
  const completedPrevWeek = completedEntries.filter(item => {
    const age = nowMs - Date.parse(item.completedAt || item.createdAt);
    return age > 7 * dayMs && age <= 14 * dayMs;
  });
  const weekDelta = completedThisWeek.length - completedPrevWeek.length;


  const responseHours = completedEntries
    .map(item => {
      if (!item.completedAt) return null;
      const diff = (Date.parse(item.completedAt) - Date.parse(item.createdAt)) / 3_600_000;
      return Number.isFinite(diff) && diff >= 0 ? diff : null;
    })
    .filter((v): v is number => v !== null);
  const avgHours = responseHours.length > 0 ? responseHours.reduce((a, b) => a + b, 0) / responseHours.length : null;

  const kindBreakdown = ([
    { key: "MESSAGE", label: KINDS.MESSAGE },
    { key: "ACCOUNT", label: KINDS.ACCOUNT },
    { key: "FEEDBACK", label: KINDS.FEEDBACK },
    { key: "COMPLAINT", label: KINDS.COMPLAINT },
  ] as const)
    .map(row => ({ ...row, count: last30.filter(item => item.kind === row.key).length }))
    .sort((a, b) => b.count - a.count);
  const maxKindCount = Math.max(1, ...kindBreakdown.map(row => row.count));

  const manager30 = last30.filter(item => ownerOf(item).group === "MANAGER").length;
  const school30 = last30.filter(item => ownerOf(item).group === "SCHOOL").length;
  const reviewer30 = last30.filter(item => ownerOf(item).group === "REVIEWER").length;
  const total30 = last30.length;

  const act = async (action: "READ" | "RESOLVED" | "APPROVED" | "REJECTED") => {
    if (!selected || !canProcess || lock.current) return;
    lock.current = true;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      if (selected.appeal && (action === "APPROVED" || action === "REJECTED")) {
        await resolveAppeal(selected.id, { status: action, resolutionNote: response.trim() });
        load();
      } else if (selected.support && ["READ", "RESOLVED"].includes(action)) {
        await updateSupportItem(selected.support, action as "READ" | "RESOLVED", response.trim());
        load();
      }
      setNotice(action === "READ" ? "Đã chuyển yêu cầu sang đang xử lý." : "Đã lưu kết quả và gửi phản hồi cho người gửi.");
      globalThis.dispatchEvent(new Event("physlive:support-updated"));
      setSelectedKey("");
    } catch (err) {
      setError(apiMessage(err, "Không thể cập nhật yêu cầu."));
    } finally {
      lock.current = false;
      setBusy(false);
    }
  };

  const openItem = (item: Entry) => {
    setSelectedKey(item.key);
    setResponse(item.response ?? "");
    setError("");
  };

  const clearFilters = () => {
    setQuery("");
    setStatus("ALL");
    setFrom("");
    setTo("");
    setHandler("ALL");
    setKind(schoolOnly ? "ACCOUNT" : "ALL");
    resetPage();
  };

  const readOnlyReason = (selected: Entry) => {
    if (selected.kind === "COMPLAINT") return "Người kiểm duyệt tiếp nhận và xử lý trực tiếp báo lỗi mô phỏng.";
    if (selected.appeal?.authority === "SCHOOL") return "Nhà trường chịu trách nhiệm xem xét quyết định khóa này.";
    return "Yêu cầu không thuộc quyền xử lý hoặc quyết định khóa đã thay đổi.";
  };
  const renderDetailDialog = () => (
    <Dialog.Root open={!!selected} onOpenChange={open => { if (!open && !lock.current) setSelectedKey(""); }}>
      <Dialog.Content maxWidth="700px" className={modal.dialog}>
        <div className={modal.body}>
          <Dialog.Title mb="3">{selected?.subject}</Dialog.Title>
          {selected && <div className={detail.from}>
            <Avatar size="3" radius="full" color="blue" fallback={initialsOf(selected.sender) || "?"} />
            <div><strong>{selected.sender}</strong><Dialog.Description size="2" color="gray">{selected.email}</Dialog.Description></div>
            <div className={detail.state}><Badge size="2" color={statusColor(selected)}>{STATUS[selected.status] ?? selected.status}</Badge><small>{KINDS[selected.kind]} · {dayTimeText(selected.createdAt)}</small></div>
          </div>}
          <p className={"support-body " + detail.message}>{selected?.content}</p>
          {selected?.response && <div className={detail.reply}><strong>{selected.support?.responderName || "Phản hồi"}{selected.completedAt && <small>{dayTimeText(selected.completedAt)}</small>}</strong><p className="support-body">{selected.response}</p></div>}
          {selected && !canProcess && <p className={detail.readOnly}>{readOnlyReason(selected)}</p>}
          {selected?.appeal && <AppealEvidenceGallery key={selected.appeal.id} appealId={selected.appeal.id} />}
          {error && <p role="alert" className="admin-error-banner">{error}</p>}
          {selected?.support && canProcess && done(selected) && <p className={detail.readOnly}>Yêu cầu đã hoàn tất. Người gửi có thể gửi yêu cầu mới nếu cần.</p>}
          {selected && canProcess && !done(selected) && <label className="support-field">Phản hồi / lý do xử lý<TextArea rows={4} maxLength={10000} disabled={busy} value={response} onChange={e => setResponse(e.target.value)} /></label>}
          <Flex justify="end" gap="3" wrap="wrap">
            <Button variant="soft" color="gray" disabled={busy} onClick={() => setSelectedKey("")}>Đóng</Button>
            {selected?.appeal && canProcess && selected.status === "PENDING" && <>
              <Button variant="outline" color="red" disabled={busy || !response.trim()} onClick={() => void act("REJECTED")}>Từ chối</Button>
              <Button loading={busy} disabled={busy || !response.trim()} onClick={() => void act("APPROVED")}>Duyệt & mở khóa</Button>
            </>}
            {selected?.support && canProcess && !done(selected) && <>
              <Button variant="soft" disabled={busy} onClick={() => void act("READ")}>Lưu, tiếp tục xử lý</Button>
              <Button loading={busy} disabled={busy || !response.trim()} onClick={() => void act("RESOLVED")}>Phản hồi & hoàn tất</Button>
            </>}
          </Flex>
        </div>
      </Dialog.Content>
    </Dialog.Root>
  );

  const renderSchoolInbox = () => (
    <main className={`support-page support-page--manager ${styles.page}`}>
      <RefreshButton onClick={load} disabled={loading || busy || invalidDates} />
      <header className={styles.heading}><h1>Yêu cầu mở khóa</h1><PageArt name="unlock" /></header>

      <NoticeToast message={notice} onDismiss={() => setNotice("")} />
      {(error || resource.error) && !selected && <p role="alert" className="admin-error-banner">{error || resource.error}</p>}
      <UnlockStatistics data={statistics.data ?? undefined} loading={statistics.loading} />
      {statistics.error && <div role="alert" className="admin-error-banner">Không thể tải thống kê yêu cầu.<Button variant="soft" onClick={() => void statistics.refresh()}>Thử lại</Button></div>}

      <div className={styles.inboxLayout}>
        <section className={`support-panel ${styles.panel}`}>
          <fieldset className={filters.filters} data-ui="group" aria-label="Bộ lọc yêu cầu">
            <label className={filters.field + " " + filters.search}>Tìm kiếm<TextField.Root type="search" maxLength={160} aria-label="Tìm yêu cầu" placeholder="Tìm tên, email, tiêu đề…" value={query} onChange={e => { setQuery(e.target.value); resetPage(); }}><TextField.Slot><MagnifyingGlassIcon /></TextField.Slot></TextField.Root></label>
            <label className={filters.field}>Trạng thái<Select.Root value={status} onValueChange={value => { setStatus(value); resetPage(); }}><Select.Trigger aria-label="Trạng thái" /><Select.Content><Select.Item value="ALL">Tất cả trạng thái</Select.Item><Select.Item value="TODO">Chưa hoàn tất</Select.Item><Select.Item value="DONE">Đã hoàn tất</Select.Item></Select.Content></Select.Root></label>
            <label className={filters.field}>Từ ngày<DateField aria-label="Yêu cầu từ ngày" value={from} max={to || undefined} onChange={value => { setFrom(value); resetPage(); }} /></label>
            <label className={filters.field}>Đến ngày<DateField aria-label="Yêu cầu đến ngày" value={to} min={from || undefined} onChange={value => { setTo(value); resetPage(); }} /></label>
            <Button variant="outline" disabled={!hasFilters} onClick={clearFilters}>Xóa bộ lọc</Button>
          </fieldset>
          {invalidDates && <p role="alert" className="admin-error-banner">Ngày bắt đầu phải trước hoặc bằng ngày kết thúc.</p>}
          {loading ? <TableLoadingSkeleton headers={["Người gửi", "Tiêu đề", "Trạng thái", "Ngày gửi", "Thao tác"]} rows={pageSize} widths={[25.7, 22.6, 20.2, 14.7, 16.8]} head={47} headSize={12} tinted pad={14} rowHeight={78} phone={{ width: 640, rowHeight: 92, widths: [22.1, 18.7, 23.2, 16.8, 19.2] }} /> : (
            <section ref={tableRef} className="support-scroll" tabIndex={0} /* NOSONAR: scrollable list region must be reachable by keyboard to scroll it */ aria-label="Danh sách yêu cầu có thể cuộn">
              <table className="support-table">
                <thead><tr><th>Người gửi</th><th>Tiêu đề</th><th>Trạng thái</th><th>Ngày gửi</th><th>Thao tác</th></tr></thead>
                <tbody>
                  {filtered.map(item => (
                    <tr key={item.key}>
                      <td><div className={styles.sender}><div><span>{item.sender}</span><small>{item.email}</small></div></div></td>
                      <td><span className={styles.subject} title={item.subject}>{item.subject}</span></td>
                      <td><Badge color={statusColor(item)}>{STATUS[item.status]}</Badge>{item.appeal && <small>{item.appeal.authority === "SCHOOL" ? "Nhà trường xử lý" : "Cấp hệ thống"}</small>}</td>
                      <td>{dayTimeText(item.createdAt)}</td>
                      <td><Button size="1" variant="soft" className={styles.viewButton} onClick={() => openItem(item)}>Xem đơn<ArrowRightIcon /></Button></td>
                    </tr>
                  ))}
                  {total === 0 && <tr><td colSpan={5}><div className={styles.empty}><strong>Không có yêu cầu phù hợp</strong><span>{hasFilters ? "Thử thay đổi từ khóa hoặc xóa bộ lọc." : "Yêu cầu mở khóa của giáo viên và học sinh sẽ hiển thị tại đây."}</span></div></td></tr>}
                </tbody>
              </table>
            </section>
          )}
          <Flex justify="between" align="center" mt="4" gap="3" wrap="wrap">
            <span>{total} yêu cầu</span>
            <Flex align="center" gap="3" wrap="wrap">
              <label className={filters.pageSize}>Số dòng/trang<Select.Root value={String(pageSize)} onValueChange={value => { setPageSize(Number(value)); resetPage(); }}><Select.Trigger aria-label="Số yêu cầu mỗi trang" /><Select.Content>{[10, 25, 50].map(value => <Select.Item key={value} value={String(value)}>{value}</Select.Item>)}</Select.Content></Select.Root></label>
              <Button size="1" variant="soft" disabled={currentPage <= 1} onClick={() => { setPage(currentPage - 1); tableRef.current?.scrollTo({ top: 0 }); }}>Trước</Button>
              <span>Trang {currentPage}/{pages}</span>
              <Button size="1" variant="soft" disabled={currentPage >= pages} onClick={() => { setPage(currentPage + 1); tableRef.current?.scrollTo({ top: 0 }); }}>Sau</Button>
            </Flex>
          </Flex>
        </section>
        <UnlockMonthlyChart data={statistics.data ?? undefined} loading={statistics.loading} />
      </div>
      {renderDetailDialog()}
    </main>
  );

  const failed = failedLoads(resource, ...(schoolOnly ? [statistics] : [overviewResource]));
  if (failed.length) return <main className={"admin-content " + ms.page}><LoadFailed title={schoolOnly ? "Yêu cầu mở khóa" : "Yêu cầu hỗ trợ"} parts={failed} /></main>;
  if (schoolOnly) return renderSchoolInbox();

  const pickWeekDelta = () => {
    if (weekDelta >= 0) return "+";
    return "";
  };
  const renderHandlerFlow = () => (
    <section className={ms.card}>
      <div className={ms.panelHead}>
        <h2>Ai xử lý</h2>
        <span>30 ngày qua</span>
      </div>
      <div className={ms.panelBody}>
        <svg /* NOSONAR: inline chart drawn from data, an <img> cannot hold it */
          className={ms.flowSvg}
          viewBox="0 0 270 200"
          role="img"
          aria-label={`${total30} yêu cầu trong 30 ngày được chuyển: vận hành ${manager30}, nhà trường ${school30}, kiểm duyệt ${reviewer30}`}
        >
          <rect x="2" y="78" width="90" height="44" rx="10" fill="var(--gray-3)" stroke="var(--gray-5)" />
          <text x="47" y="97" textAnchor="middle" fontSize="12" fontWeight="600" fill="var(--gray-12)">Yêu cầu</text>
          <text x="47" y="112" textAnchor="middle" fontSize="11" fill="var(--gray-10)">{overviewKnown ? total30.toLocaleString("vi-VN") : "—"} yêu cầu</text>

          <path className={ms.flowLine} d="M92 100C132 100 122 30 162 30" stroke="var(--teal-9)" strokeWidth={manager30 > 0 ? 3.5 : 2} />
          <rect x="162" y="8" width="106" height="44" rx="10" fill="var(--color-panel-solid)" stroke="var(--gray-5)" />
          <text x="174" y="27" fontSize="12" fontWeight="600" fill="var(--gray-12)">Vận hành</text>
          <text x="174" y="42" fontSize="11" fill="var(--gray-10)">{overviewKnown ? manager30.toLocaleString("vi-VN") : "—"} yêu cầu</text>

          <path className={ms.flowLine} d="M92 100C132 100 122 100 162 100" stroke="var(--blue-9)" strokeWidth={school30 > 0 ? 2.5 : 1.8} />
          <rect x="162" y="78" width="106" height="44" rx="10" fill="var(--color-panel-solid)" stroke="var(--gray-5)" />
          <text x="174" y="97" fontSize="12" fontWeight="600" fill="var(--gray-12)">Nhà trường</text>
          <text x="174" y="112" fontSize="11" fill="var(--gray-10)">{overviewKnown ? school30.toLocaleString("vi-VN") : "—"} yêu cầu</text>

          <path className={ms.flowLine} d="M92 100C132 100 122 170 162 170" stroke="var(--crimson-9)" strokeWidth={reviewer30 > 0 ? 2.5 : 1.8} />
          <rect x="162" y="148" width="106" height="44" rx="10" fill="var(--color-panel-solid)" stroke="var(--gray-5)" />
          <text x="174" y="167" fontSize="12" fontWeight="600" fill="var(--gray-12)">Kiểm duyệt</text>
          <text x="174" y="182" fontSize="11" fill="var(--gray-10)">{overviewKnown ? reviewer30.toLocaleString("vi-VN") : "—"} yêu cầu</text>
        </svg>
        <p className={ms.flowHint}>Báo lỗi mô phỏng đi thẳng tới kiểm duyệt; khóa tài khoản trong trường do nhà trường quyết.</p>
      </div>
    </section>
  );

  const renderStats = () => (
    <Figures label="Chỉ số yêu cầu hỗ trợ" loading={overviewResource.loading} items={[
      { art: "wait", label: "Chờ xử lý", value: overviewKnown ? pendingEntries.length : null, note: pendingEntries.length ? `${pendingManager.toLocaleString("vi-VN")} do vận hành phụ trách` : undefined, attention: pendingManager > 0 },
      { art: "work", label: "Đang xử lý", value: overviewKnown ? inProgressEntries.length : null },
      { art: "done", label: "Hoàn tất tuần này", value: overviewKnown ? completedThisWeek.length : null, note: weekDelta ? `${pickWeekDelta()}${weekDelta.toLocaleString("vi-VN")} so với tuần trước` : undefined },
      { art: "time", label: "Phản hồi trung bình", value: overviewKnown ? formatAvgResponse(avgHours) : null },
    ]} />
  );

  return (
    <main className={`admin-content ${ms.page}`}>
      <RefreshButton onClick={load} disabled={resource.refreshing || busy || invalidDates} />

      <header className={ms.heading}>
        <div className={ms.headingText}>
          <h1>Yêu cầu hỗ trợ</h1>
        </div>
      <PageArt name="support" /></header>

      <NoticeToast message={notice} onDismiss={() => setNotice("")} />
      {(error || resource.error) && !selected && <p role="alert" className="admin-error-banner">{error || resource.error}</p>}

      {renderStats()}

      <div className={ms.split}>
        <section className={ms.card} aria-label="Danh sách yêu cầu">
          <div className={ms.toolbar} aria-label="Bộ lọc yêu cầu">
            <TextField.Root
              type="search" maxLength={160}
              size="3"
              className={ms.searchField}
              aria-label="Tìm kiếm"
              placeholder="Tìm tên, email, tiêu đề…"
              value={query}
              onChange={e => { setQuery(e.target.value); resetPage(); }}
            >
              <TextField.Slot><MagnifyingGlassIcon /></TextField.Slot>
            </TextField.Root>
            <Button
              type="button"
              size="2"
              variant={filtersHighlighted ? "soft" : "surface"}
              color={filtersHighlighted ? "teal" : "gray"}
              aria-expanded={showFilters}
              onClick={() => setShowFilters(v => !v)}
            >
              <FilterIcon />
              Bộ lọc
              {activeFilterCount > 0 && <span className={ms.filterBadge}>{activeFilterCount}</span>}
            </Button>
          </div>

          {showFilters && (
            <fieldset className={ms.filterDrawer} data-ui="group" aria-label="Bộ lọc chi tiết">
              <label className={ms.filterField}>
                Loại yêu cầu
                <Select.Root size="2" value={kind} onValueChange={value => { setKind(value); resetPage(); }}>
                  <Select.Trigger aria-label="Loại yêu cầu" />
                  <Select.Content>
                    <Select.Item value="ALL">Tất cả loại yêu cầu</Select.Item>
                    {Object.entries(KINDS).map(([value, label]) => <Select.Item value={value} key={value}>{label}</Select.Item>)}
                  </Select.Content>
                </Select.Root>
              </label>

              <label className={ms.filterField}>
                Bên xử lý
                <Select.Root size="2" value={handler} onValueChange={value => { setHandler(value as Handler); resetPage(); }}>
                  <Select.Trigger aria-label="Bên xử lý" />
                  <Select.Content>
                    <Select.Item value="ALL">Tất cả bên xử lý</Select.Item>
                    <Select.Item value="MANAGER">Vận hành quản lý</Select.Item>
                    <Select.Item value="SCHOOL">Nhà trường quản lý</Select.Item>
                    <Select.Item value="REVIEWER">Kiểm duyệt quản lý</Select.Item>
                  </Select.Content>
                </Select.Root>
              </label>

              <label className={ms.filterField}>
                Trạng thái
                <Select.Root size="2" value={status} onValueChange={value => { setStatus(value); resetPage(); }}>
                  <Select.Trigger aria-label="Trạng thái" />
                  <Select.Content>
                    <Select.Item value="ALL">Tất cả trạng thái</Select.Item>
                    <Select.Item value="TODO">Chưa hoàn tất</Select.Item>
                    <Select.Item value="DONE">Đã hoàn tất</Select.Item>
                  </Select.Content>
                </Select.Root>
              </label>

              <label className={ms.filterField}>
                Từ ngày<DateField className={ms.dateInput} aria-label="Yêu cầu từ ngày" value={from} max={to || undefined} onChange={value => { setFrom(value); resetPage(); }} />
              </label>

              <label className={ms.filterField}>
                Đến ngày<DateField className={ms.dateInput} aria-label="Yêu cầu đến ngày" value={to} min={from || undefined} onChange={value => { setTo(value); resetPage(); }} />
              </label>

              <Button type="button" size="2" variant="outline" color="gray" disabled={!hasFilters} onClick={clearFilters}>Xóa bộ lọc</Button>
            </fieldset>
          )}

          {invalidDates && <p role="alert" className="admin-error-banner" style={{ margin: "12px 16px 0" }}>Ngày bắt đầu phải trước hoặc bằng ngày kết thúc.</p>}

          {loading ? (
            <TableLoadingSkeleton headers={["Yêu cầu", "Người gửi", "Trạng thái", "Ngày gửi", "Thao tác"]} rows={pageSize} widths={[28, 25.9, 22.4, 12.8, 10.9]} head={44} pad={12} rowHeight={91} phone={{ width: 600, rowHeight: 149, widths: [12.5, 28.7, 28.7, 16.4, 13.7] }} />
          ) : (
            <section ref={tableRef} className={ms.tableWrap} tabIndex={0} /* NOSONAR: scrollable list region must be reachable by keyboard to scroll it */ aria-label="Danh sách yêu cầu có thể cuộn">
              <table className={ms.table}>
                <thead>
                  <tr>
                    <th scope="col">Yêu cầu</th>
                    <th scope="col">Người gửi</th>
                    <th scope="col">Trạng thái</th>
                    <th scope="col">Ngày gửi</th>
                    <th scope="col">Thao tác</th>
                  </tr>
                </thead>
                <tbody>
                  {filtered.map(item => {
                    const owner = ownerOf(item);
                    const mine = canProcessItem(item) && !done(item);
                    let statusTone: string;
                    if (item.status === "REJECTED") statusTone = ms.statusDanger;
                    else if (done(item)) statusTone = ms.statusSuccess;
                    else if (item.status === "READ") statusTone = ms.statusInfo;
                    else statusTone = ms.statusWarn;
                    return (
                      <tr key={item.key}>
                        <th scope="row" className={ms.subjectCell}>
                          <div className={ms.rowSub}>
                            <span className={ms.rowTitle} title={item.subject}>{item.subject}</span>
                            <span className={ms.rowMeta}>{KINDS[item.kind]} · {owner.label}</span>
                          </div>
                        </th>
                        <td>
                          <div className={ms.rowSub}>
                            <span className={ms.rowTitle}>{item.sender}</span>
                            <span className={ms.rowMeta} title={item.email}>{item.email}</span>
                          </div>
                        </td>
                        <td>
                          <span className={`${ms.statusBadge} ${statusTone}`}>
                            <StatusPillIcon status={item.status} />
                            {STATUS[item.status] ?? item.status}
                          </span>
                        </td>
                        <td className={ms.dateCell}>{dayText(item.createdAt)}</td>
                        <td className={ms.actionCell}>
                          <Button
                            type="button"
                            size="2"
                            variant={mine ? "solid" : "surface"}
                            color={mine ? undefined : "gray"}
                            onClick={() => openItem(item)}
                          >
                            {mine ? "Xử lý" : "Xem"}
                          </Button>
                        </td>
                      </tr>
                    );
                  })}
                  {total === 0 && (
                    <tr>
                      <td colSpan={5} className={ms.emptyCell}>Không có yêu cầu phù hợp.</td>
                    </tr>
                  )}
                </tbody>
              </table>
            </section>
          )}

          <div className={ms.pager}>
            <span>{loading ? <ShimmerText width="6em" /> : `${total.toLocaleString("vi-VN")} yêu cầu`}</span>
            <div className={ms.pagerActions}>
              <label className={ms.pagerSize}>
                Số dòng/trang
                <Select.Root size="2" value={String(pageSize)} onValueChange={value => { setPageSize(Number(value)); resetPage(); }}>
                  <Select.Trigger aria-label="Số yêu cầu mỗi trang" />
                  <Select.Content>{[10, 25, 50].map(value => <Select.Item key={value} value={String(value)}>{value}</Select.Item>)}</Select.Content>
                </Select.Root>
              </label>
              <Button type="button" size="2" variant="surface" color="gray" disabled={currentPage <= 1} onClick={() => { setPage(currentPage - 1); tableRef.current?.scrollTo({ top: 0 }); }}>Trước</Button>
              <span>Trang {currentPage}/{pages}</span>
              <Button type="button" size="2" variant="surface" color="gray" disabled={currentPage >= pages} onClick={() => { setPage(currentPage + 1); tableRef.current?.scrollTo({ top: 0 }); }}>Sau</Button>
            </div>
          </div>
        </section>

        <aside className={ms.insights}>
          <section className={ms.card}>
            <div className={ms.panelHead}>
              <h2>Theo loại yêu cầu</h2>
              <span>30 ngày</span>
            </div>
            <div className={ms.panelBody}>
              {kindBreakdown.map((row, index) => (
                <div key={row.key} className={ms.hrow}>
                  <div className={ms.hrowHead}>
                    <span>{row.label}</span>
                    <strong>{overviewKnown ? row.count.toLocaleString("vi-VN") : "—"}</strong>
                  </div>
                  <span className={ms.bar}>
                    <i
                      className={`${ms.barFill} ${index === 0 ? ms.barFillPrimary : ""}`}
                      style={{ width: `${row.count === 0 ? 0 : Math.max(6, Math.round((row.count / maxKindCount) * 100))}%` }}
                    />
                  </span>
                </div>
              ))}
            </div>
          </section>

          {renderHandlerFlow()}
        </aside>
      </div>

      {renderDetailDialog()}
    </main>
  );
}
