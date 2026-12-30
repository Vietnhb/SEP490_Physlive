import { failedLoads } from "../../../shared/hooks/failedLoad";
import LoadFailed from "../../../shared/ui/LoadFailed";
import PageArt from "../../../shared/ui/PageArt";
import { SimulationTopicThumb } from "./ModerationArt";
import { ShimmerBlock, ShimmerRows, ShimmerText } from "../../../shared/ui/Shimmer";
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import api from "../../../shared/api/client";
import { apiKey, queryClient } from "../../../shared/api/queryClient";
import { useSessionStore } from "../../../shared/auth/sessionStore";
import type { GeneratedSimulationResult } from "../../simulation/api/simulationUnderstandingApi";
import type { LibraryItem } from "../../../shared/types/physlive";
import { LoadState } from "../../../shared/ui/OperationsKit";
import { useAction, useResource } from "../../../shared/hooks/operationsData";
import { formatDate, reviewerStatusLabel, timeAgo } from "../model/reviewerUtils";
import { useReviewerCatalog } from "../hooks/useReviewerCatalog";
import { ReviewerIcon, SlaBadge } from "./ReviewerKit";
import { SimulationPreviewPane } from "./SimulationPreviewPane";
import { reviewPartId, reviewParts, type ReviewPart } from "../../simulation/model/sceneReview";
import s from "./ContentModeration.module.css";

type ModeratedItem = Omit<LibraryItem, "moderationStatus"> & {
  moderationStatus?: string;
  moderationComment?: string | null;
  description?: string | null;
  assignedToId?: number | null;
  assignedToName?: string | null;
};
type Decision = "APPROVED" | "FEATURED" | "REJECTED" | "REMOVED";
type Filter = "PENDING" | "APPROVED" | "FEATURED" | "REJECTED" | "REMOVED";
type QuickFilter = "ALL" | "MINE" | "UNASSIGNED" | "OVERDUE";
type ModerationCounts = Partial<Record<Filter, number>>;
type ModerationPage = { items: ModeratedItem[]; page: number; size: number; totalElements: number; totalPages: number };
type ModerationAudit = { id: string; itemId: string; reviewerEmail?: string | null; fromStatus?: string | null; toStatus: string; comment?: string | null; decidedAt: string };

const PAGE_SIZE = 20;

const FILTERS: { value: Filter; label: string }[] = [
  { value: "PENDING", label: "Chờ duyệt" },
  { value: "APPROVED", label: "Đã duyệt" },
  { value: "FEATURED", label: "Nổi bật" },
  { value: "REJECTED", label: "Bị từ chối" },
  { value: "REMOVED", label: "Đã gỡ" },
];

const QUICK_FILTERS: { value: QuickFilter; label: string }[] = [
  { value: "ALL", label: "Tất cả" },
  { value: "MINE", label: "Của tôi" },
  { value: "UNASSIGNED", label: "Chưa ai nhận" },
  { value: "OVERDUE", label: "Quá 24 giờ" },
];

const REJECT_REASONS = [
  "Sai kiến thức vật lý",
  "Mô phỏng không chạy hoặc hiển thị lỗi",
  "Không phù hợp chương trình THPT",
  "Tiêu đề / mô tả chưa rõ ràng",
  "Trùng với nội dung đã có",
];
const REMOVE_REASONS = [
  "Phát hiện sai sót sau khi duyệt",
  "Giáo viên yêu cầu gỡ",
  "Nội dung đã lỗi thời",
];

const CHECKLIST = [
  "Kiến thức vật lý chính xác, đơn vị và số liệu hợp lý",
  "Mô phỏng chạy được, hiển thị rõ ràng",
  "Phù hợp học sinh THPT, không có nội dung không phù hợp",
];

/** What the reviewer goes through before an approval is possible; each part ticks itself. */
const PART_LABELS: Record<ReviewPart, string> = {
  sliders: "Kéo thử ít nhất một thanh trượt",
  content: "Đọc đề bài và giải thích",
  formulas: "Xem công thức áp dụng",
  checks: "Xem kết quả đối chiếu định luật",
};

function ReviewProgress({ parts, seen }: Readonly<{ parts: ReviewPart[]; seen: ReadonlySet<ReviewPart> }>) {
  if (!parts.length) return null;
  return <div className={s.progress}>
    <span className={s.sectionLabel}>Phải xem trước khi duyệt ({parts.filter(part => seen.has(part)).length}/{parts.length})</span>
    <ul>{parts.map(part => <li key={part}>
      <button type="button" className={s.progressItem} data-done={seen.has(part) || undefined}
        onClick={() => document.getElementById(reviewPartId(part))?.scrollIntoView({ block: "start", behavior: "smooth" })}>
        <span className={s.progressMark} aria-hidden="true">{seen.has(part) && <ReviewerIcon name="check" size={11} />}</span>
        {PART_LABELS[part]}<span className="sr-only">{seen.has(part) ? " – đã xem" : " – chưa xem"}</span>
      </button>
    </li>)}</ul>
  </div>;
}

function StatusPill({ status }: Readonly<{ status: Filter }>) {
  const clsMap: Record<Filter, string> = {
    PENDING: s.stPending,
    APPROVED: s.stApproved,
    FEATURED: s.stFeatured,
    REJECTED: s.stRejected,
    REMOVED: s.stRemoved,
  };
  return (
    <span className={`${s.statusBadge} ${clsMap[status]}`}>
      {status === "PENDING" ? (
        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M10.3 4.1 2.6 17.6A2 2 0 0 0 4.3 20.6h15.4a2 2 0 0 0 1.7-3L13.7 4.1a2 2 0 0 0-3.4 0z" />
          <path d="M12 9.5v4M12 17h.01" />
        </svg>
      ) : (
        <ReviewerIcon
          name={statusIcon(status)}
          size={13}
        />
      )}
      {reviewerStatusLabel(status)}
    </span>
  );
}

export function ContentModeration() {
  const me = useSessionStore(state => state.user);
  const [filter, setFilter] = useState<Filter>("PENDING");
  const [quickFilter, setQuickFilter] = useState<QuickFilter>("ALL");
  const [page, setPage] = useState(0);
  const [topicFilter, setTopicFilter] = useState("ALL");
  const [query, setQuery] = useState("");
  const [debouncedQuery, setDebouncedQuery] = useState("");
  const [selectedId, setSelectedId] = useState("");

  useEffect(() => {
    const timer = globalThis.setTimeout(() => {
      setDebouncedQuery(query.trim());
      setPage(0);
    }, 250);
    return () => globalThis.clearTimeout(timer);
  }, [query]);

  const pageUrl = useMemo(() => {
    const params = new URLSearchParams({ status: filter, page: String(page), size: String(PAGE_SIZE) });
    if (topicFilter !== "ALL") params.set("topic", topicFilter);
    if (debouncedQuery) params.set("q", debouncedQuery);
    if (filter === "PENDING") {
      if (quickFilter === "MINE") params.set("assignedToMe", "true");
      else if (quickFilter === "UNASSIGNED") params.set("unassignedOnly", "true");
      else if (quickFilter === "OVERDUE") params.set("slaHours", "24");
    }
    return `/reviewer/library/page?${params.toString()}`;
  }, [filter, page, topicFilter, debouncedQuery, quickFilter]);

  const countsResource = useResource<ModerationCounts>("/reviewer/library/counts");
  const pageResource = useResource<ModerationPage>(pageUrl);
  const catalog = useReviewerCatalog();

  const rows = useMemo(() => pageResource.data?.items ?? [], [pageResource.data?.items]);
  const totalPages = pageResource.data?.totalPages ?? 1;
  const totalElements = pageResource.data?.totalElements ?? rows.length;

  const topics = useMemo(() => {
    const seen = new Set<string>(catalog.topics);
    rows.forEach(item => { if (item.topic) seen.add(item.topic); });
    return Array.from(seen).sort((a, b) => catalog.topicName(a).localeCompare(catalog.topicName(b), "vi"));
  }, [catalog, rows]);

  const selected = rows.find(item => item.id === selectedId) ?? rows[0];

  const refreshAll = () => Promise.all([countsResource.refresh(), pageResource.refresh()]);
  const refreshing = countsResource.refreshing || pageResource.refreshing;

  const afterDecision = (id: string, decision: Decision) => {
    const index = rows.findIndex(item => item.id === id);
    const next = rows[index + 1] ?? rows[index - 1];
    setSelectedId(next?.id ?? "");
    pageResource.setData(prev => prev ? { ...prev, items: prev.items.filter(item => item.id !== id), totalElements: Math.max(0, prev.totalElements - 1) } : prev);
    countsResource.setData(prev => prev ? {
      ...prev,
      [filter]: Math.max(0, (prev[filter] ?? 1) - 1),
      [decision]: (prev[decision] ?? 0) + 1,
    } : prev);
    void queryClient.invalidateQueries({ queryKey: apiKey("/reviewer/library/counts") });
    void queryClient.invalidateQueries({ queryKey: apiKey("/reviewer/library/page?status=PENDING&page=0&size=1") });
    void queryClient.invalidateQueries({ queryKey: apiKey(`/reviewer/library/page?status=${decision}&page=0&size=${PAGE_SIZE}`) });
    void pageResource.refresh();
  };

  const onItemUpdated = (updated: ModeratedItem) => {
    pageResource.setData(prev => prev ? { ...prev, items: prev.items.map(item => item.id === updated.id ? updated : item) } : prev);
  };

  const nothing = !pageResource.loading && !pageResource.error && rows.length === 0;
  const hasActiveFilters = Boolean(debouncedQuery || topicFilter !== "ALL" || (filter === "PENDING" && quickFilter !== "ALL"));

  const failed = failedLoads(pageResource);
  if (failed.length) return <div className={s.page}><LoadFailed title="Mô phỏng chờ duyệt" parts={failed} /></div>;
  return (
    <div className={s.page}>
      <header className={s.heading}>
        <div className={s.headingCopy}>
          <h1 className={s.title}>Mô phỏng chờ duyệt</h1>
        </div>
      <PageArt name="moderation" /></header>

      <div className={s.statusBar}>
        <div className={s.statusTabs} role="tablist" aria-label="Lọc theo trạng thái">
          {FILTERS.map(item => {
            const count = countsResource.data?.[item.value];
            const active = filter === item.value;
            return (
              <button
                key={item.value}
                type="button"
                role="tab"
                aria-selected={active}
                className={s.statusTab}
                onClick={() => {
                  setFilter(item.value);
                  setPage(0);
                  setSelectedId("");
                }}
              >
                <span>{item.label}</span>
                {(count !== undefined || countsResource.loading) && <span className={s.statusCount}>{count ?? "–"}</span>}
              </button>
            );
          })}
        </div>
        <button
          type="button"
          className={s.iconBtn}
          onClick={() => void refreshAll()}
          disabled={refreshing}
          aria-label="Làm mới danh sách"
          title="Làm mới"
        >
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={refreshing ? s.spin : undefined} aria-hidden="true">
            <path d="M21 12a9 9 0 1 1-2.64-6.36" />
            <polyline points="21 3 21 9 15 9" />
          </svg>
        </button>
      </div>

      <div className={s.splitPane} data-empty={nothing || undefined}>
        {/* Left pane: Filters + Queue List */}
        <aside className={s.listPane} aria-label="Danh sách mô phỏng">
          <div className={s.listControls}>
            <div className={s.searchWrap}>
              <svg className={s.searchIcon} width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <circle cx="11" cy="11" r="7" />
                <path d="m21 21-4.3-4.3" />
              </svg>
              <input
                type="search" maxLength={160}
                className={s.searchInput}
                aria-label="Tìm mô phỏng"
                placeholder="Tìm tiêu đề, chủ đề, giáo viên, trường"
                value={query}
                onChange={event => setQuery(event.target.value)}
              />
            </div>

            {(topics.length > 0 || pageResource.loading) && (
              <select
                className={s.topicSelect}
                aria-label="Lọc theo chủ đề"
                value={topicFilter}
                onChange={event => {
                  setTopicFilter(event.target.value);
                  setPage(0);
                  setSelectedId("");
                }}
              >
                <option value="ALL">Tất cả chủ đề{pageResource.loading ? "" : ` (${totalElements})`}</option>
                {topics.map(topic => (
                  <option key={topic} value={topic}>{catalog.topicName(topic)}</option>
                ))}
              </select>
            )}

            {filter === "PENDING" && (
              <fieldset className={s.quickChips} data-ui="group" aria-label="Lọc nhanh mô phỏng chờ duyệt">
                {QUICK_FILTERS.map(item => (
                  <button
                    key={item.value}
                    type="button"
                    aria-pressed={quickFilter === item.value}
                    className={s.quickChip}
                    onClick={() => {
                      setQuickFilter(item.value);
                      setPage(0);
                      setSelectedId("");
                    }}
                  >
                    {item.label}
                  </button>
                ))}
              </fieldset>
            )}
          </div>

          <LoadState {...pageResource} waiting={<div style={{ padding: 16 }}><ShimmerRows rows={3} thumb={{ width: 48, height: 48 }} rowHeight={120} label="Đang tải danh sách chờ duyệt…" /></div>} />

          {nothing && (
            <div className={s.emptyState}>
              <span className={s.emptyIcon}><ReviewerIcon name="check" size={24} /></span>
              <h2 className={s.emptyTitle}>{emptyCopy(hasActiveFilters, filter).title}</h2>
              <p className={s.emptySub}>{emptyCopy(hasActiveFilters, filter).hint}</p>
            </div>
          )}

          {!pageResource.loading && rows.length > 0 && (
            <div className={s.queueList}>
              {rows.map(item => {
                const isSelected = selected?.id === item.id;
                const topicLabel = catalog.topicName(item.topic) || "Chưa gắn chủ đề";
                const claimedByMe = Boolean(item.assignedToId && me?.id && Number(item.assignedToId) === Number(me.id));
                const claimedByOther = Boolean(item.assignedToId && !claimedByMe);

                return (
                  <button
                    key={item.id}
                    type="button"
                    className={s.queueItem}
                    aria-current={isSelected ? "true" : undefined}
                    onClick={() => setSelectedId(item.id)}
                  >
                    <span className={s.thumbBox}>
                      <SimulationTopicThumb topic={topicLabel} title={item.title} />
                    </span>
                    <span className={s.itemBody}>
                      <strong className={s.itemTitle} title={item.title}>{item.title}</strong>
                      <span className={s.itemMeta} title={topicLabel}>{topicLabel}</span>
                      <span className={s.itemMeta} title={[item.sharedByName || "Không rõ người gửi", item.schoolName].filter(Boolean).join(" · ")}>
                        {item.sharedByName || "Không rõ người gửi"}
                        {item.schoolName ? ` · ${item.schoolName}` : ""}
                      </span>
                      {item.createdAt && (
                        <span className={s.itemMeta}>Gửi {timeAgo(item.createdAt)}</span>
                      )}
                      <span className={s.itemTags}>
                        {filter === "PENDING" && <ClaimTag claimedByMe={claimedByMe} claimedByOther={claimedByOther} name={item.assignedToName} />}
                        <SlaBadge createdAt={item.createdAt} active={filter === "PENDING"} />
                      </span>
                    </span>
                  </button>
                );
              })}
            </div>
          )}

          {totalPages > 1 && (
            <div className={s.queuePager}>
              <button
                type="button"
                className={`${s.surfaceBtn} ${s.surfaceBtnSm}`}
                disabled={page <= 0}
                onClick={() => { setPage(p => Math.max(0, p - 1)); setSelectedId(""); }}
              >
                ← Trước
              </button>
              <span>Trang {page + 1}/{totalPages}</span>
              <button
                type="button"
                className={`${s.surfaceBtn} ${s.surfaceBtnSm}`}
                disabled={page + 1 >= totalPages}
                onClick={() => { setPage(p => p + 1); setSelectedId(""); }}
              >
                Sau →
              </button>
            </div>
          )}
        </aside>

        {/* Right pane: Selected Simulation Detail */}
        {!nothing && <section className={s.detailPane} aria-label="Chi tiết mô phỏng">
          {pageResource.loading && <div style={{ padding: 20 }}><ShimmerRows rows={2} label="Đang tải mô phỏng…" /><div style={{ marginTop: 16 }}><ShimmerBlock height={560} /></div></div>}
          {!pageResource.loading && (selected ? (
            <ModerationDetail
              key={selected.id}
              item={selected}
              topic={catalog.topicName(selected.topic)}
              onUpdated={onItemUpdated}
              onRefresh={refreshAll}
              onDone={decision => afterDecision(selected.id, decision)}
            />
          ) : (
            <div className={s.emptyState}>
              <span className={s.emptyIcon}><ReviewerIcon name="eye" size={24} /></span>
              <h2 className={s.emptyTitle}>Chọn một mô phỏng để kiểm duyệt</h2>
              <p className={s.emptySub}>Chọn mục ở danh sách bên trái để chạy thử và xem chi tiết.</p>
            </div>
          ))}
        </section>}
      </div>
    </div>
  );
}

function statusIcon(status: string) {
  if (status === "APPROVED") return "check";
  return status === "FEATURED" ? "star" : "close";
}

/** What an empty list says: nothing matched the filters, the queue is done, or the status has nothing yet. */
function emptyCopy(hasActiveFilters: boolean, filter: string) {
  if (hasActiveFilters) return { title: "Không tìm thấy mô phỏng", hint: "Thử từ khóa hoặc bộ lọc khác." };
  if (filter === "PENDING") return { title: "Đã duyệt hết!", hint: "Mô phỏng mới do giáo viên gửi sẽ xuất hiện tại đây." };
  return { title: "Danh sách đang trống", hint: "Chưa có mô phỏng nào ở trạng thái này." };
}

/** Who holds the item for review, as a pill: you, a colleague, or nobody yet. */
function ClaimTag({ claimedByMe, claimedByOther, name }: Readonly<{ claimedByMe: boolean; claimedByOther: boolean; name?: string | null }>) {
  if (claimedByMe) return <span className={`${s.tagPill} ${s.tagMe}`}>Bạn đang nhận duyệt</span>;
  if (claimedByOther) return <span className={`${s.tagPill} ${s.tagOther}`}>{name} đang duyệt</span>;
  return <span className={`${s.tagPill} ${s.tagNone}`}>Chưa ai nhận</span>;
}

/** What the claim means for the reviewer looking at it. */
function claimText(claimedByMe: boolean, claimedByOther: boolean) {
  if (claimedByMe) return "Người khác không thể quyết định mô phỏng này cho tới khi bạn bỏ nhận.";
  if (claimedByOther) return "Mô phỏng đang được kiểm duyệt viên khác xử lý.";
  return "Nhận duyệt để tránh kiểm duyệt trùng với đồng nghiệp.";
}

function claimBarTone(claimedByMe: boolean, claimedByOther: boolean) {
  if (claimedByMe) return "";
  return claimedByOther ? s.claimBarWarn : s.claimBarNeutral;
}

/** Why approval is still blocked. */
function approveHint(claimedByOther: boolean, holder: string | null | undefined, previewOk: boolean | null, unseen: number) {
  if (claimedByOther) return `Mô phỏng này đã được ${holder} nhận duyệt. Bạn chỉ có thể xem nội dung.`;
  if (previewOk === null) return <ShimmerText width="11em" label="Đang mở mô phỏng…" />;
  if (previewOk === false) return "Mô phỏng lỗi nên không thể phê duyệt.";
  if (unseen > 0) return `Còn ${unseen} phần chưa xem. Xem hết nội dung, công thức và thanh trượt để phê duyệt.`;
  return "Đánh dấu đủ 3 tiêu chí để phê duyệt.";
}

/** The pending item's claim: who holds it and the button to take or release it. */
function ClaimBar({ claimedByMe, claimedByOther, holder, busy, onToggle }: Readonly<{
  claimedByMe: boolean; claimedByOther: boolean; holder?: string | null; busy: boolean; onToggle: (release: boolean) => void;
}>) {
  return <div className={`${s.claimBar} ${claimBarTone(claimedByMe, claimedByOther)}`}>
    <div className={s.claimInfo}>
      <ClaimTag claimedByMe={claimedByMe} claimedByOther={claimedByOther} name={holder} />
      <span className={s.claimText}>{claimText(claimedByMe, claimedByOther)}</span>
    </div>
    {!claimedByOther && (
      <button type="button" className={`${s.surfaceBtn} ${s.surfaceBtnSm}`} disabled={busy} onClick={() => onToggle(claimedByMe)}>
        {claimedByMe ? "Bỏ nhận duyệt" : "Nhận duyệt"}
      </button>
    )}
  </div>;
}

/** The checks a reviewer confirms before approving, and an optional note for the teacher. */
function ReviewChecklist({ itemId, checked, onCheck, note, onNote }: Readonly<{
  itemId: string; checked: boolean[]; onCheck: (index: number, value: boolean) => void; note: string; onNote: (value: string) => void;
}>) {
  return <div className={s.reviewBody}>
    <div className={s.checkGroup}>
      <span className={s.sectionLabel}>Trước khi phê duyệt, xác nhận rằng:</span>
      {CHECKLIST.map((label, index) => (
        <label key={label} className={s.checkItem}>
          <input type="checkbox" checked={checked[index]} onChange={event => onCheck(index, event.target.checked)} />
          <span>{label}</span>
        </label>
      ))}
    </div>
    <div className={s.noteField}>
      <label htmlFor={`mod-note-${itemId}`} className={s.sectionLabel}>
        Ghi chú kiểm duyệt <span className={s.sectionHint}>(không bắt buộc)</span>
      </label>
      <textarea maxLength={4000}
        id={`mod-note-${itemId}`}
        className={s.textarea}
        rows={2}
        placeholder="Ghi nhận điểm tốt hoặc lưu ý nhỏ cho giáo viên..."
        value={note}
        onChange={event => onNote(event.target.value)}
      />
    </div>
  </div>;
}

/** Earlier decisions on the item, folded away under a summary. */
function ModerationHistory({ history }: Readonly<{ history: ModerationAudit[] }>) {
  return <details className={s.historyDisclosure}>
    <summary>Lịch sử kiểm duyệt ({history.length})</summary>
    <table className={s.historyTable}>
      <thead>
        <tr>
          <th>Thời điểm</th>
          <th>Người duyệt</th>
          <th>Thay đổi</th>
          <th>Ghi chú</th>
        </tr>
      </thead>
      <tbody>
        {history.map(entry => (
          <tr key={entry.id}>
            <td title={formatDate(entry.decidedAt)}>{timeAgo(entry.decidedAt) || formatDate(entry.decidedAt)}</td>
            <td>{entry.reviewerEmail || "—"}</td>
            <td>{entry.fromStatus ? `${reviewerStatusLabel(entry.fromStatus)} → ` : ""}{reviewerStatusLabel(entry.toStatus)}</td>
            <td>{entry.comment || "—"}</td>
          </tr>
        ))}
      </tbody>
    </table>
  </details>;
}

function reasonSubmitLabel(busy: boolean, asking: "REJECTED" | "REMOVED") {
  if (busy) return "Đang lưu…";
  return asking === "REJECTED" ? "Từ chối mô phỏng" : "Gỡ mô phỏng";
}

/** The reason a teacher receives when their simulation is rejected or removed. */
function ReasonForm({ asking, reason, busy, onReason, onBack, onSubmit }: Readonly<{
  asking: "REJECTED" | "REMOVED"; reason: string; busy: boolean; onReason: (value: string) => void; onBack: () => void; onSubmit: (event: FormEvent) => void;
}>) {
  // the form replaces the button that opened it, so focus moves into the reason instead of being lost
  const field = useRef<HTMLTextAreaElement>(null);
  useEffect(() => { field.current?.focus(); }, []);
  return <form className={s.reasonBox} onSubmit={onSubmit}>
    <span className={s.sectionLabel}>{asking === "REJECTED" ? "Lý do từ chối" : "Lý do gỡ khỏi cộng đồng"}</span>
    <span className={s.claimText}>Giáo viên sẽ nhận được lý do này. Chọn nhanh hoặc tự viết.</span>
    <div className={s.reasonChips}>
      {(asking === "REJECTED" ? REJECT_REASONS : REMOVE_REASONS).map(value => (
        <button key={value} type="button" className={s.reasonChip} aria-pressed={reason === value} onClick={() => onReason(value)}>
          {value}
        </button>
      ))}
    </div>
    <textarea maxLength={4000}
      className={s.textarea}
      rows={3}
      required
      ref={field}
      placeholder="Ví dụ: Gia tốc trọng trường đang đặt 98 m/s², cần sửa thành 9,8 m/s²."
      value={reason}
      onChange={event => onReason(event.target.value)}
    />
    <div className={s.decisionRight} style={{ justifyContent: "flex-end" }}>
      <button type="button" className={s.surfaceBtn} onClick={onBack}>
        Quay lại
      </button>
      <button type="submit" className={s.dangerBtn} disabled={busy || !reason.trim()}>
        {reasonSubmitLabel(busy, asking)}
      </button>
    </div>
  </form>;
}

function ModerationDetail({
  item,
  topic,
  onUpdated,
  onRefresh,
  onDone,
}: Readonly<{
  item: ModeratedItem;
  topic: string;
  onUpdated: (updated: ModeratedItem) => void;
  onRefresh: () => Promise<unknown>;
  onDone: (decision: Decision) => void;
}>) {
  const me = useSessionStore(state => state.user);
  const action = useAction();
  const status = (item.moderationStatus || "PENDING") as Filter;
  const [previewOk, setPreviewOk] = useState<boolean | null>(null);
  const [parts, setParts] = useState<ReviewPart[]>([]);
  const [seen, setSeen] = useState<ReadonlySet<ReviewPart>>(() => new Set());
  const [checked, setChecked] = useState<boolean[]>(() => CHECKLIST.map(() => false));
  const [reviewNote, setReviewNote] = useState("");
  const [asking, setAsking] = useState<"REJECTED" | "REMOVED" | null>(null);
  const [reason, setReason] = useState("");

  const historyResource = useResource<ModerationAudit[]>(`/reviewer/library/${item.id}/history`);
  const history = historyResource.data ?? [];
  const onLoaded = useCallback((ok: boolean) => setPreviewOk(ok), []);
  const onScene = useCallback((scene: GeneratedSimulationResult) => setParts(reviewParts(scene)), []);
  const onPart = useCallback((part: ReviewPart) => setSeen(current => (current.has(part) ? current : new Set(current).add(part))), []);
  const unseen = parts.filter(part => !seen.has(part)).length;
  const allChecked = checked.every(Boolean);

  const claimedByMe = Boolean(item.assignedToId && me?.id && Number(item.assignedToId) === Number(me.id));
  const claimedByOther = Boolean(item.assignedToId && !claimedByMe);

  const toggleClaim = async (release: boolean) => {
    let updated: ModeratedItem | undefined;
    const ok = await action.run(async () => {
      const response = await api.post<ModeratedItem>(`/reviewer/library/${item.id}/claim`, null, { params: { release, force: false } });
      updated = response.data;
    }, release ? "Đã bỏ nhận duyệt mô phỏng." : "Đã nhận duyệt mô phỏng này.");
    if (ok && updated) {
      onUpdated(updated);
    } else if (!ok) {
      void onRefresh();
    }
  };

  const decide = async (decision: Decision, comment?: string) => {
    const messages: Record<Decision, string> = {
      APPROVED: "Đã phê duyệt mô phỏng.",
      FEATURED: "Đã phê duyệt và đánh dấu nổi bật.",
      REJECTED: "Đã từ chối và gửi lý do cho giáo viên.",
      REMOVED: "Đã gỡ mô phỏng khỏi kho cộng đồng.",
    };
    const finalComment = comment ?? reviewNote;
    const ok = await action.run(
      () => api.put(`/reviewer/library/${item.id}`, { status: decision, comment: finalComment?.trim() || undefined, expectedStatus: status }),
      messages[decision],
    );
    if (ok) {
      void queryClient.invalidateQueries({ queryKey: apiKey(`/reviewer/library/${item.id}/history`) });
      onDone(decision);
    } else {
      void onRefresh();
    }
  };

  const submitReason = async (event: FormEvent) => {
    event.preventDefault();
    if (asking && reason.trim()) await decide(asking, reason);
  };

  const approveBlocked = previewOk !== true || unseen > 0 || !allChecked || claimedByOther;

  return (
    <>
      <div className={s.detailHead}>
        <div>
          <h2 className={s.detailTitle}>{item.title}</h2>
          <p className={s.detailSub}>
            {[topic || "Chưa gắn chủ đề", item.sharedByName || "Không rõ người gửi", item.schoolName].filter(Boolean).join(" · ")}
          </p>
        </div>
        <StatusPill status={status} />
      </div>

      {status === "PENDING" && (
        <ClaimBar claimedByMe={claimedByMe} claimedByOther={claimedByOther} holder={item.assignedToName} busy={action.busy}
          onToggle={release => void toggleClaim(release)} />
      )}

      <div className={s.stageSection}>
        {item.description && <p className={s.descText}>{item.description}</p>}
        {item.moderationComment && status !== "PENDING" && (
          <div className={s.modNote}><strong>Ghi chú kiểm duyệt:</strong> {item.moderationComment}</div>
        )}
        <SimulationPreviewPane simulationId={item.simulationId} onLoaded={onLoaded} onScene={onScene} onPart={onPart} />
      </div>

      {(status === "PENDING" || status === "REJECTED" || status === "REMOVED") && <ReviewProgress parts={parts} seen={seen} />}

      {status === "PENDING" && (
        <ReviewChecklist itemId={item.id} checked={checked} note={reviewNote} onNote={setReviewNote}
          onCheck={(index, value) => setChecked(values => values.map((current, i) => (i === index ? value : current)))} />
      )}

      {history.length > 0 && <ModerationHistory history={history} />}

      {action.feedback}

      {asking ? (
        <ReasonForm asking={asking} reason={reason} busy={action.busy} onReason={setReason}
          onBack={() => { setAsking(null); setReason(""); }} onSubmit={submitReason} />
      ) : (
        <div className={s.decisionBar}>
          {status === "PENDING" && (
            <>
              <button
                type="button"
                className={s.surfaceBtn}
                disabled={action.busy || claimedByOther}
                onClick={() => setAsking("REJECTED")}
              >
                Từ chối
              </button>
              <div className={s.decisionRight}>
                <button
                  type="button"
                  className={s.surfaceBtn}
                  disabled={action.busy || approveBlocked}
                  onClick={() => void decide("FEATURED")}
                >
                  <ReviewerIcon name="star" size={15} />
                  Duyệt & đánh dấu nổi bật
                </button>
                <button
                  type="button"
                  className={s.primaryBtn}
                  disabled={action.busy || approveBlocked}
                  onClick={() => void decide("APPROVED")}
                >
                  <ReviewerIcon name="check" size={15} />
                  Phê duyệt
                </button>
              </div>
              {approveBlocked && !action.busy && (
                <p className={s.decisionHint}>{approveHint(claimedByOther, item.assignedToName, previewOk, unseen)}</p>
              )}
            </>
          )}

          {status === "APPROVED" && (
            <>
              <button type="button" className={s.surfaceBtn} disabled={action.busy} onClick={() => setAsking("REMOVED")}>
                <ReviewerIcon name="trash" size={15} />
                Gỡ khỏi cộng đồng
              </button>
              <button type="button" className={s.primaryBtn} disabled={action.busy} onClick={() => void decide("FEATURED")}>
                <ReviewerIcon name="star" size={15} />
                Đánh dấu nổi bật
              </button>
            </>
          )}

          {status === "FEATURED" && (
            <>
              <button type="button" className={s.surfaceBtn} disabled={action.busy} onClick={() => setAsking("REMOVED")}>
                <ReviewerIcon name="trash" size={15} />
                Gỡ khỏi cộng đồng
              </button>
              <button type="button" className={s.surfaceBtn} disabled={action.busy} onClick={() => void decide("APPROVED")}>
                Bỏ nổi bật
              </button>
            </>
          )}

          {(status === "REJECTED" || status === "REMOVED") && (
            <>
              <button type="button" className={s.primaryBtn} disabled={action.busy || previewOk !== true || unseen > 0} onClick={() => void decide("APPROVED")}>
                <ReviewerIcon name="check" size={15} />
                Duyệt lại
              </button>
              {(previewOk !== true || unseen > 0) && !action.busy && (
                <p className={s.decisionHint}>
                  {approveHint(false, null, previewOk, unseen)}
                </p>
              )}
            </>
          )}
        </div>
      )}
    </>
  );
}
