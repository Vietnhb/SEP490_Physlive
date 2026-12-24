import { useEffect, useMemo, useState } from "react";
import { Badge, Button, Card, Heading, Text, TextField } from "@radix-ui/themes";
import api from "../../../shared/api/client";
import { useAction, useResource } from "../../../shared/hooks/operationsData";
import { formatDate } from "../model/reviewerUtils";
import s from "./TopicsWorkspace.module.css";

type AiSettingsResponse = {
  configured: boolean;
  provider: string;
  baseUrl: string;
  maskedApiKey: string;
  textModel: string;
  visualModel: string;
};

const PROVIDER_PRESETS: Record<string, { label: string; baseUrl: string; suggestedModels: string[] }> = {
  gemini: {
    label: "Google AI Studio (Gemini)",
    baseUrl: "https://generativelanguage.googleapis.com/v1beta/models",
    suggestedModels: ["gemini-3.8-flash", "gemini-4-neon", "gemini-4-hydrogen", "gemini-3.5-flash-lite"],
  },
  anthropic: {
    label: "Anthropic (Claude)",
    baseUrl: "https://api.anthropic.com",
    suggestedModels: ["claude-opus-5-5", "claude-sonnet-5-5"],
  },
  openai_compatible: {
    label: "OpenAI-compatible (OpenAI / Groq / Custom)",
    baseUrl: "https://api.openai.com/v1",
    suggestedModels: ["gpt-4.1", "gpt-4.1-mini"],
  },
  openrouter: {
    label: "OpenRouter",
    baseUrl: "https://openrouter.ai/api/v1",
    suggestedModels: ["anthropic/claude-sonnet-4", "google/gemini-2.5-pro"],
  },
};

type MonthlyPoint = { month: string; tokens: number; calls: number };
type BucketStat = { key: string; label?: string; tokens: number; calls: number };
type UserStat = { userId: number; userName: string; tokens: number; calls: number };
type RecentEntry = {
  id: string;
  userName: string;
  operation: string;
  schemaId?: string | null;
  topicName?: string | null;
  schemaVersion?: string | null;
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
  byOperation: BucketStat[];
  bySchema: BucketStat[];
  byUser: UserStat[];
  recent: RecentEntry[];
};

function providerDisplay(key?: string | null): string {
  if (!key || key === "system") return "Mặc định hệ thống";
  const lower = key.toLowerCase();
  if (lower === "gemini") return "Google AI Studio (Gemini)";
  if (lower === "anthropic") return "Anthropic (Claude)";
  if (lower === "openrouter") return "OpenRouter";
  if (lower === "groq") return "Groq";
  if (lower === "openai_compatible") return "OpenAI-compatible";
  return key;
}

const num = (v: number) => v.toLocaleString("vi-VN");

function operationLabel(op: string): string {
  switch (op) {
    case "SANDBOX_MODEL": return "Thử nghiệm · Phân tích đề";
    case "SANDBOX_SCENE": return "Thử nghiệm · Dựng mô phỏng";
    case "SANDBOX_OCR": return "Thử nghiệm · Đọc ảnh đề";
    case "MODEL": return "Phân tích đề";
    case "SCENE": return "Dựng mô phỏng";
    case "OCR": return "Đọc ảnh đề";
    case "ROUTE": return "Định tuyến chủ đề";
    default: return op;
  }
}

function monthLabel(ym: string): string {
  if (ym === "ALL") return "Tất cả thời gian";
  const [y, m] = ym.split("-");
  return y && m ? `Tháng ${Number(m)}/${y}` : ym;
}

export function ReviewerAiUsageDesk() {
  const [selectedMonth, setSelectedMonth] = useState<string>("");
  const [selectedProvider, setSelectedProvider] = useState<string>("ALL");
  const [selectedModel, setSelectedModel] = useState<string>("ALL");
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

  const [provider, setProvider] = useState("gemini");
  const [baseUrl, setBaseUrl] = useState(PROVIDER_PRESETS.gemini.baseUrl);
  const [apiKeyInput, setApiKeyInput] = useState("");
  const [textModel, setTextModel] = useState("gemini-3.8-flash");
  const [visualModel, setVisualModel] = useState("gemini-4-neon");
  const [settingsLoaded, setSettingsLoaded] = useState(false);

  useEffect(() => {
    const cfg = settingsResource.data;
    if (!cfg || settingsLoaded) return;
    setProvider(cfg.provider || "gemini");
    setBaseUrl(cfg.baseUrl || PROVIDER_PRESETS[cfg.provider]?.baseUrl || PROVIDER_PRESETS.gemini.baseUrl);
    if (cfg.textModel) setTextModel(cfg.textModel);
    if (cfg.visualModel) setVisualModel(cfg.visualModel);
    setSettingsLoaded(true);
  }, [settingsResource.data, settingsLoaded]);

  const handleProviderChange = (nextProvider: string) => {
    setProvider(nextProvider);
    const preset = PROVIDER_PRESETS[nextProvider];
    if (preset) {
      setBaseUrl(preset.baseUrl);
      if (preset.suggestedModels.length > 0) {
        setTextModel(preset.suggestedModels[0]);
        setVisualModel(preset.suggestedModels[1] || preset.suggestedModels[0]);
      }
    }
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
      setApiKeyInput("");
    }, "Đã lưu cấu hình API Key & Model cá nhân cho Sandbox.");
    if (ok) void settingsResource.refresh();
  };

  const clearSettings = async () => {
    const ok = await settingsAction.run(async () => {
      await api.delete("/reviewer/ai-settings");
      settingsResource.setData({
        configured: false,
        provider: "gemini",
        baseUrl: PROVIDER_PRESETS.gemini.baseUrl,
        maskedApiKey: "",
        textModel: "",
        visualModel: "",
      });
      setApiKeyInput("");
    }, "Đã xóa key cá nhân. Sandbox sẽ dùng lại cấu hình AI mặc định của hệ thống.");
    if (ok) void settingsResource.refresh();
  };

  const currentPreset = PROVIDER_PRESETS[provider] ?? PROVIDER_PRESETS.gemini;

  const monthChoices = useMemo(() => {
    const set = new Set<string>();
    if (data?.currentMonth) set.add(data.currentMonth);
    (data?.monthlyHistory ?? []).forEach(p => set.add(p.month));
    return Array.from(set).sort((a, b) => b.localeCompare(a));
  }, [data]);

  const activeMonth = selectedMonth || data?.selectedMonth || data?.currentMonth || "";
  const maxMonthTokens = Math.max(1, ...(data?.monthlyHistory ?? []).map(m => m.tokens));
  const budgetPct = data && data.monthlyBudget > 0
    ? Math.min(100, Math.round((data.currentMonthTokens / data.monthlyBudget) * 100))
    : null;

  return (
    <div className={s.page}>
      <header className={s.heading}>
        <div className={s.headingCopy}>
          <h1 className={s.title}>Token AI nội bộ</h1>
          <p className={s.sub}>
            Chi phí token dùng cho kiểm duyệt & thử nghiệm chủ đề của hệ thống — tách biệt hoàn toàn với hạn mức gói bản quyền của các trường học.
          </p>
        </div>
        <div className={s.headingRight} style={{ flexWrap: "wrap", gap: 8 }}>
          <select
            className={s.gradeSelect}
            aria-label="Chọn tháng thống kê token"
            value={activeMonth}
            onChange={e => setSelectedMonth(e.target.value)}
          >
            <option value="ALL">Tất cả thời gian</option>
            {monthChoices.map(ym => (
              <option key={ym} value={ym}>{monthLabel(ym)}</option>
            ))}
          </select>
          <select
            className={s.gradeSelect}
            aria-label="Lọc theo nhà cung cấp AI"
            value={selectedProvider}
            onChange={e => { setSelectedProvider(e.target.value); setSelectedModel("ALL"); }}
          >
            <option value="ALL">Tất cả nhà cung cấp</option>
            {(data?.availableProviders ?? []).map(p => (
              <option key={p} value={p}>{providerDisplay(p)}</option>
            ))}
          </select>
          <select
            className={s.gradeSelect}
            aria-label="Lọc theo model AI"
            value={selectedModel}
            onChange={e => setSelectedModel(e.target.value)}
          >
            <option value="ALL">Tất cả model</option>
            {(data?.availableModels ?? []).map(m => (
              <option key={m} value={m}>{m}</option>
            ))}
          </select>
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

      <section className={s.stats} style={{ gridTemplateColumns: "repeat(3, minmax(0, 1fr))" }} aria-label="Tổng quan token AI nội bộ">
        <article className={`${s.stat} ${s.statMint}`}>
          <span className={s.statLabel}>
            {activeMonth === "ALL"
              ? "Tổng token toàn bộ"
              : activeMonth
                ? `Token ${monthLabel(activeMonth)}`
                : "Token tháng này"}
          </span>
          <strong className={s.statVal}>{num(data?.selectedMonthTokens ?? 0)}</strong>
          <span className={s.statHint}>
            {num(data?.selectedMonthCalls ?? 0)} lượt gọi AI
            {budgetPct !== null && activeMonth === data?.currentMonth
              ? ` · ${budgetPct}% ngân sách (${num(data.monthlyBudget)})`
              : ""}
          </span>
        </article>

        <article className={`${s.stat} ${s.statLav}`}>
          <span className={s.statLabel}>Tổng token toàn bộ (hệ thống)</span>
          <strong className={s.statVal}>{num(data?.totalTokens ?? 0)}</strong>
          <span className={s.statHint}>{num(data?.totalCalls ?? 0)} lượt gọi từ trước đến nay</span>
        </article>

        <article className={`${s.stat} ${s.statLav}`}>
          <span className={s.statLabel}>Tháng hiện tại ({data ? monthLabel(data.currentMonth) : "—"})</span>
          <strong className={s.statVal}>{num(data?.currentMonthTokens ?? 0)}</strong>
          <span className={s.statHint}>
            {data && data.monthlyBudget > 0
              ? `Ngân sách tháng: ${num(data.monthlyBudget)} token`
              : "Không đặt trần ngân sách tháng"}
          </span>
        </article>
      </section>

      <div className={s.split}>
        <div className={s.mainCol}>
          <section className={s.card}>
            <div className={s.cardHead}>
              <h2 className={s.cardTitle}>Cấu hình API Key & Model cá nhân (Sandbox)</h2>
              {settingsResource.data?.configured ? (
                <Badge color="green" variant="soft">Đang dùng key cá nhân ({settingsResource.data.maskedApiKey})</Badge>
              ) : (
                <Badge color="gray" variant="soft">Đang dùng cấu hình mặc định hệ thống</Badge>
              )}
            </div>
            <div className={s.cardBody}>
              <Text as="p" size="2" color="gray" style={{ marginBottom: 12 }}>
                Dán API key riêng của bạn để chạy thử mô phỏng trong Sandbox mà không dùng chung hạn mức hệ thống. Có thể chọn nhanh model gợi ý hoặc nhập tay nhiều model cách nhau bằng dấu phẩy để tự fallback.
              </Text>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 12, marginBottom: 12 }}>
                <label className="reviewer-field">
                  <span>Nhà cung cấp</span>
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
                  <span>Base URL</span>
                  <TextField.Root size="2" value={baseUrl} onChange={e => setBaseUrl(e.target.value)} placeholder="https://..." />
                </label>
                <label className="reviewer-field">
                  <span>API Key cá nhân</span>
                  <TextField.Root
                    size="2"
                    type="password"
                    value={apiKeyInput}
                    onChange={e => setApiKeyInput(e.target.value)}
                    placeholder={settingsResource.data?.configured ? `Đã lưu (${settingsResource.data.maskedApiKey}) — để trống nếu giữ nguyên` : "Dán API key vào đây…"}
                  />
                </label>
              </div>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))", gap: 12, marginBottom: 10 }}>
                <label className="reviewer-field">
                  <span>Model đọc đề / OCR</span>
                  <TextField.Root size="2" value={textModel} onChange={e => setTextModel(e.target.value)} placeholder="gemini-3.8-flash" />
                </label>
                <label className="reviewer-field">
                  <span>Model dựng mô phỏng</span>
                  <TextField.Root size="2" value={visualModel} onChange={e => setVisualModel(e.target.value)} placeholder="gemini-4-neon,gemini-3.8-flash" />
                </label>
              </div>
              <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 6, marginBottom: 12 }}>
                <Text size="1" color="gray">Gợi ý nhanh (bấm để chọn model dựng):</Text>
                {currentPreset.suggestedModels.map(m => (
                  <Button key={m} type="button" size="1" variant="soft" color="gray" onClick={() => setVisualModel(m)}>
                    {m}
                  </Button>
                ))}
              </div>
              {settingsAction.feedback}
              <div style={{ display: "flex", flexWrap: "wrap", gap: 8, justifyContent: "flex-end", marginTop: 8 }}>
                {settingsResource.data?.configured && (
                  <Button type="button" variant="soft" color="red" size="2" disabled={settingsAction.busy} onClick={() => void clearSettings()}>
                    Xóa key cá nhân
                  </Button>
                )}
                <Button type="button" size="2" disabled={settingsAction.busy} onClick={() => void saveSettings()}>
                  {settingsAction.busy ? "Đang lưu…" : "Lưu cấu hình AI cá nhân"}
                </Button>
              </div>
            </div>
          </section>

          <section className={s.card}>
            <div className={s.cardHead}>
              <h2 className={s.cardTitle}>Lịch sử chạy thử gần đây</h2>
              <span className={s.cardMuted}>{monthLabel(activeMonth || "ALL")}</span>
            </div>
            <div className={s.scroll}>
              <table className={s.table}>
                <thead>
                  <tr>
                    <th>Thời gian</th>
                    <th>Người kiểm duyệt</th>
                    <th>Chủ đề</th>
                    <th>Nhà cung cấp / Model</th>
                    <th>Công đoạn</th>
                    <th style={{ textAlign: "right" }}>Token</th>
                  </tr>
                </thead>
                <tbody>
                  {(data?.recent ?? []).map(row => (
                    <tr key={row.id}>
                      <td>{formatDate(row.recordedAt)}</td>
                      <td><strong>{row.userName}</strong></td>
                      <td>
                        {row.topicName || row.schemaId ? (
                          <div>
                            <div style={{ fontWeight: 600 }}>
                              {row.topicName || row.schemaId}
                              {row.schemaVersion ? ` · v${row.schemaVersion}` : ""}
                            </div>
                            {row.schemaId && row.topicName && row.topicName !== row.schemaId && (
                              <span className={s.codeMono}>{row.schemaId}</span>
                            )}
                          </div>
                        ) : "—"}
                      </td>
                      <td>
                        <div style={{ fontSize: 13, fontWeight: 500 }}>{providerDisplay(row.provider)}</div>
                        {row.modelName && <span className={s.codeMono}>{row.modelName}</span>}
                      </td>
                      <td><Badge color="gray" variant="soft">{operationLabel(row.operation)}</Badge></td>
                      <td style={{ textAlign: "right", fontVariantNumeric: "tabular-nums", fontWeight: 600 }}>
                        {num(row.tokens)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {!resource.loading && (data?.recent?.length ?? 0) === 0 && (
                <p className={s.empty}>Chưa có lượt gọi AI nội bộ nào trong kỳ này.</p>
              )}
            </div>
          </section>
        </div>

        <aside className={s.asideCol}>
          <section className={s.card}>
            <div className={s.cardHead}>
              <h2 className={s.cardTitle}>Theo từng tháng</h2>
              <span className={s.cardMuted}>12 tháng gần nhất</span>
            </div>
            <div className={s.cardBody}>
              {(data?.monthlyHistory?.length ?? 0) === 0 ? (
                <Text size="2" color="gray">Chưa có dữ liệu.</Text>
              ) : (
                <div className={s.hbars}>
                  {(data?.monthlyHistory ?? []).map(item => (
                    <div key={item.month} className={s.hrow}>
                      <div className={s.hrowTop}>
                        <span>{monthLabel(item.month)} ({num(item.calls)} lượt)</span>
                        <b>{num(item.tokens)}</b>
                      </div>
                      <div className={s.barTrack}>
                        <i
                          className={`${s.barFill} ${item.month === data?.currentMonth ? s.barFillFirst : ""}`}
                          style={{ width: `${Math.max(8, Math.round((item.tokens / maxMonthTokens) * 100))}%` }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </section>

          <Card size="2">
            <Heading as="h3" size="3" mb="2">Theo nhà cung cấp</Heading>
            {(data?.byProvider?.length ?? 0) === 0 ? (
              <Text size="2" color="gray">Chưa có dữ liệu.</Text>
            ) : (
              <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                {(data?.byProvider ?? []).map(item => (
                  <div key={item.key} style={{ display: "flex", justifyContent: "space-between", gap: 8, fontSize: 13 }}>
                    <span>{providerDisplay(item.key)} ({num(item.calls)})</span>
                    <strong style={{ fontVariantNumeric: "tabular-nums" }}>{num(item.tokens)}</strong>
                  </div>
                ))}
              </div>
            )}
          </Card>

          <Card size="2">
            <Heading as="h3" size="3" mb="2">Theo chủ đề kiểm thử</Heading>
            {(data?.bySchema?.length ?? 0) === 0 ? (
              <Text size="2" color="gray">Chưa có dữ liệu.</Text>
            ) : (
              <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                {(data?.bySchema ?? []).map(item => (
                  <div key={item.key || "_none"} style={{ display: "flex", justifyContent: "space-between", gap: 8, fontSize: 13 }}>
                    <span title={item.key || undefined} style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                      {item.label || item.key || "Không gắn chủ đề"}
                    </span>
                    <strong style={{ fontVariantNumeric: "tabular-nums" }}>{num(item.tokens)}</strong>
                  </div>
                ))}
              </div>
            )}
          </Card>

          <Card size="2">
            <Heading as="h3" size="3" mb="2">Theo công đoạn</Heading>
            {(data?.byOperation?.length ?? 0) === 0 ? (
              <Text size="2" color="gray">Chưa có dữ liệu.</Text>
            ) : (
              <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                {(data?.byOperation ?? []).map(item => (
                  <div key={item.key} style={{ display: "flex", justifyContent: "space-between", gap: 8, fontSize: 13 }}>
                    <span>{operationLabel(item.key)} ({num(item.calls)})</span>
                    <strong style={{ fontVariantNumeric: "tabular-nums" }}>{num(item.tokens)}</strong>
                  </div>
                ))}
              </div>
            )}
          </Card>
        </aside>
      </div>
    </div>
  );
}
