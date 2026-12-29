import { runJob } from "../../../shared/api/longJob";
import { useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Badge, Button, Spinner, Text, TextArea } from "@radix-ui/themes";
import api from "../../../shared/api/client";
import { useResource } from "../../../shared/hooks/operationsData";
import { ReviewerDialog } from "./ReviewerDialog";
import { materialRefused, TOPIC_MATERIAL_HINT } from "../model/topicMaterial";

export type ExtractedTopicPayload = {
  name?: string;
  topic?: string;
  grade?: string;
  description?: string;
  objectTypes?: { label?: string; description?: string; type?: string }[];
  quantityDefinitions?: { label?: string; symbol?: string; allowedUnits?: string[]; description?: string; key?: string }[];
  roles?: Record<string, string>;
  laws?: {
    id?: string;
    title?: string;
    curriculum?: string;
    scope?: string[];
    formula?: string;
    bind?: Record<string, { role?: string }>;
  }[];
  limitations?: string[];
};

type ExtractApiResponse = {
  extracted: ExtractedTopicPayload;
  usedModel?: string;
  sandboxUsage?: { tokens: number; calls: number };
};

type AiSettingsStatus = {
  configured: boolean;
  maskedApiKey: string;
  textModel: string;
};

function apiErrorMessage(error: unknown, fallback: string): string {
  const err = error as { response?: { data?: { message?: string; error?: string } }; message?: string };
  return err?.response?.data?.message || err?.response?.data?.error || err?.message || fallback;
}

export function TopicAiExtractDialog({
  schemaId,
  version,
  currentState,
  onApply,
  onClose,
}: Readonly<{
  schemaId: string;
  version: string;
  currentState: Record<string, unknown>;
  onApply: (payload: ExtractedTopicPayload, meta: { usedModel?: string; tokens?: number }) => void;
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
  const [error, setError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const isPdf = Boolean(file && (file.name.toLowerCase().endsWith(".pdf") || file.type === "application/pdf"));

  const pickFile = (picked: File | null) => {
    const refused = picked && materialRefused(picked);
    setError(refused);
    setFile(refused ? null : picked);
    if (refused && fileInputRef.current) fileInputRef.current.value = "";
  };

  const runExtract = async () => {
    if (!file && !notes.trim()) {
      setError("Vui lòng chọn tệp sách/tài liệu/ảnh hoặc dán nội dung vật lý để AI trích xuất.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const form = new FormData();
      if (file) form.append("file", file);
      if (notes.trim()) form.append("notes", notes.trim());
      if (schemaId.trim()) form.append("schemaId", schemaId.trim());
      if (version.trim()) form.append("version", version.trim());
      if (isPdf && pageFrom.trim()) form.append("pageFrom", pageFrom.trim());
      if (isPdf && pageTo.trim()) form.append("pageTo", pageTo.trim());
      form.append("currentStateJson", JSON.stringify(currentState));

      const answer = await runJob(job => api.post<ExtractApiResponse>("/reviewer/schema-versions/ai-extract", form, {
        headers: { "Content-Type": "multipart/form-data", ...job },
      }));
      onApply(answer.extracted ?? {}, {
        usedModel: answer.usedModel,
        tokens: answer.sandboxUsage?.tokens,
      });
      onClose();
    } catch (err) {
      setError(apiErrorMessage(err, "Không thể trích xuất dữ liệu chủ đề bằng AI."));
    } finally {
      setBusy(false);
    }
  };

  return (
    <ReviewerDialog title="Nhập nhanh dữ liệu chủ đề bằng AI" wide showClose onClose={onClose}>
      <Text as="p" size="2" color="gray" style={{ marginBottom: 12 }}>
        Tải lên sách giáo khoa / tài liệu (<code>.pdf</code>, <code>.docx</code>, <code>.txt</code>, <code>.md</code>, <code>.csv</code>, <code>.json</code>), ảnh chụp trang sách (<code>.png</code>, <code>.jpg</code>, <code>.webp</code>) hoặc dán nội dung vật lý. AI sẽ tự động trích xuất <strong>tên chủ đề, khối lớp, mô tả, định luật, danh mục đại lượng, vật thể gợi ý và giới hạn</strong> rồi điền trực tiếp vào các ô nhập thủ công (không xóa dữ liệu cũ).
      </Text>

      {!checkingKey && !hasPersonalKey && (
        <div
          className="reviewer-note reviewer-note-danger"
          role="alert"
          style={{ marginBottom: 12, display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 10 }}
        >
          <span>
            <strong>Chưa kết nối API Key cá nhân.</strong> Bạn cần nhập API Key cá nhân trước khi dùng tính năng trích xuất bằng AI.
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
          <Text size="1" color="gray">(Chọn đúng chương sách cần trích xuất để tiết kiệm token)</Text>
        </div>
      )}

      <label className="reviewer-field" style={{ marginBottom: 12 }}>
        <span>Hoặc dán trực tiếp nội dung / công thức / ghi chú vật lý (tùy chọn)</span>
        <TextArea
          rows={5}
          value={notes}
          onChange={e => setNotes(e.target.value)}
          placeholder="Dán nội dung chương trình, danh sách đại lượng, đơn vị, công thức định luật cần bổ sung vào chủ đề…"
        />
      </label>

      {error && (
        <div className="reviewer-note reviewer-note-danger" role="alert" style={{ marginBottom: 12 }}>
          {error}
        </div>
      )}

      <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
        <Button
          type="button"
          size="2"
          color="teal"
          disabled={checkingKey || !hasPersonalKey || busy || (!file && !notes.trim())}
          onClick={() => void runExtract()}
        >
          {busy ? <><Spinner size="1" /> AI đang đọc & trích xuất…</> : "Trích xuất & điền vào biểu mẫu"}
        </Button>
      </div>
    </ReviewerDialog>
  );
}
