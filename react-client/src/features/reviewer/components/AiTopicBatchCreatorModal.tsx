import { runJob } from "../../../shared/api/longJob";
import { useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Badge, Button, Card, Spinner, Text, TextArea, TextField } from "@radix-ui/themes";
import api from "../../../shared/api/client";
import { useResource } from "../../../shared/hooks/operationsData";
import { parseRelation } from "../model/lawText";
import { ReviewerDialog } from "./ReviewerDialog";
import type { ExtractedTopicPayload } from "./TopicAiExtractDialog";
import { materialRefused, TOPIC_MATERIAL_HINT } from "../model/topicMaterial";

type ExistingSchemaRef = { schemaId: string; name?: string | null; topic?: string | null };

type AiSettingsStatus = {
  configured: boolean;
  maskedApiKey: string;
  textModel: string;
};

type BatchExtractResponse = {
  extracted?: { topics?: ExtractedTopicPayload[] } & ExtractedTopicPayload;
  usedModel?: string;
  sandboxUsage?: { tokens: number; calls: number };
};

type StagedTopic = {
  localId: string;
  selected: boolean;
  name: string;
  schemaId: string;
  topic: string;
  grade: string;
  description: string;
  raw: ExtractedTopicPayload;
};

function apiErrorMessage(error: unknown, fallback: string): string {
  const err = error as { response?: { data?: { message?: string; error?: string } }; message?: string };
  return err?.response?.data?.message || err?.response?.data?.error || err?.message || fallback;
}

function slugifySchemaId(raw: string): string {
  const ascii = raw
    .normalize("NFD")
    .replaceAll(/[\u0300-\u036f]/g, "")
    .replaceAll(/đ/gi, "d")
    .toLowerCase()
    .replaceAll(/[^a-z0-9]+/g, "_")
    .replaceAll(/^_+|_+$/g, "");
  if (!ascii) return "";
  return ascii.startsWith("thpt_") ? ascii : `thpt_${ascii}`;
}

function uniqueSchemaId(base: string, taken: Set<string>): string {
  const clean = base || "thpt_chu_de_moi";
  if (!taken.has(clean.toLowerCase())) {
    taken.add(clean.toLowerCase());
    return clean;
  }
  let idx = 2;
  while (taken.has(`${clean}_${idx}`.toLowerCase())) idx += 1;
  const candidate = `${clean}_${idx}`;
  taken.add(candidate.toLowerCase());
  return candidate;
}

function normalizeTopicGroup(raw: string): string {
  return raw
    .normalize("NFD")
    .replaceAll(/[\u0300-\u036f]/g, "")
    .replaceAll(/đ/gi, "d")
    .toUpperCase()
    .replaceAll(/[^A-Z0-9]+/g, "_")
    .replaceAll(/^_+|_+$/g, "") || "GENERAL";
}

function buildDefinitionFromStaged(item: StagedTopic): Record<string, unknown> {
  const payload = item.raw;
  const def: Record<string, unknown> = {};
  if (item.grade && ["10", "11", "12"].includes(item.grade)) def.grade = item.grade;
  if (item.description.trim()) def.description = item.description.trim();

  if (Array.isArray(payload.objectTypes) && payload.objectTypes.length > 0) {
    def.objectTypes = payload.objectTypes
      .filter(o => (o.label || o.type)?.trim())
      .map(o => ({
        label: (o.label || o.type || "").trim(),
        description: (o.description || "").trim(),
        type: (o.type || "").trim() || slugifySchemaId(o.label || "").replace(/^thpt_/, "") || "object",
      }));
  }

  if (Array.isArray(payload.quantityDefinitions) && payload.quantityDefinitions.length > 0) {
    def.quantityDefinitions = payload.quantityDefinitions
      .filter(q => (q.label || q.key)?.trim())
      .map(q => ({
        label: (q.label || q.key || "").trim(),
        symbol: (q.symbol || "").trim(),
        allowedUnits: Array.isArray(q.allowedUnits) ? q.allowedUnits.map(u => String(u).trim()).filter(Boolean) : [],
        description: (q.description || "").trim(),
        key: (q.key || "").trim() || slugifySchemaId(q.label || "").replace(/^thpt_/, "") || "quantity",
      }));
  }

  const roles: Record<string, string> = {};
  if (payload.roles && typeof payload.roles === "object") {
    Object.entries(payload.roles).forEach(([k, v]) => {
      if (k.trim() && v?.trim()) roles[k.trim()] = v.trim();
    });
  }

  const laws: Record<string, unknown>[] = [];
  if (Array.isArray(payload.laws)) {
    payload.laws.forEach((law, idx) => {
      const title = (law.title || "").trim();
      const rawId = (law.id || "").trim() || `ai_law_${idx + 1}`;
      if (!title && !law.formula) return;
      const bindMap = law.bind && typeof law.bind === "object" ? law.bind : {};
      Object.values(bindMap).forEach(binding => {
        const roleKey = typeof binding?.role === "string" ? binding.role.trim() : "";
        if (roleKey && !(roleKey in roles)) {
          roles[roleKey] = `${roleKey.replaceAll("_", " ")} (of)`;
        }
      });
      const entry: Record<string, unknown> = {
        id: rawId,
        title: title || rawId,
        curriculum: (law.curriculum || "").trim(),
        scope: Array.isArray(law.scope) && law.scope.length > 0 ? law.scope : ["of"],
        bind: bindMap,
      };
      if (law.formula?.trim()) {
        const parsed = parseRelation(law.formula.trim());
        if (typeof parsed !== "string") {
          entry[parsed.sign === "=" ? "equal" : "atMost"] = [parsed.left, parsed.right];
        }
      }
      laws.push(entry);
    });
  }

  if (Object.keys(roles).length > 0 || laws.length > 0) {
    def.lawCatalogue = { roles, laws };
  }

  if (Array.isArray(payload.limitations) && payload.limitations.length > 0) {
    def.limitations = payload.limitations.map(l => String(l || "").trim()).filter(Boolean);
  }

  return def;
}

export function AiTopicBatchCreatorModal({
  existingSchemas,
  onCreatedDrafts,
  onClose,
}: Readonly<{
  existingSchemas: ExistingSchemaRef[];
  onCreatedDrafts: (count: number) => void;
  onClose: () => void;
}>) {
  const navigate = useNavigate();
  const aiSettings = useResource<AiSettingsStatus>("/reviewer/ai-settings");
  const hasPersonalKey = aiSettings.data?.configured === true;
  const checkingKey = aiSettings.loading && !aiSettings.data;

  const [file, setFile] = useState<File | null>(null);
  const [pageFrom, setPageFrom] = useState("");
  const [pageTo, setPageTo] = useState("");
  const [notes, setNotes] = useState("");
  const [busy, setBusy] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [usedModel, setUsedModel] = useState<string | undefined>(undefined);
  const [tokensUsed, setTokensUsed] = useState<number>(0);
  const [staged, setStaged] = useState<StagedTopic[]>([]);
  const [confirmMode, setConfirmMode] = useState<"save" | "discard" | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const isPdf = Boolean(file && (file.name.toLowerCase().endsWith(".pdf") || file.type === "application/pdf"));
  const selectedTopics = staged.filter(t => t.selected);

  const handleRequestClose = () => {
    if (staged.length > 0) {
      setConfirmMode("discard");
    } else {
      onClose();
    }
  };

  const pickFile = (picked: File | null) => {
    const refused = picked && materialRefused(picked);
    setError(refused);
    setFile(refused ? null : picked);
    if (refused && fileInputRef.current) fileInputRef.current.value = "";
  };

  const runBatchExtract = async () => {
    if (!file && !notes.trim()) {
      setError("Vui lòng chọn tệp sách/tài liệu/ảnh hoặc dán nội dung để AI tạo chủ đề.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const form = new FormData();
      form.append("mode", "multi");
      if (file) form.append("file", file);
      if (notes.trim()) form.append("notes", notes.trim());
      if (isPdf && pageFrom.trim()) form.append("pageFrom", pageFrom.trim());
      if (isPdf && pageTo.trim()) form.append("pageTo", pageTo.trim());
      form.append("currentStateJson", JSON.stringify({
        existingTopics: existingSchemas.map(s => ({ schemaId: s.schemaId, name: s.name })),
      }));

      const answer = await runJob(job => api.post<BatchExtractResponse>("/reviewer/schema-versions/ai-extract", form, {
        headers: { "Content-Type": "multipart/form-data", ...job },
      }));
      const extracted = answer.extracted;
      const list: ExtractedTopicPayload[] = Array.isArray(extracted?.topics) && extracted.topics.length > 0
        ? extracted.topics
        : extracted && (extracted.name || extracted.laws?.length || extracted.roles)
          ? [extracted]
          : [];

      if (list.length === 0) {
        setError("AI chưa trích xuất được chủ đề vật lý nào từ nội dung này. Hãy thử chọn đúng khoảng trang hoặc bổ sung ghi chú.");
        return;
      }

      const takenIds = new Set(existingSchemas.map(s => s.schemaId.toLowerCase()));
      const nextStaged: StagedTopic[] = list.map((item, idx) => {
        const displayName = (item.name || "").trim() || `Chủ đề mới ${idx + 1}`;
        const sid = uniqueSchemaId(slugifySchemaId(displayName), takenIds);
        return {
          localId: `${Date.now()}_${idx}`,
          selected: true,
          name: displayName,
          schemaId: sid,
          topic: normalizeTopicGroup(item.topic || displayName),
          grade: item.grade && ["10", "11", "12"].includes(item.grade.trim()) ? item.grade.trim() : "",
          description: (item.description || "").trim(),
          raw: item,
        };
      });

      setStaged(nextStaged);
      setUsedModel(answer.usedModel);
      setTokensUsed(answer.sandboxUsage?.tokens ?? 0);
    } catch (err) {
      setError(apiErrorMessage(err, "Không thể tạo chủ đề từ tài liệu bằng AI."));
    } finally {
      setBusy(false);
    }
  };

  const updateStaged = (localId: string, patch: Partial<StagedTopic>) => {
    setStaged(prev => prev.map(item => (item.localId === localId ? { ...item, ...patch } : item)));
  };

  const removeStaged = (localId: string) => {
    setStaged(prev => prev.filter(item => item.localId !== localId));
  };

  const confirmSaveDrafts = async () => {
    if (selectedTopics.length === 0) return;
    setSaving(true);
    setError(null);
    let created = 0;
    try {
      for (const item of selectedTopics) {
        await api.post("/schemas", {
          schemaId: item.schemaId.trim(),
          version: "1.0",
          name: item.name.trim() || item.schemaId.trim(),
          topic: normalizeTopicGroup(item.topic || item.name),
          definition: buildDefinitionFromStaged(item),
        });
        created += 1;
      }
      setConfirmMode(null);
      onCreatedDrafts(created);
    } catch (err) {
      setConfirmMode(null);
      setError(
        created > 0
          ? `Đã đưa ${created}/${selectedTopics.length} chủ đề vào Bản nháp, nhưng gặp lỗi ở mục tiếp theo: ${apiErrorMessage(err, "Lỗi lưu bản nháp")}`
          : apiErrorMessage(err, "Không thể lưu các chủ đề vào Bản nháp."),
      );
      if (created > 0) onCreatedDrafts(created);
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <ReviewerDialog title="Tạo chủ đề mới với AI" wide showClose onClose={handleRequestClose}>
        {staged.length === 0 ? (
          <>
            <Text as="p" size="2" color="gray" style={{ marginBottom: 12 }}>
              Tải lên sách giáo khoa / tài liệu (<code>.pdf</code>, <code>.docx</code>, <code>.txt</code>, <code>.md</code>, <code>.csv</code>, <code>.json</code>), ảnh chụp trang sách (<code>.png</code>, <code>.jpg</code>, <code>.webp</code>) hoặc dán nội dung chương trình. AI sẽ đề xuất danh sách chủ đề kèm định luật & đại lượng để bạn <strong>xem trước và xác nhận</strong> trước khi đưa vào <strong>Bản nháp</strong> (chưa lưu gì vào hệ thống khi chưa xác nhận).
            </Text>

            {!checkingKey && !hasPersonalKey && (
              <div
                className="reviewer-note reviewer-note-danger"
                role="alert"
                style={{ marginBottom: 12, display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 10 }}
              >
                <span>
                  <strong>Chưa kết nối API Key cá nhân.</strong> Bạn cần nhập API Key cá nhân trước khi dùng tính năng tạo chủ đề với AI.
                </span>
                <Button
                  type="button"
                  size="2"
                  onClick={() => {
                    onClose();
                    navigate("/reviewer/ai-usage?setup=1");
                  }}
                >
                  Nhập API Key ngay →
                </Button>
              </div>
            )}

            <div
              style={{
                display: "flex",
                flexWrap: "wrap",
                alignItems: "center",
                justifyContent: "space-between",
                gap: 10,
                padding: "12px 14px",
                marginBottom: 12,
                borderRadius: 10,
                border: "1px dashed var(--gray-6)",
                background: "var(--gray-2)",
              }}
            >
              <div style={{ display: "flex", flexDirection: "column", gap: 2 }}>
                <Text size="2" weight="bold">Tệp sách, tài liệu hoặc ảnh chụp bài học</Text>
                <Text size="1" color="gray">{TOPIC_MATERIAL_HINT}</Text>
              </div>
              <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".pdf,.docx,.txt,.md,.csv,.json,.png,.jpg,.jpeg,.webp"
                  style={{ display: "none" }}
                  onChange={e => pickFile(e.target.files?.[0] ?? null)}
                />
                {file && (
                  <Badge color="teal" variant="soft" size="2">
                    {file.name} ({Math.max(1, Math.round(file.size / 1024))} KB)
                  </Badge>
                )}
                {file && (
                  <Button type="button" variant="ghost" color="red" size="1" onClick={() => { setFile(null); setPageFrom(""); setPageTo(""); if (fileInputRef.current) fileInputRef.current.value = ""; }}>
                    Gỡ tệp
                  </Button>
                )}
                <Button type="button" variant="soft" size="2" onClick={() => fileInputRef.current?.click()}>
                  {file ? "Đổi tệp" : "Chọn tệp…"}
                </Button>
              </div>
            </div>

            {isPdf && (
              <div
                style={{
                  display: "flex",
                  flexWrap: "wrap",
                  alignItems: "center",
                  gap: 10,
                  padding: "8px 12px",
                  marginBottom: 12,
                  borderRadius: 8,
                  border: "1px solid var(--gray-4)",
                  background: "var(--gray-2)",
                  fontSize: 13,
                }}
              >
                <Text size="2" weight="medium">Phạm vi trang PDF (tuỳ chọn):</Text>
                <label style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                  <span>Từ trang</span>
                  <input
                    type="number"
                    min={1}
                    placeholder="1"
                    value={pageFrom}
                    onChange={e => setPageFrom(e.target.value)}
                    style={{ width: 68, padding: "4px 8px", borderRadius: 6, border: "1px solid var(--gray-6)", background: "var(--color-surface)", color: "var(--gray-12)" }}
                  />
                </label>
                <label style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                  <span>đến trang</span>
                  <input
                    type="number"
                    min={1}
                    placeholder="30"
                    value={pageTo}
                    onChange={e => setPageTo(e.target.value)}
                    style={{ width: 68, padding: "4px 8px", borderRadius: 6, border: "1px solid var(--gray-6)", background: "var(--color-surface)", color: "var(--gray-12)" }}
                  />
                </label>
                <Text size="1" color="gray">(Chọn đúng chương sách để AI tách chủ đề chính xác & tiết kiệm token)</Text>
              </div>
            )}

            <label className="reviewer-field" style={{ marginBottom: 12 }}>
              <span>Hoặc dán trực tiếp nội dung sách / mục lục / công thức vật lý (tuỳ chọn)</span>
              <TextArea
                rows={5}
                value={notes}
                onChange={e => setNotes(e.target.value)}
                placeholder="Dán nội dung các bài học, định luật, đại lượng muốn AI tách thành các chủ đề mới…"
              />
            </label>

            {error && (
              <div className="reviewer-note reviewer-note-danger" role="alert" style={{ marginBottom: 12 }}>
                {error}
              </div>
            )}

            <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
              <Button type="button" variant="ghost" color="gray" size="2" onClick={onClose}>
                Đóng
              </Button>
              <Button
                type="button"
                size="2"
                color="teal"
                disabled={checkingKey || !hasPersonalKey || busy || (!file && !notes.trim())}
                onClick={() => void runBatchExtract()}
              >
                {busy ? <><Spinner size="1" /> AI đang đọc & đề xuất chủ đề…</> : "Phân tích & đề xuất chủ đề"}
              </Button>
            </div>
          </>
        ) : (
          <>
            <div
              className="reviewer-note"
              style={{
                marginBottom: 12,
                borderColor: "var(--amber-6)",
                background: "var(--amber-2)",
                color: "var(--amber-12)",
                display: "flex",
                flexWrap: "wrap",
                alignItems: "center",
                justifyContent: "space-between",
                gap: 8,
              }}
            >
              <div>
                <strong>Chưa lưu vào hệ thống.</strong> AI đã đề xuất <strong>{staged.length} chủ đề</strong> — chỉ khi bạn bấm <strong>“Đưa vào bản nháp”</strong> và xác nhận thì hệ thống mới lưu; nếu bấm <strong>“Bỏ toàn bộ”</strong> mọi dữ liệu này sẽ bị xóa sạch.
              </div>
              <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                {usedModel && <Badge color="indigo" variant="soft" size="1">{usedModel}</Badge>}
                {tokensUsed > 0 && <Badge color="teal" variant="soft" size="1">{tokensUsed.toLocaleString("vi-VN")} token</Badge>}
              </div>
            </div>

            {error && (
              <div className="reviewer-note reviewer-note-danger" role="alert" style={{ marginBottom: 12 }}>
                {error}
              </div>
            )}

            <div style={{ display: "flex", flexDirection: "column", gap: 10, maxHeight: "55vh", overflowY: "auto", paddingRight: 4, marginBottom: 14 }}>
              {staged.map((item, idx) => {
                const lawCount = item.raw.laws?.length ?? 0;
                const roleCount = item.raw.roles ? Object.keys(item.raw.roles).length : 0;
                const objCount = item.raw.objectTypes?.length ?? 0;
                return (
                  <Card
                    key={item.localId}
                    size="2"
                    style={{
                      border: item.selected ? "1.5px solid var(--amber-8)" : "1px solid var(--gray-4)",
                      background: item.selected ? "var(--amber-1)" : "var(--gray-2)",
                      opacity: item.selected ? 1 : 0.72,
                    }}
                  >
                    <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 8, marginBottom: 8 }}>
                      <label style={{ display: "inline-flex", alignItems: "center", gap: 8, fontWeight: 700, cursor: "pointer" }}>
                        <input
                          type="checkbox"
                          checked={item.selected}
                          onChange={e => updateStaged(item.localId, { selected: e.target.checked })}
                        />
                        <span>Chủ đề {idx + 1}</span>
                        <Badge color="amber" variant="soft" size="1">Chưa lưu</Badge>
                      </label>
                      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                        <Text size="1" color="gray">
                          {lawCount} định luật · {roleCount} đại lượng · {objCount} đối tượng
                        </Text>
                        <Button type="button" variant="ghost" color="red" size="1" onClick={() => removeStaged(item.localId)}>
                          Bỏ mục này
                        </Button>
                      </div>
                    </div>

                    <div style={{ display: "grid", gridTemplateColumns: "1.4fr 1.2fr 0.7fr", gap: 8, marginBottom: 8 }}>
                      <TextField.Root maxLength={120}
                        size="2"
                        value={item.name}
                        onChange={e => updateStaged(item.localId, { name: e.target.value })}
                        placeholder="Tên chủ đề"
                      />
                      <TextField.Root maxLength={80}
                        size="2"
                        value={item.schemaId}
                        onChange={e => updateStaged(item.localId, { schemaId: e.target.value })}
                        placeholder="thpt_ma_chu_de"
                      />
                      <select
                        value={item.grade}
                        onChange={e => updateStaged(item.localId, { grade: e.target.value })}
                        style={{ height: 32, padding: "0 8px", borderRadius: 6, border: "1px solid var(--gray-6)", background: "var(--color-surface)", color: "var(--gray-12)", fontSize: 13 }}
                      >
                        <option value="">Chưa gắn lớp</option>
                        <option value="10">Lớp 10</option>
                        <option value="11">Lớp 11</option>
                        <option value="12">Lớp 12</option>
                      </select>
                    </div>

                    {item.description && (
                      <Text as="p" size="1" color="gray" style={{ marginBottom: 6 }}>
                        {item.description}
                      </Text>
                    )}

                    {(lawCount > 0 || roleCount > 0) && (
                      <details style={{ fontSize: 12 }}>
                        <summary style={{ cursor: "pointer", color: "var(--accent-11)", fontWeight: 500 }}>
                          Xem chi tiết định luật & đại lượng AI trích xuất
                        </summary>
                        <div style={{ marginTop: 6, display: "flex", flexDirection: "column", gap: 4 }}>
                          {item.raw.laws?.map((l, li) => (
                            <div key={li}>
                              • <strong>{l.title || l.id}</strong>{l.formula ? <> — <code>{l.formula}</code></> : null}
                            </div>
                          ))}
                          {item.raw.roles && Object.keys(item.raw.roles).length > 0 && (
                            <Text size="1" color="gray" style={{ marginTop: 4 }}>
                              Danh mục đại lượng: {Object.values(item.raw.roles).map(v => v.split("(")[0].trim()).join(", ")}
                            </Text>
                          )}
                        </div>
                      </details>
                    )}
                  </Card>
                );
              })}
            </div>

            <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
              <Button type="button" variant="ghost" color="red" size="2" disabled={saving} onClick={() => setConfirmMode("discard")}>
                Bỏ toàn bộ
              </Button>
              <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <Button type="button" variant="soft" color="gray" size="2" disabled={saving} onClick={() => setStaged([])}>
                  ← Chọn tài liệu khác
                </Button>
                <Button
                  type="button"
                  size="2"
                  color="green"
                  disabled={saving || selectedTopics.length === 0}
                  onClick={() => setConfirmMode("save")}
                >
                  Đưa vào bản nháp ({selectedTopics.length} chủ đề)
                </Button>
              </div>
            </div>
          </>
        )}
      </ReviewerDialog>

      {confirmMode === "save" && (
        <ReviewerDialog title="Xác nhận đưa vào Bản nháp?" onClose={() => setConfirmMode(null)}>
          <Text as="p" size="2" style={{ marginBottom: 8 }}>
            Hệ thống sẽ tạo <strong>{selectedTopics.length} bản nháp mới</strong> (phiên bản <code>v1.0</code>, trạng thái <strong>Bản nháp</strong> — giáo viên chưa thấy cho tới khi bạn kiểm tra và Phê duyệt):
          </Text>
          <ul className="reviewer-consequences" style={{ marginBottom: 12 }}>
            {selectedTopics.map(item => (
              <li key={item.localId}>
                <strong>{item.name}</strong> (<code>{item.schemaId}</code>{item.grade ? ` · Lớp ${item.grade}` : ""})
              </li>
            ))}
          </ul>
          <div className="reviewer-form-footer">
            <Button type="button" variant="soft" color="gray" size="2" disabled={saving} onClick={() => setConfirmMode(null)}>
              Quay lại xem
            </Button>
            <Button type="button" color="green" size="2" disabled={saving} onClick={() => void confirmSaveDrafts()}>
              {saving ? <><Spinner size="1" /> Đang lưu bản nháp…</> : "Xác nhận đưa vào bản nháp"}
            </Button>
          </div>
        </ReviewerDialog>
      )}

      {confirmMode === "discard" && (
        <ReviewerDialog title="Xác nhận bỏ toàn bộ chủ đề AI vừa tạo?" onClose={() => setConfirmMode(null)}>
          <Text as="p" size="2" color="gray" style={{ marginBottom: 12 }}>
            <strong>{staged.length} chủ đề</strong> AI vừa đề xuất hiện <strong>chưa được lưu ở bất kỳ đâu</strong>. Nếu bạn xác nhận bỏ, toàn bộ kết quả trích xuất này sẽ bị xóa hoàn toàn.
          </Text>
          <div className="reviewer-form-footer">
            <Button type="button" variant="soft" color="gray" size="2" onClick={() => setConfirmMode(null)}>
              Giữ lại xem tiếp
            </Button>
            <Button
              type="button"
              color="red"
              size="2"
              onClick={() => {
                setConfirmMode(null);
                setStaged([]);
                onClose();
              }}
            >
              Xác nhận bỏ
            </Button>
          </div>
        </ReviewerDialog>
      )}
    </>
  );
}
