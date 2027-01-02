import { failedLoads } from "../../../shared/hooks/failedLoad";
import LoadFailed from "../../../shared/ui/LoadFailed";
import PageArt from "../../../shared/ui/PageArt";
import Figures, { type Figure } from "../../../shared/ui/Figures";
import { ShimmerRows } from "../../../shared/ui/Shimmer";
import { useMemo } from "react";
import { Link } from "react-router-dom";
import { ReloadIcon } from "@radix-ui/react-icons";
import { useResource } from "../../../shared/hooks/operationsData";
import type { ComplaintPage } from "../../support/api/supportApi";
import type { LibraryItem } from "../../../shared/types/physlive";
import type { ReviewerAccess, ReviewerView } from "../model/reviewerAccess";
import { timeAgo } from "../model/reviewerUtils";
import { SimulationTopicThumb } from "./ModerationArt";
import { SlaBadge } from "./ReviewerKit";
import s from "./ReviewerOverview.module.css";

type SchemaSummary = {
  id: string;
  schemaId: string;
  name: string;
  lifecycleStatus: string;
  grade?: string | null;
};

type LibraryCounts = { PENDING?: number; APPROVED?: number; FEATURED?: number; REJECTED?: number };
type ComplaintCounts = { open?: number; read?: number };
type GapCounts = { OPEN?: number };

type TopicChange = { id: string; schemaVersionId: string; schemaId: string; topicName: string; version: string; actorName?: string | null; action: string; createdAt: string };
type Waiting = { id: string; kind: string; title: string; by?: string | null; createdAt: string; to: string };

const CHANGES: Record<string, { label: string; dot: string }> = {
  CREATE_DRAFT: { label: "Tạo bản nháp", dot: "var(--amber-9)" },
  UPDATE_DRAFT: { label: "Sửa bản nháp", dot: "var(--amber-9)" },
  APPROVE: { label: "Phê duyệt", dot: "var(--teal-9)" },
  RETIRE: { label: "Ngừng dùng", dot: "var(--gray-8)" },
  AUTO_RETIRE: { label: "Ngừng dùng, có bản mới thay", dot: "var(--gray-8)" },
};
const SHOWN_WAITING = 5;
const SHOWN_CHANGES = 7;

type DonutSlice = {
  label: string;
  value: number;
  color: string;
};

const DONUT_COLORS = ["#0d9488", "#6366f1", "#f59e0b", "#ec4899"];

const number = (value: number) => value.toLocaleString("vi-VN");

function shortGreetingName(name?: string): string {
  const parts = (name || "").trim().split(/\s+/).filter(Boolean);
  return parts.at(-1) ?? "bạn";
}

function DonutChart({
  slices,
  centerValue,
  centerLabel,
  emptyText,
  loading,
}: Readonly<{
  slices: DonutSlice[];
  centerValue: string;
  centerLabel: string;
  emptyText: string;
  loading?: boolean;
}>) {
  if (loading) return <ShimmerRows rows={1} thumb={{ width: 124, height: 124 }} rowHeight={124} />;
  const total = slices.reduce((sum, item) => sum + item.value, 0);
  if (total <= 0) {
    return <p style={{ fontSize: 13, color: "var(--gray-11)", margin: "12px 0 0" }}>{emptyText}</p>;
  }

  const radius = 44;
  const circumference = 2 * Math.PI * radius;
  const computedSlices = slices.reduce<Array<DonutSlice & { dash: number; dashOffset: number; pct: number }>>((acc, item) => {
    const prevUsed = acc.reduce((sum, x) => sum + x.dash, 0);
    const dash = (item.value / total) * circumference;
    acc.push({
      ...item,
      dash,
      dashOffset: -prevUsed,
      pct: Math.round((item.value / total) * 100),
    });
    return acc;
  }, []);

  return (
    <div style={{ display: "flex", alignItems: "center", gap: 18, flexWrap: "wrap" }}>
      <div style={{ position: "relative", width: 124, height: 124, flexShrink: 0 }}>
        <svg viewBox="0 0 120 120" width="124" height="124" role="img" aria-label={centerLabel}>
          <circle cx="60" cy="60" r={radius} fill="none" stroke="var(--gray-3)" strokeWidth="16" />
          {computedSlices.map(seg => (
            <circle
              key={seg.label}
              cx="60"
              cy="60"
              r={radius}
              fill="none"
              stroke={seg.color}
              strokeWidth="16"
              strokeDasharray={`${seg.dash} ${circumference - seg.dash}`}
              strokeDashoffset={seg.dashOffset}
              transform="rotate(-90 60 60)"
            >
              <title>{`${seg.label}: ${number(seg.value)} (${seg.pct}%)`}</title>
            </circle>
          ))}
        </svg>
        <div
          style={{
            position: "absolute",
            inset: 0,
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "center",
            textAlign: "center",
            pointerEvents: "none",
          }}
        >
          <span style={{ fontSize: 16, fontWeight: 700, fontVariantNumeric: "tabular-nums", lineHeight: 1.15 }}>
            {centerValue}
          </span>
          <span style={{ fontSize: 12, color: "var(--gray-11)", marginTop: 2 }}>{centerLabel}</span>
        </div>
      </div>

      <div style={{ display: "flex", flexDirection: "column", gap: 7, flex: 1, minWidth: 150, maxWidth: 360 }}>
        {computedSlices.map(seg => (
          <div key={seg.label} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, fontSize: 12.5 }}>
            <span style={{ display: "inline-flex", alignItems: "center", gap: 7, minWidth: 0 }}>
              <span style={{ width: 9, height: 9, borderRadius: 999, background: seg.color, flexShrink: 0 }} />
              <span title={seg.label} style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{seg.label}</span>
            </span>
            <span style={{ fontVariantNumeric: "tabular-nums", color: "var(--gray-11)", whiteSpace: "nowrap" }}>
              {number(seg.value)} ({seg.pct}%)
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

export function ReviewerOverview({
  access,
  name,
  onOpen,
}: Readonly<{ access: ReviewerAccess; name?: string; onOpen: (view: ReviewerView) => void }>) {
  const canHandleComplaints = access.canReview && !access.isManager;

  const schemasResource = useResource<SchemaSummary[]>("/reviewer/schemas/summary", access.canEdit);
  const libraryCountsResource = useResource<LibraryCounts>("/reviewer/library/counts", access.canReview);
  const complaintCountsResource = useResource<ComplaintCounts>("/support/complaints/counts", canHandleComplaints);
  const gapCountsResource = useResource<GapCounts>("/reviewer/law-gaps/counts", access.canEdit);

  const pendingResource = useResource<{ items: LibraryItem[] }>(`/reviewer/library/page?status=PENDING&page=0&size=${SHOWN_WAITING}`, access.canReview);
  const complaintsResource = useResource<ComplaintPage>(`/support/complaints/review/page?group=TODO&page=0&size=${SHOWN_WAITING}`, canHandleComplaints);
  const changesResource = useResource<TopicChange[]>("/reviewer/schemas/history", access.canEdit);

  const schemas = useMemo(() => schemasResource.data ?? [], [schemasResource.data]);
  const pendingModeration = libraryCountsResource.data?.PENDING ?? 0;
  const openComplaints = (complaintCountsResource.data?.open ?? 0) + (complaintCountsResource.data?.read ?? 0);
  const openGaps = gapCountsResource.data?.OPEN ?? 0;

  const refreshing =
    schemasResource.refreshing
    || libraryCountsResource.refreshing
    || complaintCountsResource.refreshing
    || gapCountsResource.refreshing
    || pendingResource.refreshing
    || complaintsResource.refreshing
    || changesResource.refreshing;
  const refresh = () => {
    void Promise.all([
      ...(access.canEdit ? [schemasResource.refresh(), gapCountsResource.refresh(), changesResource.refresh()] : []),
      ...(access.canReview ? [libraryCountsResource.refresh(), pendingResource.refresh()] : []),
      ...(canHandleComplaints ? [complaintCountsResource.refresh(), complaintsResource.refresh()] : []),
    ]);
  };

  // Physics topics distribution by grade (active APPROVED topics)
  const topicStats = useMemo(() => {
    const approved = schemas.filter(item => item.lifecycleStatus === "APPROVED");
    const drafts = schemas.filter(item => item.lifecycleStatus === "DRAFT");
    const byGrade = new Map<string, number>();
    approved.forEach(item => {
      const g = item.grade?.trim() ?? "";
      const label = g === "10" || g === "11" || g === "12" ? `Lớp ${g}` : "Chưa gắn lớp";
      byGrade.set(label, (byGrade.get(label) ?? 0) + 1);
    });
    const order = ["Lớp 10", "Lớp 11", "Lớp 12", "Chưa gắn lớp"];
    const slices: DonutSlice[] = order
      .filter(lbl => (byGrade.get(lbl) ?? 0) > 0)
      .map((lbl, idx) => ({
        label: lbl,
        value: byGrade.get(lbl) ?? 0,
        color: DONUT_COLORS[idx % DONUT_COLORS.length],
      }));
    return { approvedCount: approved.length, draftCount: drafts.length, slices };
  }, [schemas]);

  // Oldest first: who has waited longest is seen to first
  const waiting: Waiting[] = [
    ...(pendingResource.data?.items ?? []).map(item => ({ id: item.id, kind: "Mô phỏng chờ duyệt", title: item.title, by: item.sharedByName, createdAt: item.submittedAt ?? item.createdAt, to: "/reviewer/moderation" })),
    ...(complaintsResource.data?.items ?? []).map(item => ({ id: item.id, kind: "Khiếu nại", title: item.subject, by: item.senderName, createdAt: item.createdAt, to: "/reviewer/complaints" })),
  ].sort((a, b) => a.createdAt.localeCompare(b.createdAt)).slice(0, SHOWN_WAITING);
  const changes = (changesResource.data ?? []).slice(0, SHOWN_CHANGES);

  const known = (loading: boolean, value: number) => loading ? null : value;
  const waitingWork: Figure[] = [
    ...(access.canReview ? [{ art: "sim" as const, label: "Mô phỏng chờ duyệt", value: pendingModeration, attention: pendingModeration > 0, to: "/reviewer/moderation" }] : []),
    ...(canHandleComplaints ? [{ art: "work" as const, label: "Khiếu nại đang mở", value: openComplaints, attention: openComplaints > 0, to: "/reviewer/complaints" }] : []),
    ...(access.canEdit ? [
      { art: "law" as const, label: "Định luật cần rà soát", value: openGaps, attention: openGaps > 0, to: "/reviewer/gaps" },
      { art: "topic" as const, label: "Chủ đề còn nháp", value: known(schemasResource.loading, topicStats.draftCount), attention: topicStats.draftCount > 0, to: "/reviewer/topics" },
    ] : []),
  ];

  const failed = failedLoads(schemasResource, libraryCountsResource, complaintCountsResource, gapCountsResource, pendingResource, complaintsResource, changesResource);
  if (failed.length) return <div className={s.page}><LoadFailed title="Tổng quan" parts={failed} /></div>;
  return (
    <div className={s.page} data-testid="reviewer-dashboard" data-analytics="dashboard" data-dashboard-role="reviewer">
      {/* Calm Personal Hero */}
      <header className={s.hero}>
        <div className={s.heroText}>
          <h1 className={s.heroTitle}>Chào {shortGreetingName(name)}</h1>
        </div>

        <div className={s.heroRight}>
          <button
            type="button"
            className={s.iconBtn}
            onClick={refresh}
            disabled={refreshing}
            aria-label="Làm mới tổng quan"
            title="Làm mới tổng quan"
          >
            <ReloadIcon width={15} height={15} className={refreshing ? s.spin : undefined} />
          </button>
          {access.canEdit && (
            <button type="button" className={s.primaryBtn} onClick={() => onOpen("topics")}>
              Mở Chủ đề vật lý
            </button>
          )}
        <PageArt name="spring" /></div>
      </header>

      <Figures label="Việc đang chờ" items={waitingWork} />

      <div className={s.columns}>
        <div className={s.column}>
          {(access.canReview || canHandleComplaints) && (
            <section className={s.card} aria-labelledby="ov-waiting">
              <div className={s.cardHeader}><h2 className={s.cardTitle} id="ov-waiting">Chờ lâu nhất</h2></div>
              {pendingResource.loading || complaintsResource.loading
                ? <div className={s.cardLoading}><ShimmerRows rows={2} rowHeight={52} /></div>
                : <ul className={s.rows}>
                    {waiting.length === 0 && <li className={s.nothing}>Không có mô phỏng hay khiếu nại nào đang chờ.</li>}
                    {waiting.map(item => <li key={item.id}><Link to={item.to} className={s.row}>
                      <span className={s.rowThumb}><SimulationTopicThumb title={item.title} /></span>
                      <span className={s.rowText}>
                        <strong>{item.title}</strong>
                        <small>{[item.kind, item.by, timeAgo(item.createdAt)].filter(Boolean).join(" · ")}</small>
                      </span>
                      <SlaBadge createdAt={item.createdAt} />
                    </Link></li>)}
                  </ul>}
            </section>
          )}
          {access.canEdit && (
            <section className={s.card} aria-labelledby="ov-topics-grade">
              <div className={s.cardHeader}>
                <h2 className={s.cardTitle} id="ov-topics-grade">Chủ đề vật lý theo khối lớp</h2>
                <span style={{ fontSize: 12, color: "var(--gray-11)" }}>
                  {number(topicStats.approvedCount)} đang dùng · {number(topicStats.draftCount)} bản nháp
                </span>
              </div>
              <div style={{ padding: "14px 18px 18px" }}>
                <DonutChart
                  loading={schemasResource.loading}
                  slices={topicStats.slices}
                  centerValue={number(topicStats.approvedCount)}
                  centerLabel="đang dùng"
                  emptyText="Chưa có chủ đề vật lý nào được phê duyệt."
                />
              </div>
            </section>
          )}
        </div>
        {access.canEdit && (
          <section className={s.card} aria-labelledby="ov-changes">
            <div className={s.cardHeader}>
              <h2 className={s.cardTitle} id="ov-changes">Chủ đề thay đổi gần đây</h2>
              <Link to="/reviewer/topics?mode=history" className={s.cardLink}>Xem lịch sử</Link>
            </div>
            {changesResource.loading
              ? <div className={s.cardLoading}><ShimmerRows rows={SHOWN_CHANGES} rowHeight={40} /></div>
              : <ul className={s.rows}>
                  {changes.length === 0 && <li className={s.nothing}>Chưa có thay đổi nào.</li>}
                  {changes.map(entry => <li key={entry.id}><Link to={`/reviewer/topics?${new URLSearchParams({ schemaId: entry.schemaId, versionId: entry.schemaVersionId })}`} className={s.row}>
                    <i className={s.dot} style={{ background: CHANGES[entry.action]?.dot ?? "var(--gray-8)" }} aria-hidden="true" />
                    <span className={s.rowText}>
                      <strong>{entry.topicName}</strong>
                      <small>{[`v${entry.version}`, CHANGES[entry.action]?.label ?? "Cập nhật", entry.actorName].filter(Boolean).join(" · ")}</small>
                    </span>
                    <time className={s.when} dateTime={entry.createdAt}>{timeAgo(entry.createdAt)}</time>
                  </Link></li>)}
                </ul>}
          </section>
        )}
      </div>

    </div>
  );
}
