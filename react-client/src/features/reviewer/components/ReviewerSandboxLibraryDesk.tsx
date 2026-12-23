import { useMemo, useState } from "react";
import { Badge, Button, Spinner, Text } from "@radix-ui/themes";
import api from "../../../shared/api/client";
import { useAction, useResource } from "../../../shared/hooks/operationsData";
import type { GeneratedSimulationResult } from "../../simulation/api/simulationUnderstandingApi";
import SavedScene from "../../simulation/components/SavedScene";
import { formatDate, matches } from "../model/reviewerUtils";
import { ReviewerDialog } from "./ReviewerDialog";
import s from "./TopicsWorkspace.module.css";

type SandboxSummary = {
  id: string;
  schemaId: string;
  schemaVersion: string;
  topicName?: string | null;
  title: string;
  description: string;
  validationStatus?: string | null;
  tokensUsed: number;
  createdAt: string;
};

type SandboxDetail = SandboxSummary & {
  payload: GeneratedSimulationResult;
};

const num = (v: number) => v.toLocaleString("vi-VN");

function validationBadge(status?: string | null) {
  if (status === "VERIFIED") return <Badge color="green" variant="soft">Đã xác minh</Badge>;
  if (status === "PARTIAL") return <Badge color="amber" variant="soft">Một phần</Badge>;
  if (status === "FLAGGED") return <Badge color="red" variant="soft">Có cảnh báo</Badge>;
  if (status === "ILLUSTRATIVE") return <Badge color="gray" variant="soft">Minh họa</Badge>;
  return <Badge color="gray" variant="soft">—</Badge>;
}

export function ReviewerSandboxLibraryDesk() {
  const resource = useResource<SandboxSummary[]>("/reviewer/sandbox-simulations");
  const action = useAction();
  const [query, setQuery] = useState("");
  const [schemaFilter, setSchemaFilter] = useState("ALL");
  const [preview, setPreview] = useState<{ loading: boolean; detail?: SandboxDetail; error?: string } | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<SandboxSummary | null>(null);

  const items = useMemo(() => resource.data ?? [], [resource.data]);

  const schemaOptions = useMemo(() => {
    const map = new Map<string, string>();
    items.forEach(item => {
      if (!map.has(item.schemaId)) {
        map.set(item.schemaId, item.topicName || item.schemaId);
      }
    });
    return Array.from(map.entries()).sort((a, b) => a[1].localeCompare(b[1], "vi"));
  }, [items]);

  const filtered = useMemo(() => {
    return items.filter(item => {
      if (schemaFilter !== "ALL" && item.schemaId !== schemaFilter) return false;
      return matches(query, item.title, item.description, item.schemaId, item.topicName, item.schemaVersion);
    });
  }, [items, schemaFilter, query]);

  const openPreview = async (summary: SandboxSummary) => {
    setPreview({ loading: true });
    try {
      const response = await api.get<SandboxDetail>(`/reviewer/sandbox-simulations/${summary.id}`);
      setPreview({ loading: false, detail: response.data });
    } catch {
      setPreview({ loading: false, error: "Không thể mở mô phỏng thử nghiệm này." });
    }
  };

  const handleDelete = async () => {
    if (!confirmDelete) return;
    const targetId = confirmDelete.id;
    const ok = await action.run(
      () => api.delete(`/reviewer/sandbox-simulations/${targetId}`),
      "Đã xóa mô phỏng thử nghiệm.",
    );
    if (ok) {
      resource.setData(prev => (prev ?? []).filter(item => item.id !== targetId));
      setConfirmDelete(null);
    }
  };

  return (
    <div className={s.page}>
      <header className={s.heading}>
        <div className={s.headingCopy}>
          <h1 className={s.title}>Mô phỏng thử nghiệm của tôi</h1>
          <p className={s.sub}>
            Kho lưu riêng các mô phỏng bạn đã dựng thử khi kiểm tra từng chủ đề vật lý — hoàn toàn tách biệt với thư viện giáo viên và có thể xóa bất cứ lúc nào.
          </p>
        </div>
        <div className={s.headingRight}>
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
          Không thể tải danh sách mô phỏng thử nghiệm. Vui lòng thử lại.
        </div>
      )}
      {action.feedback}

      <section className={s.card} aria-label="Danh sách mô phỏng thử nghiệm">
        <div className={s.toolbar}>
          <select
            className={s.gradeSelect}
            aria-label="Lọc theo chủ đề"
            value={schemaFilter}
            onChange={e => setSchemaFilter(e.target.value)}
          >
            <option value="ALL">Tất cả chủ đề ({items.length})</option>
            {schemaOptions.map(([sid, label]) => (
              <option key={sid} value={sid}>{label}</option>
            ))}
          </select>

          <div className={s.searchWrap}>
            <svg className={s.searchIcon} width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <circle cx="11" cy="11" r="7" /><path d="m21 21-4.3-4.3" />
            </svg>
            <input
              type="search"
              className={s.searchInput}
              aria-label="Tìm mô phỏng thử nghiệm"
              placeholder="Tìm theo tiêu đề, mô tả hoặc mã chủ đề"
              value={query}
              onChange={e => setQuery(e.target.value)}
            />
          </div>
        </div>

        <div className={s.scroll}>
          <table className={s.table}>
            <thead>
              <tr>
                <th>Mô phỏng thử nghiệm</th>
                <th>Chủ đề & Phiên bản</th>
                <th>Xác minh</th>
                <th style={{ textAlign: "right" }}>Token</th>
                <th>Ngày lưu</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {filtered.map(item => (
                <tr key={item.id}>
                  <td>
                    <button type="button" className={s.topicLink} onClick={() => void openPreview(item)}>
                      {item.title}
                    </button>
                    <span className={s.codeMono} style={{ display: "block", maxWidth: 380, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                      {item.description}
                    </span>
                  </td>
                  <td>
                    <div>{item.topicName || item.schemaId}</div>
                    <span className={s.codeMono}>{item.schemaId} · v{item.schemaVersion}</span>
                  </td>
                  <td>{validationBadge(item.validationStatus)}</td>
                  <td style={{ textAlign: "right", fontVariantNumeric: "tabular-nums" }}>
                    {item.tokensUsed > 0 ? num(item.tokensUsed) : "—"}
                  </td>
                  <td>{formatDate(item.createdAt)}</td>
                  <td className={s.actionsCell}>
                    <div className={s.actionsWrap}>
                      <button type="button" className={s.surfaceBtn} onClick={() => void openPreview(item)}>
                        Xem & Chạy
                      </button>
                      <Button type="button" variant="soft" color="red" size="1" onClick={() => setConfirmDelete(item)}>
                        Xóa
                      </Button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {!resource.loading && filtered.length === 0 && (
            <p className={s.empty}>
              {items.length === 0
                ? "Chưa có mô phỏng thử nghiệm nào được lưu. Mở một chủ đề, bấm “Thử tạo mô phỏng” rồi chọn “Lưu vào kho thử nghiệm”."
                : "Không có mô phỏng phù hợp với bộ lọc."}
            </p>
          )}
        </div>
      </section>

      {preview && (
        <ReviewerDialog
          title={preview.detail ? `${preview.detail.title} (${preview.detail.schemaId} · v${preview.detail.schemaVersion})` : "Xem mô phỏng thử nghiệm"}
          wide
          showClose
          onClose={() => setPreview(null)}
        >
          {preview.loading && (
            <div style={{ display: "flex", alignItems: "center", gap: 10, padding: "24px 0" }}>
              <Spinner />
              <Text size="2">Đang mở mô phỏng…</Text>
            </div>
          )}
          {preview.error && (
            <div className="reviewer-note reviewer-note-danger">{preview.error}</div>
          )}
          {preview.detail && (
            <>
              <Text as="p" size="2" color="gray" style={{ marginBottom: 10 }}>{preview.detail.description}</Text>
              <div className="reviewer-preview" style={{ marginBottom: 12 }}>
                <SavedScene scene={preview.detail.payload} />
              </div>
            </>
          )}
          <div className="reviewer-form-footer">
            <Button type="button" variant="soft" color="gray" size="2" onClick={() => setPreview(null)}>Đóng</Button>
          </div>
        </ReviewerDialog>
      )}

      {confirmDelete && (
        <ReviewerDialog title="Xóa mô phỏng thử nghiệm?" onClose={() => setConfirmDelete(null)}>
          <Text as="p" size="2" style={{ marginBottom: 12 }}>
            Bạn có chắc muốn xóa <strong>{confirmDelete.title}</strong> ({confirmDelete.schemaId} · v{confirmDelete.schemaVersion}) khỏi kho thử nghiệm?
          </Text>
          <div className="reviewer-form-footer">
            <Button type="button" variant="soft" color="gray" size="2" onClick={() => setConfirmDelete(null)}>Hủy</Button>
            <Button type="button" color="red" size="2" disabled={action.busy} onClick={() => void handleDelete()}>
              {action.busy ? "Đang xóa…" : "Xác nhận xóa"}
            </Button>
          </div>
        </ReviewerDialog>
      )}
    </div>
  );
}
