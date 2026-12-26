import { failedLoads } from "../../../shared/hooks/failedLoad";
import LoadFailed from "../../../shared/ui/LoadFailed";
import { TableLoadingSkeleton } from "../../../shared/ui/LoadingSkeleton";
import { ShimmerBlock } from "../../../shared/ui/Shimmer";
import { useEffect, useMemo, useRef, useState, type ComponentProps } from "react";
import { useNavigate } from "react-router-dom";
import { Badge, Button, Text } from "@radix-ui/themes";
import api from "../../../shared/api/client";
import { useAction, useResource } from "../../../shared/hooks/operationsData";
import type { GeneratedSimulationResult } from "../../simulation/api/simulationUnderstandingApi";
import SvgPixiScene from "../../simulation/components/SvgPixiScene";
import type { BackendFieldMeta } from "../../simulation/model/sceneModel";
import { formatDate, matches } from "../model/reviewerUtils";
import Figures from "../../../shared/ui/Figures";
import PageArt from "../../../shared/ui/PageArt";
import { SimulationTopicThumb } from "./ModerationArt";
import { ReviewerDialog } from "./ReviewerDialog";
import { SandboxParameterControls } from "./SandboxParameterControls";
import s from "./TopicsWorkspace.module.css";

type SandboxTimeline = ComponentProps<typeof SvgPixiScene>["timeline"];
type SandboxPresentation = ComponentProps<typeof SvgPixiScene>["presentation"];

type SandboxSummary = {
  id: string;
  schemaId: string;
  schemaVersion: string;
  schemaStatus?: string | null;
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

function schemaStatusBadge(status?: string | null) {
  if (status === "APPROVED") return <Badge color="green" variant="soft" size="1">Đang dùng</Badge>;
  if (status === "DRAFT") return <Badge color="amber" variant="soft" size="1">Bản nháp</Badge>;
  if (status === "RETIRED") return <Badge color="gray" variant="soft" size="1">Ngừng dùng</Badge>;
  if (status === "UNSAVED_DRAFT") return <Badge color="amber" variant="outline" size="1">Nháp chưa lưu</Badge>;
  if (status === "DELETED") return <Badge color="red" variant="soft" size="1">Bản nháp đã xóa</Badge>;
  return null;
}

export function ReviewerSandboxLibraryDesk() {
  const navigate = useNavigate();
  const resource = useResource<SandboxSummary[]>("/reviewer/sandbox-simulations");
  const action = useAction();
  const [query, setQuery] = useState("");
  const [schemaFilter, setSchemaFilter] = useState("ALL");
  const [preview, setPreview] = useState<{ loading: boolean; detail?: SandboxDetail; error?: string } | null>(null);
  const [paramValues, setParamValues] = useState<Record<string, number>>({});
  const [liveTimeline, setLiveTimeline] = useState<SandboxTimeline | null>(null);
  const [livePresentation, setLivePresentation] = useState<SandboxPresentation>(undefined);
  const [liveValidationStatus, setLiveValidationStatus] = useState<string | undefined>(undefined);
  const [recomputing, setRecomputing] = useState(false);
  const [computeError, setComputeError] = useState<string | null>(null);
  const computeTimerRef = useRef<number | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<SandboxSummary | null>(null);

  useEffect(() => {
    return () => {
      if (computeTimerRef.current !== null) window.clearTimeout(computeTimerRef.current);
    };
  }, []);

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
    setLiveTimeline(null);
    setLivePresentation(undefined);
    setLiveValidationStatus(undefined);
    setComputeError(null);
    try {
      const response = await api.get<SandboxDetail>(`/reviewer/sandbox-simulations/${summary.id}`);
      const detail = response.data;
      const initialParams = Object.fromEntries(
        (detail.payload?.parameters ?? []).map(p => [p.name, Number(p.value)]),
      );
      setParamValues(initialParams);
      setLiveTimeline(detail.payload?.simulationSpec?.solverTimeline ?? null);
      setLivePresentation(detail.payload?.presentation);
      setLiveValidationStatus(detail.payload?.validation?.status);
      setPreview({ loading: false, detail });
    } catch {
      setPreview({ loading: false, error: "Không thể mở mô phỏng thử nghiệm này." });
    }
  };

  const triggerRecompute = (detailId: string, nextParams: Record<string, number>) => {
    if (computeTimerRef.current !== null) window.clearTimeout(computeTimerRef.current);
    computeTimerRef.current = window.setTimeout(async () => {
      setRecomputing(true);
      setComputeError(null);
      try {
        const res = await api.post<{
          solverTimeline?: SandboxTimeline;
          validation?: { status?: string };
          presentation?: SandboxPresentation;
        }>(`/reviewer/sandbox-simulations/${detailId}/compute`, nextParams);
        if (res.data.solverTimeline) setLiveTimeline(res.data.solverTimeline);
        if (res.data.presentation) setLivePresentation(res.data.presentation);
        if (res.data.validation?.status) setLiveValidationStatus(res.data.validation.status);
      } catch (err: unknown) {
        const msg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message;
        setComputeError(msg || "Không thể tính lại mô phỏng với bộ thông số này.");
      } finally {
        setRecomputing(false);
      }
    }, 180);
  };

  const handleParamChange = (name: string, nextValue: number) => {
    const detail = preview?.detail;
    if (!detail || !Number.isFinite(nextValue)) return;
    const next = { ...paramValues, [name]: nextValue };
    setParamValues(next);
    triggerRecompute(detail.id, next);
  };

  const resetParams = () => {
    const detail = preview?.detail;
    if (!detail) return;
    const defaults = Object.fromEntries(
      (detail.payload?.parameters ?? []).map(p => [p.name, Number(p.value)]),
    );
    setParamValues(defaults);
    triggerRecompute(detail.id, defaults);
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

  const failed = failedLoads(resource);
  if (failed.length) return <div className={s.page}><LoadFailed title="Mô phỏng thử nghiệm của tôi" parts={failed} /></div>;
  return (
    <div className={s.page}>
      <header className={s.heading}>
        <div className={s.headingCopy}>
          <h1 className={s.title}>Mô phỏng thử nghiệm của tôi</h1>
        </div>
        <div className={s.headingRight}>
          <Button type="button" variant="soft" color="gray" size="2" disabled={resource.refreshing} onClick={() => void resource.refresh()}>Làm mới</Button>
          <PageArt name="examples" />
        </div>
      </header>

      {resource.error && (
        <div className="reviewer-note reviewer-note-danger" role="alert" style={{ marginBottom: 16 }}>
          Không thể tải danh sách mô phỏng thử nghiệm. Vui lòng thử lại.
        </div>
      )}
      {action.feedback}

      <Figures label="Kho thử nghiệm" loading={resource.loading} items={[
        { art: "sim", label: "Mô phỏng đã lưu", value: items.length },
        { art: "topic", label: "Chủ đề đã thử", value: schemaOptions.length },
        { art: "token", label: "Token đã dùng", value: items.reduce((sum, item) => sum + item.tokensUsed, 0) },
      ]} />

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
              type="search" maxLength={160}
              className={s.searchInput}
              aria-label="Tìm mô phỏng thử nghiệm"
              placeholder="Tìm theo tiêu đề, mô tả hoặc chủ đề"
              value={query}
              onChange={e => setQuery(e.target.value)}
            />
          </div>
        </div>

        <div className={s.scroll}>
          {resource.loading ? <TableLoadingSkeleton headers={["Mô phỏng thử nghiệm", "Chủ đề & Trạng thái", "Token", "Ngày lưu", ""]} phoneHide="2 3 4" rows={4} widths={[45.4, 20.1, 8.9, 12.5, 13.1]} right={[2, 4]} head={44} headSize={12.5} rowHeight={86} phone={{ width: 894, rowHeight: 112, widths: [47, 17.4, 9.3, 12.9, 13.4] }} label="Đang tải kho thử nghiệm…" /> : <table className={s.table} data-phone-hide="2 3 4">
            <thead>
              <tr>
                <th>Mô phỏng thử nghiệm</th>
                <th>Chủ đề & Trạng thái</th>
                <th style={{ textAlign: "right" }}>Token</th>
                <th>Ngày lưu</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {filtered.map(item => (
                <tr key={item.id}>
                  <td style={{ maxWidth: 420 }}><div className={s.simCell}>
                    <span className={s.simThumb}><SimulationTopicThumb topic={item.topicName || item.schemaId} title={item.title} /></span>
                    <div>
                    <button
                      type="button"
                      className={s.topicLink}
                      title={item.title}
                      style={{ display: "-webkit-box", maxWidth: "100%", overflow: "hidden", WebkitBoxOrient: "vertical", WebkitLineClamp: 2, textAlign: "left" }}
                      onClick={() => void openPreview(item)}
                    >
                      {item.title}
                    </button>
                    {item.description && item.description.trim() !== item.title.trim() && <span
                      className={s.dateSmall}
                      title={item.description}
                    >
                      {item.description}
                    </span>}
                    </div></div>
                  </td>
                  <td>
                    <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                      <button
                        type="button"
                        className={s.topicLink}
                        title={item.schemaStatus === "DELETED" ? "Phiên bản này đã bị xóa" : "Mở chủ đề này"}
                        onClick={() => navigate(`/reviewer/topics?schemaId=${encodeURIComponent(item.schemaId)}&version=${encodeURIComponent(item.schemaVersion)}`)}
                      >
                        {item.topicName || item.schemaId}
                      </button>
                      {schemaStatusBadge(item.schemaStatus)}
                    </div>
                    <span className={s.codeMono}>v{item.schemaVersion}</span>
                  </td>
                  <td style={{ textAlign: "right", fontVariantNumeric: "tabular-nums" }}>
                    {item.tokensUsed > 0 ? num(item.tokensUsed) : "—"}
                  </td>
                  <td>{formatDate(item.createdAt)}</td>
                  <td className={s.actionsCell}>
                    <div className={s.actionsWrap}>
                      <Button type="button" variant="soft" color="teal" size="1" onClick={() => void openPreview(item)}>
                        Xem
                      </Button>
                      <Button type="button" variant="soft" color="red" size="1" onClick={() => setConfirmDelete(item)}>
                        Xóa
                      </Button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>}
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
          title={preview.detail ? `${preview.detail.title} (${preview.detail.topicName || preview.detail.schemaId} · v${preview.detail.schemaVersion})` : "Xem mô phỏng thử nghiệm"}
          wide
          showClose
          onClose={() => setPreview(null)}
        >
          {preview.loading && (
            <ShimmerBlock height={420} label="Đang mở mô phỏng…" />
          )}
          {preview.error && (
            <div className="reviewer-note reviewer-note-danger">{preview.error}</div>
          )}
          {preview.detail?.payload?.simulationSpec?.solverTimeline && (
            <>
              <Text as="p" size="2" color="gray" style={{ marginBottom: 10 }}>{preview.detail.description}</Text>
              <div className="reviewer-preview" style={{ marginBottom: 10 }}>
                <SvgPixiScene
                  program={preview.detail.payload.simulationSpec.visualProgram ?? { code: "" }}
                  timeline={liveTimeline ?? preview.detail.payload.simulationSpec.solverTimeline}
                  presentation={livePresentation ?? preview.detail.payload.presentation}
                  parameters={paramValues}
                  parameterInfo={preview.detail.payload.parameters}
                  models={preview.detail.payload.simulationSpec.physicsModels}
                  fieldMeta={preview.detail.payload.simulationSpec.solverFieldMeta as BackendFieldMeta | undefined}
                  observables={preview.detail.payload.simulationSpec.observables}
                  verificationStatus={liveValidationStatus ?? preview.detail.payload.validation?.status ?? "UNKNOWN"}
                />
              </div>
              <SandboxParameterControls
                parameters={preview.detail.payload.parameters ?? []}
                values={paramValues}
                recomputing={recomputing}
                error={computeError}
                onChange={handleParamChange}
                onReset={resetParams}
              />
            </>
          )}
        </ReviewerDialog>
      )}

      {confirmDelete && (
        <ReviewerDialog title="Xóa mô phỏng thử nghiệm?" onClose={() => setConfirmDelete(null)}>
          <Text as="p" size="2" style={{ marginBottom: 12 }}>
            Bạn có chắc muốn xóa <strong>{confirmDelete.title}</strong> ({confirmDelete.topicName || confirmDelete.schemaId} · v{confirmDelete.schemaVersion}) khỏi kho thử nghiệm?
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
