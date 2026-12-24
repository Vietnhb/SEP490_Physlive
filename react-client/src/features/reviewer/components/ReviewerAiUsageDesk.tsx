import { useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Badge, Button, Card, Heading, Text, TextField } from "@radix-ui/themes";
import api from "../../../shared/api/client";
import { useAction, useResource } from "../../../shared/hooks/operationsData";
import { formatDate } from "../model/reviewerUtils";
import { ReviewerDialog } from "./ReviewerDialog";
import s from "./TopicsWorkspace.module.css";

type AiSettingsResponse = {
  configured: boolean;
  provider: string;
  baseUrl: string;
  maskedApiKey: string;
  textModel: string;
  visualModel: string;
};

type ProviderPreset = { label: string; baseUrl: string; keyHint: string; /** The models proposed for analysing a problem and for drawing it. */ reads: string; draws: string; suggestedModels: string[] };

const PROVIDER_PRESETS: Record<string, ProviderPreset> = {
  gemini: {
    label: "Google AI Studio (Gemini)",
    baseUrl: "https://generativelanguage.googleapis.com/v1beta/openai",
    keyHint: "Lấy API Key tại aistudio.google.com/api-keys",
    reads: "gemini-3.5-flash-lite",
    draws: "gemini-4-hydrogen",
    suggestedModels: ["gemini-4-hydrogen", "gemini-helium", "gemini-3.5-flash-lite", "gemini-3.1-flash-lite"],
  },
  anthropic: {
    label: "Anthropic (Claude)",
    baseUrl: "https://api.anthropic.com",
    keyHint: "Lấy API Key tại console.anthropic.com",
    reads: "claude-opus-5-5",
    draws: "claude-sonnet-5-5",
    suggestedModels: ["claude-opus-5-5", "claude-sonnet-5-5"],
  },
  openai_compatible: {
    label: "OpenAI / Groq / Tùy chỉnh",
    baseUrl: "https://api.openai.com/v1",
    keyHint: "Nhập API Key và địa chỉ máy chủ tương thích OpenAI",
    reads: "gpt-4.1",
    draws: "gpt-4.1-mini",
    suggestedModels: ["gpt-4.1", "gpt-4.1-mini"],
  },
  openrouter: {
    label: "OpenRouter",
    baseUrl: "https://openrouter.ai/api/v1",
    keyHint: "Lấy API Key tại openrouter.ai/keys",
    reads: "anthropic/claude-sonnet-4",
    draws: "google/gemini-2.5-pro",
    suggestedModels: ["anthropic/claude-sonnet-4", "google/gemini-2.5-pro"],
  },
};

const DEFAULT_PROVIDER = "gemini";

type MonthlyPoint = { month: string; tokens: number; calls: number };
type BucketStat = { key: string; label?: string; tokens: number; calls: number };
type OperationModelStat = { operation: string; modelName: string; avgTokens: number; totalTokens: number; calls: number };
type RecentEntry = {
  id: string;
  userName: string;
  operation: string;
  schemaId?: string | null;
  topicName?: string | null;
  schemaVersion?: string | null;
  schemaStatus?: string | null;
  provider?: string | null;
  modelName?: string | null;
  tokens: number;
  usageMonth: string;
  recordedAt: string;
};

type UsageReport = {
  selectedMonth: string;
  selectedProvider?: string;
  selectedModel?: string;
  currentMonth: string;
  monthlyBudget: number;
  selectedMonthTokens: number;
  selectedMonthCalls: number;
  currentMonthTokens: number;
  currentMonthCalls: number;
  totalTokens: number;
  totalCalls: number;
  availableProviders?: string[];
  availableModels?: string[];
  monthlyHistory: MonthlyPoint[];
  byProvider?: BucketStat[];
  byModel?: BucketStat[];
  byOperation: BucketStat[];
  bestModelByOperation?: OperationModelStat[];
  bySchema: BucketStat[];
  recent: RecentEntry[];
};

/** What the use was counted under: a provider of the list, one reached through a compatible address, or the system's own. */
function providerDisplay(key?: string | null): string {
  if (!key || key === "system") return "Mặc định hệ thống";
  if (key === "groq") return "Groq";
  return PROVIDER_PRESETS[key]?.label ?? key;
}

const num = (v: number) => v.toLocaleString("vi-VN");

function operationLabel(op: string): string {
  switch (op) {
    case "SANDBOX_MODEL": return "Phân tích đề";
    case "SANDBOX_SCENE": return "Dựng mô phỏng";
    case "SANDBOX_OCR": return "Đọc ảnh đề";
    case "SANDBOX_EXTRACT_MODEL": return "Trích xuất chủ đề (AI)";
    case "SANDBOX_EXTRACT_OCR": return "Đọc ảnh tài liệu";
    case "MODEL": return "Phân tích đề";
    case "SCENE": return "Dựng mô phỏng";
    case "OCR": return "Đọc ảnh đề";
    case "ROUTE": return "Định tuyến chủ đề";
    default: return op;
  }
}

function schemaStatusBadge(status?: string | null) {
  if (status === "APPROVED") return <Badge color="green" variant="soft" size="1">Đang dùng</Badge>;
  if (status === "DRAFT") return <Badge color="amber" variant="soft" size="1">Bản nháp</Badge>;
  if (status === "RETIRED") return <Badge color="gray" variant="soft" size="1">Ngừng dùng</Badge>;
  if (status === "UNSAVED_DRAFT") return <Badge color="amber" variant="outline" size="1">Nháp chưa lưu</Badge>;
  if (status === "DELETED") return <Badge color="red" variant="soft" size="1">Bản nháp đã xóa</Badge>;
  return null;
}

function monthLabel(ym: string): string {
  if (ym === "ALL") return "Tất cả thời gian";
  const [y, m] = ym.split("-");
  return y && m ? `Tháng ${Number(m)}/${y}` : ym;
}

function BarRow({ label, sub, value, max, accent = false, tag }: Readonly<{
  label: string;
  sub?: string;
  value: number;
  max: number;
  accent?: boolean;
  tag?: string;
}>) {
  const pct = max > 0 ? Math.max(6, Math.round((value / max) * 100)) : 0;
  return (
    <div className={s.hrow}>
      <div className={s.hrowTop} style={{ gap: 8 }}>
        <span style={{ display: "flex", alignItems: "center", gap: 6, minWidth: 0 }}>
          <span title={label} style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{label}</span>
          {sub && <span style={{ color: "var(--gray-10)", fontSize: 12, whiteSpace: "nowrap" }}>{sub}</span>}
          {tag && <Badge color="teal" variant="soft" size="1">{tag}</Badge>}
        </span>
        <span style={{ fontVariantNumeric: "tabular-nums", fontWeight: 500, whiteSpace: "nowrap" }}>{num(value)}</span>
      </div>
      <div className={s.barTrack}>
        <i className={`${s.barFill} ${accent ? s.barFillFirst : ""}`} style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

export function ReviewerAiUsageDesk() {
  const [searchParams, setSearchParams] = useSearchParams();
  const [activeTab, setActiveTab] = useState<"history" | "analytics">("history");
  const [settingsOpen, setSettingsOpen] = useState(() => searchParams.get("setup") === "1");
  const [selectedMonth, setSelectedMonth] = useState<string>("");
  const [selectedProvider, setSelectedProvider] = useState<string>("ALL");
  const [selectedModel, setSelectedModel] = useState<string>("ALL");
  const [selectedOp, setSelectedOp] = useState<string>("ALL");
  const [historyQuery, setHistoryQuery] = useState<string>("");
  const [page, setPage] = useState<number>(1);
  const [pageSize, setPageSize] = useState<number>(10);

  const queryParams = new URLSearchParams();
  if (selectedMonth) queryParams.set("month", selectedMonth);
  if (selectedProvider && selectedProvider !== "ALL") queryParams.set("provider", selectedProvider);
  if (selectedModel && selectedModel !== "ALL") queryParams.set("model", selectedModel);
  const qs = queryParams.toString();
  const endpoint = qs ? `/reviewer/ai-usage?${qs}` : "/reviewer/ai-usage";
  const resource = useResource<UsageReport>(endpoint);
  const settingsResource = useResource<AiSettingsResponse>("/reviewer/ai-settings");
  const settingsAction = useAction();
  const data = resource.data;

  const closeSettingsModal = () => {
    setSettingsOpen(false);
    if (searchParams.get("setup")) {
      const next = new URLSearchParams(searchParams);
      next.delete("setup");
      setSearchParams(next, { replace: true });
    }
  };

  const [draft, setDraft] = useState<{
    provider?: string;
    baseUrl?: string;
    textModel?: string;
    visualModel?: string;
  }>({});
  const [apiKeyInput, setApiKeyInput] = useState("");

  const savedCfg = settingsResource.data;
  const provider = draft.provider ?? (savedCfg?.provider || DEFAULT_PROVIDER);
  const currentPreset = PROVIDER_PRESETS[provider] ?? PROVIDER_PRESETS[DEFAULT_PROVIDER];
  const baseUrl = draft.baseUrl ?? (savedCfg?.baseUrl || currentPreset.baseUrl);
  const textModel = draft.textModel ?? (savedCfg?.textModel || currentPreset.reads);
  const visualModel = draft.visualModel ?? (savedCfg?.visualModel || currentPreset.draws);

  const setBaseUrl = (val: string) => setDraft(prev => ({ ...prev, baseUrl: val }));
  const setTextModel = (val: string) => setDraft(prev => ({ ...prev, textModel: val }));
  const setVisualModel = (val: string) => setDraft(prev => ({ ...prev, visualModel: val }));

  const handleProviderChange = (nextProvider: string) => {
    const preset = PROVIDER_PRESETS[nextProvider];
    setDraft(prev => ({
      ...prev,
      provider: nextProvider,
      baseUrl: preset ? preset.baseUrl : prev.baseUrl,
      textModel: preset?.reads ?? prev.textModel,
      visualModel: preset?.draws ?? prev.visualModel,
    }));
  };

  const saveSettings = async () => {
    const ok = await settingsAction.run(async () => {
      const response = await api.put<AiSettingsResponse>("/reviewer/ai-settings", {
        provider,
        baseUrl: baseUrl.trim(),
        apiKey: apiKeyInput.trim(),
        textModel: textModel.trim(),
        visualModel: visualModel.trim(),
      });
      settingsResource.setData(response.data);
      setDraft({});
      setApiKeyInput("");
    }, "Đã lưu cấu hình API Key & Model cá nhân cho Sandbox.");
    if (ok) void settingsResource.refresh();
  };

  const clearSettings = async () => {
    const ok = await settingsAction.run(async () => {
      await api.delete("/reviewer/ai-settings");
      settingsResource.setData({
        configured: false,
        provider: "",
        baseUrl: "",
        maskedApiKey: "",
        textModel: "",
        visualModel: "",
      });
      setDraft({});
      setApiKeyInput("");
    }, "Đã xóa API Key cá nhân. Bạn cần nhập lại API Key để tiếp tục chạy thử mô phỏng trong Sandbox.");
    if (ok) void settingsResource.refresh();
  };


  const monthChoices = useMemo(() => {
    const set = new Set<string>();
    if (data?.currentMonth) set.add(data.currentMonth);
    (data?.monthlyHistory ?? []).forEach(p => set.add(p.month));
    return Array.from(set).sort((a, b) => b.localeCompare(a));
  }, [data]);

  const activeMonth = selectedMonth || data?.selectedMonth || data?.currentMonth || "";

  const filteredRecent = useMemo(() => {
    const q = historyQuery.trim().toLowerCase();
    return (data?.recent ?? []).filter(row => {
      if (selectedOp !== "ALL" && row.operation !== selectedOp) return false;
      if (!q) return true;
      const hay = [row.topicName, row.schemaId, row.schemaVersion, row.userName, row.modelName, providerDisplay(row.provider)]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      return hay.includes(q);
    });
  }, [data?.recent, selectedOp, historyQuery]);

  // Keep KPI totals strictly synced with ALL active filters (month, provider, model, operation, search)
  const hasClientFilter = selectedOp !== "ALL" || Boolean(historyQuery.trim());
  const filteredTotalTokens = hasClientFilter
    ? filteredRecent.reduce((sum, r) => sum + r.tokens, 0)
    : (data?.selectedMonthTokens ?? 0);
  const filteredTotalCalls = hasClientFilter
    ? filteredRecent.length
    : (data?.selectedMonthCalls ?? 0);
  const avgTokensPerCall = filteredTotalCalls > 0 ? Math.round(filteredTotalTokens / filteredTotalCalls) : 0;

  // Compute cheapest model (fewest avg tokens per call) for each operation
  const bestModelPerOp = useMemo<OperationModelStat[]>(() => {
    if (!hasClientFilter && data?.bestModelByOperation) {
      return data.bestModelByOperation;
    }
    const byOp = new Map<string, Map<string, { tokens: number; calls: number }>>();
    filteredRecent.forEach(r => {
      const m = r.modelName?.trim();
      if (!m) return;
      let opMap = byOp.get(r.operation);
      if (!opMap) {
        opMap = new Map();
        byOp.set(r.operation, opMap);
      }
      const cur = opMap.get(m) ?? { tokens: 0, calls: 0 };
      cur.tokens += r.tokens;
      cur.calls += 1;
      opMap.set(m, cur);
    });
    const out: OperationModelStat[] = [];
    byOp.forEach((opMap, op) => {
      let best: OperationModelStat | null = null;
      opMap.forEach((v, m) => {
        const avg = v.calls > 0 ? Math.round(v.tokens / v.calls) : v.tokens;
        if (!best || avg < best.avgTokens) {
          best = { operation: op, modelName: m, avgTokens: avg, totalTokens: v.tokens, calls: v.calls };
        }
      });
      if (best) out.push(best);
    });
    return out.sort((a, b) => a.avgTokens - b.avgTokens);
  }, [data?.bestModelByOperation, filteredRecent, hasClientFilter]);

  const opStats = useMemo(() => {
    const source = hasClientFilter
      ? (() => {
          const map = new Map<string, { tokens: number; calls: number }>();
          filteredRecent.forEach(r => {
            const cur = map.get(r.operation) ?? { tokens: 0, calls: 0 };
            cur.tokens += r.tokens;
            cur.calls += 1;
            map.set(r.operation, cur);
          });
          return Array.from(map.entries()).map(([key, v]) => ({
            key,
            label: operationLabel(key),
            tokens: v.tokens,
            calls: v.calls,
            avg: v.calls > 0 ? Math.round(v.tokens / v.calls) : 0,
          }));
        })()
      : (data?.byOperation ?? []).map(b => ({
          key: b.key,
          label: operationLabel(b.key),
          tokens: b.tokens,
          calls: b.calls,
          avg: b.calls > 0 ? Math.round(b.tokens / b.calls) : 0,
        }));
    return source.sort((a, b) => b.tokens - a.tokens);
  }, [data?.byOperation, filteredRecent, hasClientFilter]);

  const totalPages = Math.max(1, Math.ceil(filteredRecent.length / pageSize));
  const currentPage = Math.min(page, totalPages);
  const visibleRecent = filteredRecent.slice((currentPage - 1) * pageSize, currentPage * pageSize);
  const hasActiveFilter = selectedProvider !== "ALL" || selectedModel !== "ALL" || selectedOp !== "ALL" || Boolean(historyQuery.trim());

  const resetFilters = () => {
    setSelectedProvider("ALL");
    setSelectedModel("ALL");
    setSelectedOp("ALL");
    setHistoryQuery("");
    setPage(1);
  };

  const maxMonthTokens = Math.max(1, ...(data?.monthlyHistory ?? []).map(m => m.tokens));
  const maxModelTokens = Math.max(1, ...(data?.byModel ?? []).map(m => m.tokens));
  const maxProviderTokens = Math.max(1, ...(data?.byProvider ?? []).map(m => m.tokens));
  const maxOpTokens = Math.max(1, ...opStats.map(o => o.tokens));
  const maxSchemaTokens = Math.max(1, ...(data?.bySchema ?? []).map(x => x.tokens));

  return (
    <div className={s.page}>
      <header className={s.heading}>
        <div className={s.headingCopy}>
          <h1 className={s.title}>Token AI cá nhân</h1>
          <p className={s.sub}>
            Thống kê chi phí token riêng của tài khoản bạn khi kiểm thử chủ đề — tách biệt hoàn toàn với tài khoản khác và trường học.
          </p>
        </div>
        <div className={s.headingRight} style={{ gap: 8, flexWrap: "wrap" }}>
          <select
            className={s.gradeSelect}
            style={{ maxWidth: 168 }}
            aria-label="Chọn tháng thống kê token"
            value={activeMonth}
            onChange={e => { setSelectedMonth(e.target.value); setPage(1); }}
          >
            <option value="ALL">Tất cả thời gian</option>
            {monthChoices.map(ym => (
              <option key={ym} value={ym}>{monthLabel(ym)}</option>
            ))}
          </select>

          <Button
            type="button"
            variant={settingsResource.data?.configured ? "soft" : "solid"}
            color={settingsResource.data?.configured ? "teal" : "amber"}
            size="2"
            onClick={() => setSettingsOpen(true)}
          >
            {settingsResource.data?.configured
              ? `Cấu hình AI (${settingsResource.data.maskedApiKey})`
              : "Kết nối API Key cá nhân"}
          </Button>

          <Button
            type="button"
            variant="soft"
            color="gray"
            size="2"
            disabled={resource.refreshing}
            onClick={() => void resource.refresh()}
          >
            {resource.refreshing ? "Đang tải…" : "Làm mới"}
          </Button>
        </div>
      </header>

      {resource.error && (
        <div className="reviewer-note reviewer-note-danger" role="alert" style={{ marginBottom: 16 }}>
          Không thể tải thống kê token AI nội bộ. Vui lòng thử lại.
        </div>
      )}

      {/* 3 Clean, Filter-Synced KPI Cards */}
      <section className={s.stats} style={{ gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))" }} aria-label="Tổng quan token theo bộ lọc">
        <article className={`${s.stat} ${s.statMint}`}>
          <span className={s.statLabel}>
            {hasActiveFilter ? "Tổng token theo bộ lọc" : `Tổng token · ${monthLabel(activeMonth || "ALL")}`}
          </span>
          <strong className={s.statVal}>{num(filteredTotalTokens)}</strong>
          <span className={s.statHint}>
            {num(filteredTotalCalls)} lượt gọi từ tài khoản của bạn
          </span>
        </article>

        <article className={`${s.stat} ${s.statLav}`}>
          <span className={s.statLabel}>Trung bình mỗi lượt gọi</span>
          <strong className={s.statVal}>{filteredTotalCalls > 0 ? num(avgTokensPerCall) : "—"}</strong>
          <span className={s.statHint}>
            {filteredTotalCalls > 0 ? "token / lượt trong phạm vi đang lọc" : "Chưa có lượt gọi trong phạm vi lọc"}
          </span>
        </article>

        <article className={`${s.stat} ${s.statLav}`}>
          <span className={s.statLabel}>Model ít token nhất theo công đoạn</span>
          {bestModelPerOp.length === 0 ? (
            <span className={s.statHint} style={{ marginTop: 6 }}>Chưa có dữ liệu so sánh model</span>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: 4, marginTop: 6, fontSize: 12.5 }}>
              {bestModelPerOp.slice(0, 3).map(item => (
                <div key={item.operation} style={{ display: "flex", justifyContent: "space-between", gap: 8 }}>
                  <span style={{ color: "var(--gray-11)", whiteSpace: "nowrap" }}>{operationLabel(item.operation)}:</span>
                  <span title={item.modelName} style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", fontVariantNumeric: "tabular-nums" }}>
                    {item.modelName} (~{num(item.avgTokens)}/lượt)
                  </span>
                </div>
              ))}
            </div>
          )}
        </article>
      </section>

      {/* Clean View Switcher: Lịch sử vs Phân tích & Biểu đồ */}
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 10, marginBottom: 14 }}>
        <fieldset className={s.seg} data-ui="group" aria-label="Chế độ hiển thị Token AI">
          <button
            type="button"
            className={s.segItem}
            aria-pressed={activeTab === "history"}
            onClick={() => setActiveTab("history")}
          >
            Lịch sử chạy thử ({num(filteredRecent.length)})
          </button>
          <button
            type="button"
            className={s.segItem}
            aria-pressed={activeTab === "analytics"}
            onClick={() => setActiveTab("analytics")}
          >
            Phân tích & Biểu đồ
          </button>
        </fieldset>
        <Text size="1" color="gray">
          Lưu ý: Token đã tiêu luôn được giữ lại trong thống kê kể cả khi bản nháp sau đó bị xóa.
        </Text>
      </div>

      {activeTab === "history" ? (
        <section className={s.card}>
          <div className={s.toolbar}>
            <div className={s.searchWrap}>
              <svg className={s.searchIcon} width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <circle cx="11" cy="11" r="7" /><path d="m21 21-4.3-4.3" />
              </svg>
              <input
                type="search"
                className={s.searchInput}
                aria-label="Tìm trong lịch sử token"
                placeholder="Tìm chủ đề, model, nhà cung cấp…"
                value={historyQuery}
                onChange={e => { setHistoryQuery(e.target.value); setPage(1); }}
              />
            </div>
            <select
              className={s.gradeSelect}
              style={{ maxWidth: 190, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}
              aria-label="Lọc theo nhà cung cấp AI"
              value={selectedProvider}
              onChange={e => { setSelectedProvider(e.target.value); setSelectedModel("ALL"); setPage(1); }}
            >
              <option value="ALL">Tất cả nhà cung cấp</option>
              {(data?.availableProviders ?? []).map(p => (
                <option key={p} value={p}>{providerDisplay(p)}</option>
              ))}
            </select>
            <select
              className={s.gradeSelect}
              style={{ maxWidth: 190, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}
              aria-label="Lọc theo model AI"
              value={selectedModel}
              onChange={e => { setSelectedModel(e.target.value); setPage(1); }}
            >
              <option value="ALL">Tất cả model</option>
              {(data?.availableModels ?? []).map(m => (
                <option key={m} value={m} title={m}>{m.length > 28 ? `${m.slice(0, 28)}…` : m}</option>
              ))}
            </select>
            <select
              className={s.gradeSelect}
              style={{ maxWidth: 185 }}
              aria-label="Lọc theo công đoạn"
              value={selectedOp}
              onChange={e => { setSelectedOp(e.target.value); setPage(1); }}
            >
              <option value="ALL">Tất cả công đoạn</option>
              <option value="SANDBOX_MODEL">Phân tích đề</option>
              <option value="SANDBOX_SCENE">Dựng mô phỏng</option>
              <option value="SANDBOX_OCR">Đọc ảnh đề</option>
              <option value="SANDBOX_EXTRACT_MODEL">Trích xuất chủ đề (AI)</option>
            </select>
            {hasActiveFilter && (
              <Button type="button" variant="ghost" color="gray" size="2" onClick={resetFilters}>
                Xóa lọc
              </Button>
            )}
          </div>
          <div className={s.scroll}>
            <table className={s.table}>
              <thead>
                <tr>
                  <th>Thời gian</th>
                  <th>Chủ đề & Trạng thái</th>
                  <th>Nhà cung cấp / Model</th>
                  <th>Công đoạn</th>
                  <th style={{ textAlign: "right" }}>Token</th>
                </tr>
              </thead>
              <tbody>
                {visibleRecent.map(row => (
                  <tr key={row.id}>
                    <td>{formatDate(row.recordedAt)}</td>
                    <td>
                      {row.topicName || row.schemaId ? (
                        <div>
                          <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                            <span style={{ fontWeight: 500 }}>
                              {row.topicName || row.schemaId}
                              {row.schemaVersion ? ` · v${row.schemaVersion}` : ""}
                            </span>
                            {schemaStatusBadge(row.schemaStatus)}
                          </div>
                          {row.schemaId && row.topicName && row.topicName !== row.schemaId && (
                            <span className={s.codeMono}>{row.schemaId}</span>
                          )}
                        </div>
                      ) : "—"}
                    </td>
                    <td>
                      <div style={{ fontSize: 13 }}>{providerDisplay(row.provider)}</div>
                      {row.modelName && (
                        <span
                          className={s.codeMono}
                          title={row.modelName}
                          style={{ display: "inline-block", maxWidth: 210, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}
                        >
                          {row.modelName}
                        </span>
                      )}
                    </td>
                    <td><Badge color="gray" variant="soft">{operationLabel(row.operation)}</Badge></td>
                    <td style={{ textAlign: "right", fontVariantNumeric: "tabular-nums", fontWeight: 500 }}>
                      {num(row.tokens)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!resource.loading && filteredRecent.length === 0 && (
              <p className={s.empty}>
                {hasActiveFilter ? "Không có lượt gọi AI nào khớp với bộ lọc hiện tại." : "Chưa có lượt gọi AI nội bộ nào trong kỳ này."}
              </p>
            )}
          </div>
          {filteredRecent.length > 0 && (
            <footer className={s.pager}>
              <span>
                Hiển thị {(currentPage - 1) * pageSize + 1}–{Math.min(currentPage * pageSize, filteredRecent.length)} / {filteredRecent.length} lượt
              </span>
              <div className={s.pagerActions}>
                <select
                  className={s.selectSm}
                  aria-label="Số dòng mỗi trang"
                  value={String(pageSize)}
                  onChange={e => { setPageSize(Number(e.target.value)); setPage(1); }}
                >
                  {[5, 10, 20].map(val => <option key={val} value={val}>Hiển thị {val} dòng</option>)}
                </select>
                <button type="button" className={s.surfaceBtn} disabled={currentPage <= 1} onClick={() => setPage(p => Math.max(1, p - 1))}>
                  ← Trước
                </button>
                <button type="button" className={s.surfaceBtn} disabled={currentPage >= totalPages} onClick={() => setPage(p => Math.min(totalPages, p + 1))}>
                  Sau →
                </button>
              </div>
            </footer>
          )}
        </section>
      ) : (
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(320px, 1fr))", gap: 16 }}>
          <Card size="2">
            <Heading as="h3" size="3" mb="3">Theo Model AI</Heading>
            {(data?.byModel?.length ?? 0) === 0 ? (
              <Text size="2" color="gray">Chưa có dữ liệu.</Text>
            ) : (
              <div className={s.hbars}>
                {(data?.byModel ?? []).map((item, idx) => (
                  <BarRow
                    key={item.key}
                    label={item.key}
                    sub={`(${num(item.calls)} lượt)`}
                    value={item.tokens}
                    max={maxModelTokens}
                    accent={idx === 0}
                  />
                ))}
              </div>
            )}
          </Card>

          <Card size="2">
            <Heading as="h3" size="3" mb="3">Model ít token nhất theo từng công đoạn</Heading>
            {bestModelPerOp.length === 0 ? (
              <Text size="2" color="gray">Chưa có dữ liệu.</Text>
            ) : (
              <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                {bestModelPerOp.map(item => (
                  <div
                    key={item.operation}
                    style={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      gap: 10,
                      padding: "8px 10px",
                      borderRadius: 8,
                      background: "var(--gray-2)",
                      fontSize: 13,
                    }}
                  >
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontWeight: 500 }}>{operationLabel(item.operation)}</div>
                      <span className={s.codeMono} title={item.modelName}>{item.modelName}</span>
                    </div>
                    <div style={{ textAlign: "right", whiteSpace: "nowrap", fontVariantNumeric: "tabular-nums" }}>
                      <Badge color="teal" variant="soft" size="1">~{num(item.avgTokens)} / lượt</Badge>
                      <div style={{ fontSize: 11, color: "var(--gray-10)", marginTop: 2 }}>{num(item.calls)} lượt</div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </Card>

          <Card size="2">
            <Heading as="h3" size="3" mb="3">Theo Công đoạn (tổng token)</Heading>
            {opStats.length === 0 ? (
              <Text size="2" color="gray">Chưa có dữ liệu.</Text>
            ) : (
              <div className={s.hbars}>
                {opStats.map((item, idx) => (
                  <BarRow
                    key={item.key}
                    label={item.label}
                    sub={`(~${num(item.avg)}/lượt · ${num(item.calls)} lượt)`}
                    value={item.tokens}
                    max={maxOpTokens}
                    accent={idx === 0}
                  />
                ))}
              </div>
            )}
          </Card>

          <Card size="2">
            <Heading as="h3" size="3" mb="3">Theo Nhà cung cấp</Heading>
            {(data?.byProvider?.length ?? 0) === 0 ? (
              <Text size="2" color="gray">Chưa có dữ liệu.</Text>
            ) : (
              <div className={s.hbars}>
                {(data?.byProvider ?? []).map((item, idx) => (
                  <BarRow
                    key={item.key}
                    label={providerDisplay(item.key)}
                    sub={`(${num(item.calls)} lượt)`}
                    value={item.tokens}
                    max={maxProviderTokens}
                    accent={idx === 0}
                  />
                ))}
              </div>
            )}
          </Card>

          <Card size="2">
            <Heading as="h3" size="3" mb="3">Theo từng tháng (12 tháng gần nhất)</Heading>
            {(data?.monthlyHistory?.length ?? 0) === 0 ? (
              <Text size="2" color="gray">Chưa có dữ liệu.</Text>
            ) : (
              <div className={s.hbars}>
                {(data?.monthlyHistory ?? []).map(item => (
                  <BarRow
                    key={item.month}
                    label={monthLabel(item.month)}
                    sub={`(${num(item.calls)} lượt)`}
                    value={item.tokens}
                    max={maxMonthTokens}
                    accent={item.month === data?.currentMonth}
                  />
                ))}
              </div>
            )}
          </Card>

          <Card size="2">
            <Heading as="h3" size="3" mb="3">Theo Chủ đề kiểm thử</Heading>
            {(data?.bySchema?.length ?? 0) === 0 ? (
              <Text size="2" color="gray">Chưa có dữ liệu.</Text>
            ) : (
              <div className={s.hbars}>
                {(data?.bySchema ?? []).slice(0, 8).map((item, idx) => (
                  <BarRow
                    key={item.key || "_none"}
                    label={item.label || item.key || "Không gắn chủ đề"}
                    sub={`(${num(item.calls)} lượt)`}
                    value={item.tokens}
                    max={maxSchemaTokens}
                    accent={idx === 0}
                  />
                ))}
              </div>
            )}
          </Card>
        </div>
      )}

      {settingsOpen && (
        <ReviewerDialog title="Kết nối AI cá nhân cho kiểm thử mô phỏng" wide showClose onClose={closeSettingsModal}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, marginBottom: 12 }}>
            <Text size="2" color="gray">
              Nhập API Key riêng của bạn để chạy thử mô phỏng và trích xuất chủ đề bằng AI. Khóa được mã hóa bảo mật và chỉ áp dụng cho tài khoản này.
            </Text>
            {settingsResource.data?.configured ? (
              <Badge color="green" variant="soft">Đã kết nối ({settingsResource.data.maskedApiKey})</Badge>
            ) : (
              <Badge color="amber" variant="soft">Chưa kết nối</Badge>
            )}
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))", gap: 12, marginBottom: 12 }}>
            <label className="reviewer-field">
              <span>Nhà cung cấp AI</span>
              <select
                className={s.gradeSelect}
                style={{ width: "100%" }}
                value={provider}
                onChange={e => handleProviderChange(e.target.value)}
              >
                {Object.entries(PROVIDER_PRESETS).map(([key, item]) => (
                  <option key={key} value={key}>{item.label}</option>
                ))}
              </select>
            </label>
            <label className="reviewer-field">
              <span>API Key cá nhân</span>
              <TextField.Root
                size="2"
                type="password"
                value={apiKeyInput}
                onChange={e => setApiKeyInput(e.target.value)}
                placeholder={settingsResource.data?.configured ? `Đã lưu (${settingsResource.data.maskedApiKey}) — để trống nếu giữ nguyên` : "Dán API Key của bạn vào đây…"}
              />
              <Text size="1" color="gray">{currentPreset.keyHint}</Text>
            </label>
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))", gap: 12, marginBottom: 10 }}>
            <label className="reviewer-field">
              <span>Model phân tích đề</span>
              <TextField.Root size="2" value={textModel} onChange={e => setTextModel(e.target.value)} placeholder={currentPreset.reads} />
              <Text size="1" color="gray">
                Nhập nhiều model cách nhau bằng dấu phẩy (<strong>,</strong>) theo thứ tự ưu tiên — nếu model trước bận, hệ thống tự chuyển sang model kế tiếp.
              </Text>
            </label>
            <label className="reviewer-field">
              <span>Model dựng mô phỏng</span>
              <TextField.Root size="2" value={visualModel} onChange={e => setVisualModel(e.target.value)} placeholder={currentPreset.suggestedModels.join(", ")} />
              <Text size="1" color="gray">
                Đặt model mạnh hơn ở đầu, thêm model dự phòng sau dấu phẩy (<strong>,</strong>).
              </Text>
            </label>
          </div>
          <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 6, marginBottom: 12 }}>
            <Text size="1" color="gray">Thêm nhanh vào Model dựng mô phỏng:</Text>
            {currentPreset.suggestedModels.map(m => (
              <Button
                key={m}
                type="button"
                size="1"
                variant="soft"
                color="gray"
                onClick={() => {
                  const existing = visualModel.split(",").map(x => x.trim()).filter(Boolean);
                  if (existing.includes(m)) return;
                  setVisualModel(existing.length > 0 ? `${existing.join(", ")}, ${m}` : m);
                }}
              >
                + {m}
              </Button>
            ))}
          </div>
          <details style={{ marginBottom: 10 }} open={provider === "openai_compatible"}>
            <summary style={{ cursor: "pointer", fontSize: 12.5, color: "var(--gray-10)", fontWeight: 500 }}>
              Tùy chọn nâng cao (Địa chỉ API / Base URL)
            </summary>
            <div style={{ marginTop: 8 }}>
              <label className="reviewer-field">
                <span>Base URL</span>
                <TextField.Root size="2" value={baseUrl} onChange={e => setBaseUrl(e.target.value)} placeholder="https://..." />
                <Text size="1" color="gray">Tự động điền sẵn theo nhà cung cấp; chỉ cần sửa nếu bạn dùng máy chủ proxy riêng.</Text>
              </label>
            </div>
          </details>
          {settingsAction.feedback}
          <div style={{ display: "flex", flexWrap: "wrap", gap: 8, justifyContent: "flex-end", marginTop: 12 }}>
            {settingsResource.data?.configured && (
              <Button type="button" variant="soft" color="red" size="2" disabled={settingsAction.busy} onClick={() => void clearSettings()}>
                Ngắt kết nối key
              </Button>
            )}
            <Button type="button" size="2" disabled={settingsAction.busy} onClick={() => void saveSettings()}>
              {settingsAction.busy ? "Đang lưu…" : "Lưu cấu hình"}
            </Button>
          </div>
        </ReviewerDialog>
      )}
    </div>
  );
}
