import { failedLoads } from "../../../shared/hooks/failedLoad";
import LoadFailed from "../../../shared/ui/LoadFailed";
import PageArt from "../../../shared/ui/PageArt";
import Figures, { type Figure } from "../../../shared/ui/Figures";
import { ShimmerBars, ShimmerChart, ShimmerRows } from "../../../shared/ui/Shimmer";
import { useMemo } from "react";
import { useNavigate } from "react-router-dom";
import { ReloadIcon } from "@radix-ui/react-icons";
import { useResource } from "../../../shared/hooks/operationsData";
import type { ReviewerAccess, ReviewerView } from "../model/reviewerAccess";
import s from "./ReviewerOverview.module.css";

type SchemaSummary = {
  id: string;
  schemaId: string;
  name: string;
  lifecycleStatus: string;
  grade?: string | null;
};

type PersonalUsageReport = {
  currentMonth: string;
  currentMonthTokens: number;
  currentMonthCalls: number;
  totalTokens: number;
  totalCalls: number;
  monthlyHistory: { month: string; tokens: number; calls: number }[];
  byModel?: { key: string; tokens: number; calls: number }[];
  bySchema: { key: string; label?: string; tokens: number; calls: number }[];
};

type LibraryCounts = { PENDING?: number; APPROVED?: number; FEATURED?: number; REJECTED?: number };
type ComplaintCounts = { open?: number; read?: number };
type GapCounts = { OPEN?: number };

type SandboxItem = {
  id: string;
  schemaId: string;
  topicName?: string | null;
  validationStatus?: string | null;
};

type DonutSlice = {
  label: string;
  value: number;
  color: string;
};

const DONUT_COLORS = ["#0d9488", "#6366f1", "#f59e0b", "#ec4899", "#0ea5e9", "#84cc16"];

const number = (value: number) => value.toLocaleString("vi-VN");

function shortGreetingName(name?: string): string {
  const parts = (name || "").trim().split(/\s+/).filter(Boolean);
  return parts.at(-1) ?? "bạn";
}

function monthShort(ym?: string): string {
  if (!ym) return "—";
  const [y, m] = ym.split("-");
  return y && m ? `T${Number(m)}/${y.slice(-2)}` : ym;
}

function monthFull(ym?: string): string {
  if (!ym) return "Tháng này";
  const [y, m] = ym.split("-");
  return y && m ? `Tháng ${Number(m)}/${y}` : ym;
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

      <div style={{ display: "flex", flexDirection: "column", gap: 7, flex: 1, minWidth: 150 }}>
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
  const navigate = useNavigate();
  const canHandleComplaints = access.canReview && !access.isManager;

  const usageResource = useResource<PersonalUsageReport>("/reviewer/ai-usage?month=ALL", access.canEdit);
  const schemasResource = useResource<SchemaSummary[]>("/reviewer/schemas/summary", access.canEdit);
  const sandboxResource = useResource<SandboxItem[]>("/reviewer/sandbox-simulations", access.canEdit);
  const libraryCountsResource = useResource<LibraryCounts>("/reviewer/library/counts", access.canReview);
  const complaintCountsResource = useResource<ComplaintCounts>("/support/complaints/counts", canHandleComplaints);
  const gapCountsResource = useResource<GapCounts>("/reviewer/law-gaps/counts", access.canEdit);

  const usage = usageResource.data;
  const schemas = useMemo(() => schemasResource.data ?? [], [schemasResource.data]);
  const sandboxes = useMemo(() => sandboxResource.data ?? [], [sandboxResource.data]);
  const pendingModeration = libraryCountsResource.data?.PENDING ?? 0;
  const openComplaints = (complaintCountsResource.data?.open ?? 0) + (complaintCountsResource.data?.read ?? 0);
  const openGaps = gapCountsResource.data?.OPEN ?? 0;

  const refreshing =
    usageResource.refreshing
    || schemasResource.refreshing
    || sandboxResource.refreshing
    || libraryCountsResource.refreshing
    || complaintCountsResource.refreshing
    || gapCountsResource.refreshing;
  const refresh = () => {
    void Promise.all([
      ...(access.canEdit ? [usageResource.refresh(), schemasResource.refresh(), sandboxResource.refresh(), gapCountsResource.refresh()] : []),
      ...(access.canReview ? [libraryCountsResource.refresh()] : []),
      ...(canHandleComplaints ? [complaintCountsResource.refresh()] : []),
    ]);
  };

  // Monthly vertical bar chart (up to 6 recent months, chronological left → right)
  const monthlyBars = useMemo(() => {
    const raw = (usage?.monthlyHistory ?? []).slice(0, 6).reverse();
    return raw;
  }, [usage?.monthlyHistory]);
  const maxMonthTokens = Math.max(1, ...monthlyBars.map(m => m.tokens));

  // Donut 1: Personal token share by Model (helps reviewer choose cost-effective models)
  const modelSlices = useMemo<DonutSlice[]>(() => {
    const used = (usage?.byModel ?? []).filter(b => b.tokens > 0);
    const shown = used.slice(0, 5).map((b, idx) => ({ label: b.key, value: b.tokens, color: DONUT_COLORS[idx] }));
    // the rest stays in the ring: without it the shares would not be of the total written at its centre
    const rest = used.slice(5).reduce((sum, b) => sum + b.tokens, 0);
    return rest > 0 ? [...shown, { label: `${used.length - 5} model khác`, value: rest, color: DONUT_COLORS[5] }] : shown;
  }, [usage?.byModel]);

  // Donut 2: Physics topics distribution by grade (active APPROVED topics)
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

  // Horizontal bar: Top topics tested by this reviewer
  const testedTopics = useMemo(() => {
    return (usage?.bySchema ?? []).filter(b => b.tokens > 0).slice(0, 5);
  }, [usage?.bySchema]);
  const maxTestedTokens = Math.max(1, ...testedTopics.map(t => t.tokens));

  const known = (loading: boolean, value: number) => loading ? null : value;
  const waitingWork: Figure[] = [
    ...(access.canReview ? [{ art: "sim" as const, label: "Mô phỏng chờ duyệt", value: pendingModeration, attention: pendingModeration > 0, to: "/reviewer/moderation" }] : []),
    ...(canHandleComplaints ? [{ art: "work" as const, label: "Khiếu nại đang mở", value: openComplaints, attention: openComplaints > 0, to: "/reviewer/complaints" }] : []),
    ...(access.canEdit ? [
      { art: "law" as const, label: "Định luật cần rà soát", value: openGaps, attention: openGaps > 0, to: "/reviewer/gaps" },
      { art: "topic" as const, label: "Chủ đề còn nháp", value: known(schemasResource.loading, topicStats.draftCount), attention: topicStats.draftCount > 0, to: "/reviewer/topics" },
    ] : []),
  ];

  const failed = failedLoads(usageResource, schemasResource, sandboxResource, libraryCountsResource, complaintCountsResource, gapCountsResource);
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

      {/* Personal Visual Charts Grid */}
      {access.canEdit && (
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, max(340px, 40%)), 1fr))", gap: 16, marginBottom: 16 }}>
          {/* Vertical Bar Chart: Personal Monthly Tokens */}
          <section className={s.card} aria-labelledby="ov-monthly-tokens">
            <div className={s.cardHeader}>
              <div>
                <h2 className={s.cardTitle} id="ov-monthly-tokens">Token AI của bạn theo tháng</h2>
                <p style={{ fontSize: 12, color: "var(--gray-11)", margin: "2px 0 0" }}>
                  {monthFull(usage?.currentMonth)}: {number(usage?.currentMonthTokens ?? 0)} token ({number(usage?.currentMonthCalls ?? 0)} lượt) · Tổng: {number(usage?.totalTokens ?? 0)}
                </p>
              </div>
              <button
                type="button"
                className={s.surfaceBtn}
                style={{ fontSize: 12, padding: "4px 10px" }}
                onClick={() => navigate("/reviewer/ai-usage")}
              >
                Chi tiết →
              </button>
            </div>
            <div style={{ padding: "12px 18px 18px" }}>
              {usageResource.loading && <ShimmerChart height={150} label="Đang tải số token theo tháng…" />}
              {!usageResource.loading && (monthlyBars.length === 0 ? (
                <p style={{ fontSize: 13, color: "var(--gray-11)", margin: 0 }}>
                  Chưa có lượt gọi AI kiểm thử nào từ tài khoản của bạn.
                </p>
              ) : (
                <div style={{ display: "flex", alignItems: "flex-end", gap: 14, height: 150, paddingTop: 18 }}>
                  {monthlyBars.map(item => {
                    const heightPct = Math.max(12, Math.round((item.tokens / maxMonthTokens) * 100));
                    const isCurrent = item.month === usage?.currentMonth;
                    return (
                      <div
                        key={item.month}
                        style={{ flex: 1, display: "flex", flexDirection: "column", alignItems: "center", gap: 6, height: "100%", justifyContent: "flex-end" }}
                        title={`${monthFull(item.month)}: ${number(item.tokens)} token (${number(item.calls)} lượt)`}
                      >
                        <span style={{ fontSize: 12, color: "var(--gray-11)", fontVariantNumeric: "tabular-nums" }}>
                          {item.tokens >= 1000 ? `${(item.tokens / 1000).toFixed(1)}k` : number(item.tokens)}
                        </span>
                        <div
                          style={{
                            width: "100%",
                            maxWidth: 44,
                            height: `${heightPct}%`,
                            borderRadius: "8px 8px 4px 4px",
                            background: isCurrent ? "#0d9488" : "#818cf8",
                            transition: "height 0.25s ease",
                          }}
                        />
                        <span style={{ fontSize: 12, color: "var(--gray-11)" }}>{monthShort(item.month)}</span>
                      </div>
                    );
                  })}
                </div>
              ))}
            </div>
          </section>

          {/* Donut Chart: Personal Token Share by Model */}
          <section className={s.card} aria-labelledby="ov-model-donut">
            <div className={s.cardHeader}>
              <h2 className={s.cardTitle} id="ov-model-donut">Phân bố Token theo Model của bạn</h2>
              <span style={{ fontSize: 12, color: "var(--gray-11)" }}>{number(usage?.totalCalls ?? 0)} lượt gọi</span>
            </div>
            <div style={{ padding: "14px 18px 18px" }}>
              <DonutChart
                loading={usageResource.loading}
                slices={modelSlices}
                centerValue={usage?.totalTokens ? (usage.totalTokens >= 1000 ? `${(usage.totalTokens / 1000).toFixed(1)}k` : number(usage.totalTokens)) : "0"}
                centerLabel="tổng token"
                emptyText="Chưa có dữ liệu model AI của tài khoản bạn."
              />
            </div>
          </section>

          {/* Donut Chart: Topics by Grade */}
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

          {/* Horizontal Bar Chart: Topics You Tested Most */}
          <section className={s.card} aria-labelledby="ov-tested-topics">
            <div className={s.cardHeader}>
              <h2 className={s.cardTitle} id="ov-tested-topics">Chủ đề bạn kiểm thử gần đây</h2>
              <span style={{ fontSize: 12, color: "var(--gray-11)" }}>
                {number(sandboxes.length)} mô phỏng đã lưu
              </span>
            </div>
            <div style={{ padding: "14px 18px 18px", display: "flex", flexDirection: "column", gap: 10 }}>
              {usageResource.loading && <ShimmerBars rows={3} label="Đang tải chủ đề đã kiểm thử…" />}
              {!usageResource.loading && (testedTopics.length === 0 ? (
                <p style={{ fontSize: 13, color: "var(--gray-11)", margin: 0 }}>
                  Chưa có chủ đề nào được chạy thử từ tài khoản của bạn.
                </p>
              ) : (
                testedTopics.map((item, idx) => (
                  <div key={item.key || idx} style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                    <div style={{ display: "flex", justifyContent: "space-between", gap: 8, fontSize: 12.5 }}>
                      <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                        {item.label || item.key || "Chủ đề khác"} ({number(item.calls)} lượt)
                      </span>
                      <span style={{ fontVariantNumeric: "tabular-nums", color: "var(--gray-11)" }}>
                        {number(item.tokens)} token
                      </span>
                    </div>
                    <div style={{ height: 7, borderRadius: 999, background: "var(--gray-3)", overflow: "hidden" }}>
                      <div
                        style={{
                          height: "100%",
                          borderRadius: 999,
                          background: idx === 0 ? "#0d9488" : "#6366f1",
                          width: `${Math.max(8, Math.round((item.tokens / maxTestedTokens) * 100))}%`,
                        }}
                      />
                    </div>
                  </div>
                ))
              ))}
            </div>
          </section>
        </div>
      )}

    </div>
  );
}
