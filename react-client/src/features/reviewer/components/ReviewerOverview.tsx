import { useMemo } from "react";
import { useNavigate } from "react-router-dom";
import { ReloadIcon } from "@radix-ui/react-icons";
import { useResource } from "../../../shared/hooks/operationsData";
import type { ReviewerAccess, ReviewerView } from "../model/reviewerAccess";
import { ReviewerSpringArt } from "./ReviewerSpringArt";
import s from "./ReviewerOverview.module.css";

type SchemaSummary = {
  id: string;
  schemaId: string;
  name: string;
  lifecycleStatus: string;
  definition?: { grade?: string | number } | null;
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
}: Readonly<{
  slices: DonutSlice[];
  centerValue: string;
  centerLabel: string;
  emptyText: string;
}>) {
  const total = slices.reduce((sum, item) => sum + item.value, 0);
  if (total <= 0) {
    return <p style={{ fontSize: 13, color: "var(--gray-10)", margin: "12px 0 0" }}>{emptyText}</p>;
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
          <span style={{ fontSize: 11, color: "var(--gray-10)", marginTop: 2 }}>{centerLabel}</span>
        </div>
      </div>

      <div style={{ display: "flex", flexDirection: "column", gap: 7, flex: 1, minWidth: 150 }}>
        {computedSlices.map(seg => (
          <div key={seg.label} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, fontSize: 12.5 }}>
            <span style={{ display: "inline-flex", alignItems: "center", gap: 7, minWidth: 0 }}>
              <span style={{ width: 9, height: 9, borderRadius: 999, background: seg.color, flexShrink: 0 }} />
              <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{seg.label}</span>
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
  const schemasResource = useResource<SchemaSummary[]>("/reviewer/schemas", access.canEdit);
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
    return (usage?.byModel ?? [])
      .filter(b => b.tokens > 0)
      .slice(0, 5)
      .map((b, idx) => ({
        label: b.key,
        value: b.tokens,
        color: DONUT_COLORS[idx % DONUT_COLORS.length],
      }));
  }, [usage?.byModel]);

  // Donut 2: Physics topics distribution by grade (active APPROVED topics)
  const topicStats = useMemo(() => {
    const approved = schemas.filter(item => item.lifecycleStatus === "APPROVED");
    const drafts = schemas.filter(item => item.lifecycleStatus === "DRAFT");
    const byGrade = new Map<string, number>();
    approved.forEach(item => {
      const g = item.definition?.grade != null ? String(item.definition.grade).trim() : "";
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

  const permissions: string[] = [];
  if (access.canReview) permissions.push("Kiểm duyệt nội dung");
  if (canHandleComplaints) permissions.push("Hỗ trợ giáo viên");
  if (access.canEdit) permissions.push("Biên soạn dữ liệu chuẩn");

  const quickLinks: Array<{
    title: string;
    desc: string;
    badge?: string;
    highlight?: "amber" | "indigo" | "teal";
    onClick: () => void;
  }> = [
    ...(access.canReview
      ? [
          {
            title: "Mô phỏng chờ duyệt",
            desc: pendingModeration > 0 ? "Có mô phỏng chia sẻ cộng đồng từ giáo viên cần duyệt" : "Chưa có yêu cầu duyệt mới",
            badge: pendingModeration > 0 ? `${number(pendingModeration)} chờ duyệt` : undefined,
            highlight: pendingModeration > 0 ? ("amber" as const) : undefined,
            onClick: () => onOpen("moderation"),
          },
        ]
      : []),
    ...(canHandleComplaints
      ? [
          {
            title: "Khiếu nại mô phỏng",
            desc: openComplaints > 0 ? "Có phản hồi từ giáo viên đang chờ xem" : "Không có khiếu nại mới",
            badge: openComplaints > 0 ? `${number(openComplaints)} đang mở` : undefined,
            highlight: openComplaints > 0 ? ("amber" as const) : undefined,
            onClick: () => onOpen("complaints"),
          },
        ]
      : []),
    ...(access.canEdit
      ? [
          {
            title: "Định luật cần rà soát",
            desc: openGaps > 0 ? "Định luật hệ thống gợi ý bổ sung thêm" : "Các định luật đang đầy đủ",
            badge: openGaps > 0 ? `${number(openGaps)} cần rà soát` : undefined,
            highlight: openGaps > 0 ? ("indigo" as const) : undefined,
            onClick: () => onOpen("gaps"),
          },
          {
            title: "Chủ đề vật lý",
            desc: `${number(topicStats.approvedCount)} đang dùng · ${number(topicStats.draftCount)} bản nháp`,
            badge: topicStats.draftCount > 0 ? `${number(topicStats.draftCount)} bản nháp` : undefined,
            highlight: topicStats.draftCount > 0 ? ("teal" as const) : undefined,
            onClick: () => onOpen("topics"),
          },
          {
            title: "Mô phỏng thử nghiệm",
            desc: `${number(sandboxes.length)} bản lưu cá nhân của bạn`,
            onClick: () => navigate("/reviewer/sandbox-simulations"),
          },
          {
            title: "Token AI cá nhân",
            desc: `${number(usage?.currentMonthTokens ?? 0)} token tháng này`,
            onClick: () => navigate("/reviewer/ai-usage"),
          },
        ]
      : []),
  ];

  return (
    <div className={s.page} data-testid="reviewer-dashboard" data-analytics="dashboard" data-dashboard-role="reviewer">
      {/* Calm Personal Hero */}
      <header className={s.hero}>
        <div className={s.heroText}>
          <h1 className={s.heroTitle}>Chào {shortGreetingName(name)},</h1>
          <p className={s.heroSub}>
            Tổng quan không gian làm việc cá nhân — theo dõi hoạt động biên soạn, thử nghiệm mô phỏng và mức dùng AI của riêng tài khoản bạn.
          </p>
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
          <ReviewerSpringArt />
        </div>
      </header>

      {/* Personal Visual Charts Grid */}
      {access.canEdit && (
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(340px, 1fr))", gap: 16, marginBottom: 16 }}>
          {/* Vertical Bar Chart: Personal Monthly Tokens */}
          <section className={s.card} aria-labelledby="ov-monthly-tokens">
            <div className={s.cardHeader}>
              <div>
                <h2 className={s.cardTitle} id="ov-monthly-tokens">Token AI của bạn theo tháng</h2>
                <p style={{ fontSize: 12, color: "var(--gray-10)", margin: "2px 0 0" }}>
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
              {monthlyBars.length === 0 ? (
                <p style={{ fontSize: 13, color: "var(--gray-10)", margin: 0 }}>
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
                        <span style={{ fontSize: 11, color: "var(--gray-11)", fontVariantNumeric: "tabular-nums" }}>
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
                        <span style={{ fontSize: 11.5, color: "var(--gray-10)" }}>{monthShort(item.month)}</span>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </section>

          {/* Donut Chart: Personal Token Share by Model */}
          <section className={s.card} aria-labelledby="ov-model-donut">
            <div className={s.cardHeader}>
              <h2 className={s.cardTitle} id="ov-model-donut">Phân bố Token theo Model của bạn</h2>
              <span style={{ fontSize: 12, color: "var(--gray-10)" }}>{number(usage?.totalCalls ?? 0)} lượt gọi</span>
            </div>
            <div style={{ padding: "14px 18px 18px" }}>
              <DonutChart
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
              <span style={{ fontSize: 12, color: "var(--gray-10)" }}>
                {number(topicStats.approvedCount)} đang dùng · {number(topicStats.draftCount)} bản nháp
              </span>
            </div>
            <div style={{ padding: "14px 18px 18px" }}>
              <DonutChart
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
              <span style={{ fontSize: 12, color: "var(--gray-10)" }}>
                {number(sandboxes.length)} mô phỏng đã lưu
              </span>
            </div>
            <div style={{ padding: "14px 18px 18px", display: "flex", flexDirection: "column", gap: 10 }}>
              {testedTopics.length === 0 ? (
                <p style={{ fontSize: 13, color: "var(--gray-10)", margin: 0 }}>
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
              )}
            </div>
          </section>
        </div>
      )}

      {/* Calm Quick Access Workspace Strip */}
      <section className={s.card} aria-labelledby="ov-shortcuts">
        <div className={s.cardHeader}>
          <h2 className={s.cardTitle} id="ov-shortcuts">Lối tắt không gian làm việc</h2>
          {permissions.length > 0 && (
            <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
              {permissions.map(perm => (
                <span key={perm} className={s.permBadge}>{perm}</span>
              ))}
            </div>
          )}
        </div>
        <div style={{ padding: "14px 18px 18px", display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 10 }}>
          {quickLinks.map(link => {
            const bg =
              link.highlight === "amber"
                ? "var(--amber-2)"
                : link.highlight === "indigo"
                  ? "var(--indigo-2)"
                  : link.highlight === "teal"
                    ? "var(--teal-2)"
                    : "var(--gray-2)";
            const border =
              link.highlight === "amber"
                ? "1px solid var(--amber-6)"
                : link.highlight === "indigo"
                  ? "1px solid var(--indigo-6)"
                  : link.highlight === "teal"
                    ? "1px solid var(--teal-6)"
                    : "1px solid var(--gray-4)";
            const pillBg =
              link.highlight === "amber"
                ? "var(--amber-4)"
                : link.highlight === "indigo"
                  ? "var(--indigo-4)"
                  : "var(--teal-4)";
            const pillColor =
              link.highlight === "amber"
                ? "var(--amber-12)"
                : link.highlight === "indigo"
                  ? "var(--indigo-12)"
                  : "var(--teal-12)";
            return (
              <button
                key={link.title}
                type="button"
                onClick={link.onClick}
                style={{
                  display: "flex",
                  flexDirection: "column",
                  alignItems: "flex-start",
                  gap: 4,
                  padding: "12px 14px",
                  borderRadius: 10,
                  border,
                  background: bg,
                  cursor: "pointer",
                  textAlign: "left",
                }}
              >
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", width: "100%", gap: 8 }}>
                  <span style={{ fontSize: 13.5, fontWeight: 600, color: "var(--gray-12)" }}>{link.title}</span>
                  {link.badge && (
                    <span
                      style={{
                        padding: "2px 8px",
                        borderRadius: 999,
                        fontSize: 11,
                        fontWeight: 600,
                        background: pillBg,
                        color: pillColor,
                        whiteSpace: "nowrap",
                      }}
                    >
                      {link.badge}
                    </span>
                  )}
                </div>
                <span style={{ fontSize: 12, color: "var(--gray-11)" }}>{link.desc}</span>
              </button>
            );
          })}
        </div>
      </section>
    </div>
  );
}
