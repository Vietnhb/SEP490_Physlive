import { useEffect, useRef, useState, type ComponentProps } from "react";
import { useNavigate } from "react-router-dom";
import { Badge, Button, Card, Heading, Spinner, Text, TextArea } from "@radix-ui/themes";
import api from "../../../shared/api/client";
import { useResource } from "../../../shared/hooks/operationsData";
import type { GeneratedSimulationResult } from "../../simulation/api/simulationUnderstandingApi";
import SvgPixiScene from "../../simulation/components/SvgPixiScene";
import type { BackendFieldMeta } from "../../simulation/model/sceneModel";
import { ReviewerDialog } from "./ReviewerDialog";

type SandboxTimeline = ComponentProps<typeof SvgPixiScene>["timeline"];
type SandboxPresentation = ComponentProps<typeof SvgPixiScene>["presentation"];

type SandboxUsage = { tokens: number; calls: number };

type ReviewerAiSettingsStatus = {
  configured: boolean;
  provider: string;
  maskedApiKey: string;
  textModel: string;
  visualModel: string;
};

type SandboxPlanResponse = {
  stage?: string;
  status?: string;
  question?: string;
  explanation?: string;
  schemaId?: string;
  schemaVersion?: string;
  topic?: string;
  description?: string;
  simulationSpec?: {
    objects?: { id?: string; label?: string; type?: string }[];
    parameters?: { name?: string; label?: string; unit?: string; value?: unknown }[];
    model?: { quantities?: { id?: string; label?: string; role?: string; unit?: string }[] };
    physicsCoverage?: string;
  };
  validation?: {
    status?: string;
    verificationScope?: string;
    checkedLaws?: (string | { title?: string; id?: string; law?: string; status?: string })[];
    uncheckedQuantities?: (string | { id?: string; key?: string; quantity?: string; label?: string; role?: string })[];
    flags?: string[];
  };
  usedModel?: string;
  sandboxUsage?: SandboxUsage;
  [key: string]: unknown;
};

type SandboxSimResponse = GeneratedSimulationResult & {
  sandbox?: boolean;
  usedModel?: string;
  sandboxUsage?: SandboxUsage;
};

export type SandboxTarget = {
  schemaId: string;
  version: string;
  name?: string;
  topic?: string;
  lifecycleStatus?: string;
  definition: Record<string, unknown>;
};

const RECENT_PROMPTS_KEY = "physlive:reviewer:sandbox:recent-prompts";
const MAX_RECENT_PROMPTS = 5;

function loadRecentPrompts(): string[] {
  try {
    const raw = globalThis.localStorage?.getItem(RECENT_PROMPTS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === "string" && x.trim().length > 0).slice(0, MAX_RECENT_PROMPTS) : [];
  } catch {
    return [];
  }
}

function saveRecentPrompt(prompt: string): string[] {
  const cleaned = prompt.trim();
  if (!cleaned) return loadRecentPrompts();
  const next = [cleaned, ...loadRecentPrompts().filter(p => p !== cleaned)].slice(0, MAX_RECENT_PROMPTS);
  try {
    globalThis.localStorage?.setItem(RECENT_PROMPTS_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage quota errors
  }
  return next;
}

function apiErrorMessage(error: unknown, fallback: string): string {
  const err = error as { response?: { data?: { message?: string; error?: string } }; message?: string };
  return err?.response?.data?.message || err?.response?.data?.error || err?.message || fallback;
}

export function TopicSandboxModal({
  target,
  onClose,
}: Readonly<{
  target: SandboxTarget;
  onClose: () => void;
}>) {
  const navigate = useNavigate();
  const aiSettings = useResource<ReviewerAiSettingsStatus>("/reviewer/ai-settings");
  const hasPersonalKey = aiSettings.data?.configured === true;
  const checkingKey = aiSettings.loading && !aiSettings.data;
  const [description, setDescription] = useState("");
  const [recentPrompts, setRecentPrompts] = useState<string[]>(() => loadRecentPrompts());
  const [clarifyReply, setClarifyReply] = useState("");
  const [step, setStep] = useState<"idle" | "understanding" | "planned" | "generating" | "done">("idle");
  const [error, setError] = useState<string | null>(null);
  const [plan, setPlan] = useState<SandboxPlanResponse | null>(null);
  const [simulation, setSimulation] = useState<SandboxSimResponse | null>(null);
  const [sessionUsage, setSessionUsage] = useState<SandboxUsage>({ tokens: 0, calls: 0 });
  const [saving, setSaving] = useState(false);
  const [savedId, setSavedId] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [paramValues, setParamValues] = useState<Record<string, number>>({});
  const [liveTimeline, setLiveTimeline] = useState<SandboxTimeline | null>(null);
  const [livePresentation, setLivePresentation] = useState<SandboxPresentation>(undefined);
  const [liveValidationStatus, setLiveValidationStatus] = useState<string | undefined>(undefined);
  const [recomputing, setRecomputing] = useState(false);
  const computeTimerRef = useRef<number | null>(null);
  const inFlightRef = useRef(false);
  const lastCallAtRef = useRef(0);

  useEffect(() => {
    return () => {
      if (computeTimerRef.current !== null) {
        window.clearTimeout(computeTimerRef.current);
      }
    };
  }, []);

  const initSimulationState = (sim: SandboxSimResponse) => {
    const initialParams = Object.fromEntries(
      (sim.parameters ?? []).map(p => [p.name, Number(p.value)]),
    );
    setParamValues(initialParams);
    setLiveTimeline(sim.simulationSpec?.solverTimeline ?? null);
    setLivePresentation(sim.presentation);
    setLiveValidationStatus(sim.validation?.status);
  };

  const triggerRecompute = (sim: SandboxSimResponse, nextParams: Record<string, number>) => {
    if (computeTimerRef.current !== null) {
      window.clearTimeout(computeTimerRef.current);
    }
    computeTimerRef.current = window.setTimeout(async () => {
      setRecomputing(true);
      try {
        const res = await api.post<{
          solverTimeline?: SandboxTimeline;
          validation?: { status?: string };
          presentation?: SandboxPresentation;
        }>("/reviewer/schema-versions/sandbox/compute", {
          schemaId: target.schemaId,
          version: target.version,
          name: target.name || target.schemaId,
          topic: target.topic || target.schemaId.toUpperCase(),
          definition: target.definition,
          simulation: sim,
          parameters: nextParams,
        });
        if (res.data.solverTimeline) setLiveTimeline(res.data.solverTimeline);
        if (res.data.presentation) setLivePresentation(res.data.presentation);
        if (res.data.validation?.status) setLiveValidationStatus(res.data.validation.status);
      } catch (err) {
        setError(apiErrorMessage(err, "Không thể tính lại mô phỏng với thông số mới."));
      } finally {
        setRecomputing(false);
      }
    }, 180);
  };

  const handleParamChange = (name: string, nextValue: number) => {
    if (!simulation || !Number.isFinite(nextValue)) return;
    const next = { ...paramValues, [name]: nextValue };
    setParamValues(next);
    triggerRecompute(simulation, next);
  };

  const resetParams = () => {
    if (!simulation) return;
    const defaults = Object.fromEntries(
      (simulation.parameters ?? []).map(p => [p.name, Number(p.value)]),
    );
    setParamValues(defaults);
    triggerRecompute(simulation, defaults);
  };

  const lifecycleLabel = target.lifecycleStatus === "APPROVED"
    ? "Đang dùng"
    : target.lifecycleStatus === "RETIRED"
      ? "Ngừng dùng"
      : "Bản nháp";

  const addUsage = (usage?: SandboxUsage) => {
    if (!usage) return;
    setSessionUsage(prev => ({
      tokens: prev.tokens + (usage.tokens || 0),
      calls: prev.calls + (usage.calls || 0),
    }));
  };

  const runUnderstand = async (overrideDescription?: string) => {
    if (inFlightRef.current) return;
    const now = Date.now();
    if (now - lastCallAtRef.current < 1500) {
      setError("Vui lòng đợi 1–2 giây trước khi gửi yêu cầu tiếp theo.");
      return;
    }
    const promptText = (overrideDescription ?? description).trim();
    if (!promptText) {
      setError("Vui lòng nhập mô tả bài toán vật lý để chạy thử.");
      return;
    }
    inFlightRef.current = true;
    lastCallAtRef.current = now;
    if (!overrideDescription) {
      setRecentPrompts(saveRecentPrompt(promptText));
    }
    setError(null);
    setSimulation(null);
    setPlan(null);
    setSavedId(null);
    setClarifyReply("");
    setStep("understanding");
    try {
      const response = await api.post<SandboxPlanResponse>("/reviewer/schema-versions/sandbox/understand", {
        schemaId: target.schemaId,
        version: target.version,
        name: target.name || target.schemaId,
        topic: target.topic || target.schemaId.toUpperCase(),
        definition: target.definition,
        description: promptText,
      });
      setPlan(response.data);
      addUsage(response.data.sandboxUsage);
      setStep("planned");
    } catch (err) {
      setError(apiErrorMessage(err, "Không thể phân tích đề bài trong sandbox."));
      setStep("idle");
    } finally {
      inFlightRef.current = false;
    }
  };

  const submitClarifyReply = async () => {
    const reply = clarifyReply.trim();
    if (!reply || !plan) return;
    const baseDesc = (plan.description || description).trim();
    const combined = plan.question
      ? `${baseDesc}\n\nCâu hỏi AI đã hỏi: ${plan.question}\nTrả lời bổ sung: ${reply}`
      : `${baseDesc}\n\nBổ sung: ${reply}`;
    setDescription(combined);
    await runUnderstand(combined);
  };

  const runGenerate = async () => {
    if (!plan || inFlightRef.current) return;
    const now = Date.now();
    if (now - lastCallAtRef.current < 1500) {
      setError("Vui lòng đợi 1–2 giây trước khi gửi yêu cầu tiếp theo.");
      return;
    }
    inFlightRef.current = true;
    lastCallAtRef.current = now;
    setError(null);
    setStep("generating");
    try {
      const response = await api.post<SandboxSimResponse>("/reviewer/schema-versions/sandbox/generate", {
        schemaId: target.schemaId,
        version: target.version,
        name: target.name || target.schemaId,
        topic: target.topic || target.schemaId.toUpperCase(),
        definition: target.definition,
        plan,
      });
      const generated = response.data;
      setSimulation(generated);
      initSimulationState(generated);
      setSavedId(null);
      const nextTokens = sessionUsage.tokens + (generated.sandboxUsage?.tokens || 0);
      addUsage(generated.sandboxUsage);
      setStep("done");

      // Auto-save generated sandbox simulation to the reviewer's personal library
      if (generated?.simulationSpec?.solverTimeline) {
        setSaving(true);
        try {
          const saved = await api.post<{ id: string }>("/reviewer/sandbox-simulations", {
            schemaId: target.schemaId,
            schemaVersion: target.version,
            topicName: target.name || target.schemaId,
            title: description.trim().slice(0, 80),
            description: description.trim(),
            validationStatus: plan?.validation?.status ?? null,
            tokensUsed: nextTokens,
            payload: generated,
          });
          setSavedId(saved.data.id);
        } catch {
          // Keep preview usable even if auto-save fails; user can retry with button
        } finally {
          setSaving(false);
        }
      }
    } catch (err) {
      setError(apiErrorMessage(err, "Không thể dựng mô phỏng thử trong sandbox."));
      setStep("planned");
    } finally {
      inFlightRef.current = false;
    }
  };

  const saveToLibrary = async () => {
    if (!simulation) return;
    setSaving(true);
    setError(null);
    try {
      const response = await api.post<{ id: string }>("/reviewer/sandbox-simulations", {
        schemaId: target.schemaId,
        schemaVersion: target.version,
        topicName: target.name || target.schemaId,
        title: description.trim().slice(0, 80),
        description: description.trim(),
        validationStatus: plan?.validation?.status ?? null,
        tokensUsed: sessionUsage.tokens,
        payload: simulation,
      });
      setSavedId(response.data.id);
    } catch (err) {
      setError(apiErrorMessage(err, "Không thể lưu mô phỏng thử nghiệm."));
    } finally {
      setSaving(false);
    }
  };

  const deleteSaved = async () => {
    if (!savedId) return;
    setDeleting(true);
    try {
      await api.delete(`/reviewer/sandbox-simulations/${savedId}`);
      setSavedId(null);
    } catch (err) {
      setError(apiErrorMessage(err, "Không thể xóa mô phỏng vừa lưu."));
    } finally {
      setDeleting(false);
    }
  };

  const stage = plan?.stage || plan?.status;
  const canGenerate = stage === "EXPLAIN" && Boolean(plan?.simulationSpec);
  const currentPhase = simulation ? 3 : canGenerate ? 2 : 1;
  const displayTopicName = target.name || target.schemaId;
  const activeUsedModel = simulation?.usedModel || plan?.usedModel;
  const objects = plan?.simulationSpec?.objects ?? [];
  const quantities = plan?.simulationSpec?.model?.quantities ?? [];
  const checkedLaws = plan?.validation?.checkedLaws ?? [];
  const unchecked = plan?.validation?.uncheckedQuantities ?? [];
  const flags = plan?.validation?.flags ?? [];

  return (
    <ReviewerDialog
      title={`Thử tạo mô phỏng · ${displayTopicName} v${target.version}`}
      wide
      showClose
      onClose={onClose}
    >
      <div
        style={{
          display: "flex",
          flexDirection: "column",
          gap: 8,
          padding: "10px 14px",
          marginBottom: 12,
          borderRadius: 10,
          border: "1px solid var(--gray-4)",
          background: "var(--gray-2)",
        }}
      >
        <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
          <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 6, fontSize: 13 }}>
            <strong>{displayTopicName} v{target.version}</strong>
            <Badge color={target.lifecycleStatus === "APPROVED" ? "green" : "amber"} variant="soft" size="1">
              {lifecycleLabel}
            </Badge>
            <Text size="1" color="gray">· Chỉ áp dụng phạm vi chủ đề này</Text>
          </div>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 6, alignItems: "center" }}>
            {activeUsedModel && (
              <Badge color="indigo" variant="soft" size="1">
                Model đã dùng: {activeUsedModel}
              </Badge>
            )}
            {sessionUsage.tokens > 0 && (
              <Badge color="teal" variant="soft" size="1">
                {sessionUsage.tokens.toLocaleString("vi-VN")} token ({sessionUsage.calls} lượt)
              </Badge>
            )}
          </div>
        </div>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 12, fontSize: 12, color: "var(--gray-10)" }}>
          <span style={{ fontWeight: currentPhase === 1 ? 700 : 500, color: currentPhase === 1 ? "var(--accent-11)" : undefined }}>
            ① Mô tả tình huống
          </span>
          <span>→</span>
          <span style={{ fontWeight: currentPhase === 2 ? 700 : 500, color: currentPhase === 2 ? "var(--accent-11)" : undefined }}>
            ② Xác nhận & đối chiếu định luật
          </span>
          <span>→</span>
          <span style={{ fontWeight: currentPhase === 3 ? 700 : 500, color: currentPhase === 3 ? "var(--accent-11)" : undefined }}>
            ③ Dựng mô phỏng
          </span>
        </div>
      </div>

      {!checkingKey && !hasPersonalKey && (
        <div
          className="reviewer-note reviewer-note-danger"
          role="alert"
          style={{ marginBottom: 12, display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 10 }}
        >
          <span>
            <strong>Chưa có API Key cá nhân.</strong> Sandbox không dùng key mặc định của hệ thống — bạn cần nhập API Key và Model cá nhân trước khi thử tạo mô phỏng.
          </span>
          <Button
            type="button"
            size="2"
            onClick={() => {
              onClose();
              navigate("/reviewer/ai-usage");
            }}
          >
            Nhập API Key ngay →
          </Button>
        </div>
      )}

      <label className="reviewer-field" style={{ marginBottom: 8 }}>
        <span>Đề bài / tình huống vật lý cần kiểm thử</span>
        <TextArea
          rows={3}
          value={description}
          onChange={e => setDescription(e.target.value)}
          placeholder="Ví dụ: Một ô tô đang chạy với vận tốc 15 m/s thì hãm phanh chuyển động chậm dần đều với gia tốc 2 m/s²..."
        />
      </label>

      {recentPrompts.length > 0 && (
        <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 6, marginBottom: 10 }}>
          <Text size="1" color="gray">Đề gần đây:</Text>
          {recentPrompts.map((item, idx) => (
            <Button
              key={idx}
              type="button"
              size="1"
              variant="soft"
              color="gray"
              title={item}
              onClick={() => setDescription(item)}
            >
              {item.length > 42 ? `${item.slice(0, 42)}…` : item}
            </Button>
          ))}
        </div>
      )}

      <div style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center", justifyContent: "flex-end", marginBottom: 12 }}>
        <Button
          type="button"
          size="2"
          variant={canGenerate ? "soft" : "solid"}
          disabled={checkingKey || !hasPersonalKey || step === "understanding" || step === "generating" || !description.trim()}
          onClick={() => void runUnderstand()}
        >
          {step === "understanding" ? <><Spinner size="1" /> Đang phân tích đề…</> : canGenerate ? "Phân tích lại" : "Tiếp tục"}
        </Button>
        {canGenerate && (
          <Button
            type="button"
            size="2"
            color="teal"
            disabled={!hasPersonalKey || step === "understanding" || step === "generating"}
            onClick={() => void runGenerate()}
          >
            {step === "generating" ? <><Spinner size="1" /> Đang dựng mô phỏng…</> : "Dựng mô phỏng"}
          </Button>
        )}
      </div>

      {error && (
        <div className="reviewer-note reviewer-note-danger" role="alert" style={{ marginBottom: 12 }}>
          {error}
        </div>
      )}

      {plan && (
        <Card size="2" style={{ marginBottom: 12 }}>
          <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 8, marginBottom: 8 }}>
            <Heading as="h4" size="3">
              {stage === "CLARIFY" ? "AI cần bạn làm rõ thêm" : "Kết quả phân tích & đối chiếu"}
            </Heading>
            {stage === "CLARIFY" && (
              <Badge color="amber" variant="soft">Chờ bổ sung dữ kiện</Badge>
            )}
          </div>

          {stage === "CLARIFY" && (
            <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              {plan.question && <Text as="p" size="2">{plan.question}</Text>}
              <TextArea
                rows={2}
                value={clarifyReply}
                onChange={e => setClarifyReply(e.target.value)}
                placeholder="Nhập câu trả lời hoặc bổ sung dữ kiện cụ thể (ví dụ: Một ô tô đang chạy 15 m/s hãm phanh với gia tốc 2 m/s²)…"
              />
              <div style={{ display: "flex", justifyContent: "flex-end" }}>
                <Button
                  type="button"
                  size="2"
                  disabled={!hasPersonalKey || step === "understanding" || !clarifyReply.trim()}
                  onClick={() => void submitClarifyReply()}
                >
                  {step === "understanding" ? <><Spinner size="1" /> Đang gửi…</> : "Gửi trả lời"}
                </Button>
              </div>
            </div>
          )}

          {plan.explanation && (
            <Text as="p" size="2" color="gray" style={{ marginBottom: 8 }}>{plan.explanation}</Text>
          )}

          {canGenerate && (
            <div style={{ display: "grid", gap: 8 }}>
              <div>
                <Text size="1" weight="bold" color="gray">Đối tượng nhận diện ({objects.length}): </Text>
                <Text size="2">{objects.length > 0 ? objects.map(o => o.label || o.id).join(", ") : "—"}</Text>
              </div>
              <div>
                <Text size="1" weight="bold" color="gray">Đại lượng tính toán ({quantities.length}): </Text>
                <Text size="2">
                  {quantities.length > 0
                    ? quantities.map(q => `${q.label || q.id}${q.role ? ` [${q.role}]` : ""}`).join(", ")
                    : "—"}
                </Text>
              </div>
              {checkedLaws.length > 0 && (
                <div>
                  <Text size="1" weight="bold" color="gray">Định luật đã đối chiếu ({checkedLaws.length}): </Text>
                  <div className="reviewer-chips" style={{ marginTop: 4 }}>
                    {checkedLaws.map((law, i) => {
                      const text = typeof law === "string" ? law : (law.title || law.law || law.id || "Định luật");
                      return (
                        <Badge key={`${text}-${i}`} color="green" variant="soft">
                          ✓ {text}
                        </Badge>
                      );
                    })}
                  </div>
                </div>
              )}
              {unchecked.length > 0 && (
                <div>
                  <Text size="1" weight="bold" color="amber">Đại lượng chưa có định luật đối chiếu ({unchecked.length}): </Text>
                  <div className="reviewer-chips" style={{ marginTop: 4 }}>
                    {unchecked.map((u, i) => {
                      const rawKey = typeof u === "string" ? u : (u.label || u.quantity || u.key || u.id || "");
                      const matched = quantities.find(q => q.id === rawKey || rawKey.endsWith(`.${q.id ?? ""}`));
                      const displayLabel = matched
                        ? `${matched.label || matched.id}${matched.role ? ` [${matched.role}]` : ""}`
                        : (typeof u === "string"
                          ? u
                          : `${u.label || u.quantity || u.key || u.id || "Đại lượng chưa rõ"}${u.role ? ` [${u.role}]` : ""}`);
                      return (
                        <Badge key={`${rawKey}-${i}`} color="amber" variant="soft">
                          ○ {displayLabel}
                        </Badge>
                      );
                    })}
                  </div>
                </div>
              )}
              {flags.length > 0 && (
                <div className="reviewer-note reviewer-note-danger">
                  <Text as="div" size="2" weight="bold">Cảnh báo định luật:</Text>
                  <ul style={{ margin: "4px 0 0", paddingLeft: 18 }}>
                    {flags.map((f, i) => <li key={i}>{f}</li>)}
                  </ul>
                </div>
              )}
            </div>
          )}
        </Card>
      )}

      {simulation?.simulationSpec?.solverTimeline && (
        <div style={{ marginBottom: 12 }}>
          <div
            style={{
              display: "flex",
              flexWrap: "wrap",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 8,
              padding: "8px 12px",
              marginBottom: 8,
              borderRadius: 10,
              border: "1px solid var(--gray-4)",
              background: "var(--gray-2)",
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              {saving && <><Spinner size="1" /><Text size="2">Đang tự động lưu vào kho thử nghiệm…</Text></>}
              {!saving && savedId && (
                <Badge color="green" variant="soft" size="2">
                  ✓ Đã tự động lưu vào “Mô phỏng thử nghiệm”
                </Badge>
              )}
              {!saving && !savedId && (
                <Button type="button" color="teal" size="1" onClick={() => void saveToLibrary()}>
                  Lưu vào kho thử nghiệm
                </Button>
              )}
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              {savedId && (
                <>
                  <Button
                    type="button"
                    variant="soft"
                    color="teal"
                    size="1"
                    onClick={() => {
                      onClose();
                      navigate("/reviewer/sandbox-simulations");
                    }}
                  >
                    Xem kho thử nghiệm →
                  </Button>
                  <Button
                    type="button"
                    variant="soft"
                    color="red"
                    size="1"
                    disabled={deleting}
                    onClick={() => void deleteSaved()}
                  >
                    {deleting ? "Đang xóa…" : "Xóa bản này"}
                  </Button>
                </>
              )}
            </div>
          </div>
          <div className="reviewer-preview" style={{ marginBottom: 10 }}>
            <SvgPixiScene
              program={simulation.simulationSpec.visualProgram ?? { code: "" }}
              timeline={liveTimeline ?? simulation.simulationSpec.solverTimeline}
              presentation={livePresentation ?? simulation.presentation}
              parameters={paramValues}
              parameterInfo={simulation.parameters}
              models={simulation.simulationSpec.physicsModels}
              fieldMeta={simulation.simulationSpec.solverFieldMeta as BackendFieldMeta | undefined}
              observables={simulation.simulationSpec.observables}
              verificationStatus={liveValidationStatus ?? simulation.validation?.status ?? "UNKNOWN"}
            />
          </div>

          {(simulation.parameters?.length ?? 0) > 0 && (
            <Card size="2">
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, marginBottom: 10 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                  <Heading as="h4" size="3">Điều chỉnh thông số thử nghiệm (giống Giáo viên)</Heading>
                  {recomputing && <Spinner size="1" />}
                </div>
                <Button type="button" variant="soft" color="gray" size="1" disabled={recomputing} onClick={resetParams}>
                  Đặt lại mặc định
                </Button>
              </div>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 12 }}>
                {simulation.parameters.map(param => {
                  const val = paramValues[param.name] ?? Number(param.value);
                  const min = typeof param.min === "number" ? param.min : 0;
                  const max = typeof param.max === "number" ? param.max : Math.max(10, val * 2);
                  const stepVal = typeof param.step === "number" && param.step > 0 ? param.step : (max - min) / 100 || 0.1;
                  return (
                    <label key={param.name} style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 13 }}>
                      <div style={{ display: "flex", justifyContent: "space-between", gap: 8 }}>
                        <span style={{ fontWeight: 600 }}>{param.label || param.name}</span>
                        <span style={{ fontVariantNumeric: "tabular-nums", color: "var(--gray-11)" }}>
                          {Number.isFinite(val) ? val : param.value} {param.unit || ""}
                        </span>
                      </div>
                      <input
                        type="range"
                        min={min}
                        max={max}
                        step={stepVal}
                        value={Number.isFinite(val) ? val : 0}
                        onChange={e => handleParamChange(param.name, Number(e.target.value))}
                      />
                    </label>
                  );
                })}
              </div>
            </Card>
          )}
        </div>
      )}
    </ReviewerDialog>
  );
}
