import { useMemo, useState, type ReactNode } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { Badge, Button, Card, Heading, Text } from "@radix-ui/themes";
import api from "../../../shared/api/client";
import { apiKey, queryClient } from "../../../shared/api/queryClient";
import { LoadState } from "../../../shared/ui/OperationsKit";
import RowActions from "../../../shared/ui/RowActions";
import { useAction, useResource } from "../../../shared/hooks/operationsData";
import { VersionEditorModal, type VersionSaveOutcome } from "./VersionEditorModal";
import { AiTopicBatchCreatorModal } from "./AiTopicBatchCreatorModal";
import { ReviewerDialog } from "./ReviewerDialog";
import { TopicSandboxModal } from "./TopicSandboxModal";
import type { Version } from "../model/reviewerTypes";
import { formatDate, matches, reviewerStatusLabel, timeAgo } from "../model/reviewerUtils";
import { ReviewStatus } from "./ReviewerKit";
import { objectRows } from "../model/jsonRows";
import { LawBook } from "./LawCatalogueEditor";
import { TopicsArt } from "./TopicsArt";
import { VersionHistoryDesk } from "./VersionHistoryDesk";
import s from "./TopicsWorkspace.module.css";
import { textOf } from "../../../shared/lib/textOf";

type Lifecycle = "DRAFT" | "APPROVED" | "RETIRED";

const ORDER = ["DRAFT", "APPROVED", "RETIRED"];
const number = (value: number) => value.toLocaleString("vi-VN");
const rawGradeOf = (version: Version) => {
  const grade = (version.definition as { grade?: unknown } | undefined)?.grade;
  return textOf(grade).trim();
};
const gradeOf = (version: Version) => {
  const grade = rawGradeOf(version);
  return grade ? `Lớp ${grade}` : "";
};

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
}

function LifecyclePill({ status }: Readonly<{ status: string }>) {
  if (status === "APPROVED") {
    return (
      <span className={`${s.statusPill} ${s.stApproved}`}>
        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <circle cx="12" cy="12" r="9" /><path d="m8.4 12.4 2.5 2.5 4.9-5.3" />
        </svg>
        Đang dùng
      </span>
    );
  }
  if (status === "DRAFT") {
    return (
      <span className={`${s.statusPill} ${s.stDraft}`}>
        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M10.3 4.1 2.6 17.6A2 2 0 0 0 4.3 20.6h15.4a2 2 0 0 0 1.7-3L13.7 4.1a2 2 0 0 0-3.4 0z" />
          <path d="M12 9.5v4M12 17h.01" />
        </svg>
        Bản nháp
      </span>
    );
  }
  return (
    <span className={`${s.statusPill} ${s.stRetired}`}>
      Ngừng dùng
    </span>
  );
}

export function VersionsTab() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const resource = useResource<Version[]>("/reviewer/schemas");
  const gapsResource = useResource<{ OPEN?: number }>("/reviewer/law-gaps/counts");
  const action = useAction();
  const [viewMode, setViewMode] = useState<"topics" | "history">(() => searchParams.get("mode") === "history" ? "history" : "topics");
  const [filter, setFilter] = useState<"ALL" | Lifecycle>("APPROVED");
  const [gradeFilter, setGradeFilter] = useState<string>("ALL");
  const [query, setQuery] = useState(() => searchParams.get("topic") ?? "");
  const [page, setPage] = useState(1);
  const [openedAt] = useState(() => Date.now());
  const [pageSize, setPageSize] = useState(10);
  const [selected, setSelected] = useState<Version | null>(null);
  const [editor, setEditor] = useState<{ version?: Version; clone: boolean; autoExtract?: boolean } | null>(null);
  const [batchAiOpen, setBatchAiOpen] = useState(false);
  const [batchAiNotice, setBatchAiNotice] = useState<string | null>(null);
  const [decision, setDecision] = useState<{ version: Version; status: "APPROVED" | "RETIRED" | "DELETE" } | null>(null);

  const all = useMemo(() => resource.data ?? [], [resource.data]);

  const deepVersionId = searchParams.get("versionId");
  const deepSchemaId = searchParams.get("schemaId");
  const deepVersionNum = searchParams.get("version");
  const deepTarget = useMemo(() => {
    if (all.length === 0) return null;
    if (deepVersionId) {
      const exact = all.find(item => item.id === deepVersionId);
      if (exact) return exact;
    }
    if (!deepSchemaId) return null;
    const candidates = all.filter(item => item.schemaId.toLowerCase() === deepSchemaId.toLowerCase());
    if (deepVersionNum) {
      const matchedVer = candidates.find(item => item.version.toLowerCase() === deepVersionNum.toLowerCase());
      if (matchedVer) return matchedVer;
    }
    return candidates.find(item => item.lifecycleStatus === "APPROVED")
      ?? candidates.find(item => item.lifecycleStatus === "DRAFT")
      ?? candidates[0]
      ?? null;
  }, [deepVersionId, deepSchemaId, deepVersionNum, all]);
  const activeSelected = selected ?? deepTarget;

  const clearSelection = () => {
    setSelected(null);
    if (searchParams.has("schemaId") || searchParams.has("topic") || searchParams.has("versionId") || searchParams.has("version")) {
      const next = new URLSearchParams(searchParams);
      next.delete("schemaId");
      next.delete("topic");
      next.delete("versionId");
      next.delete("version");
      setSearchParams(next, { replace: true });
    }
  };

  const count = (status: Lifecycle) => all.filter(version => version.lifecycleStatus === status).length;
  const approvedVersions = useMemo(() => all.filter(v => v.lifecycleStatus === "APPROVED"), [all]);
  const draftVersions = useMemo(() => all.filter(v => v.lifecycleStatus === "DRAFT"), [all]);
  const retiredCount = count("RETIRED");
  const openGaps = gapsResource.data?.OPEN ?? 0;

  // Unique topics approved within the last 30 days
  const recentApprovedCount = useMemo(() => {
    const cutoff = openedAt - 30 * 24 * 60 * 60 * 1000;
    const recentSchemas = new Set<string>();
    all.forEach(v => {
      const stamp = v.approvedAt ?? (v.lifecycleStatus === "APPROVED" ? v.createdAt : null);
      if (!stamp) return;
      const ms = Date.parse(stamp);
      if (!Number.isNaN(ms) && ms >= cutoff) {
        recentSchemas.add(v.schemaId.toLowerCase());
      }
    });
    return recentSchemas.size;
  }, [all, openedAt]);

  // Available grades for the toolbar filter
  const gradeOptions = useMemo(() => {
    const base = ["10", "11", "12"];
    const extra = new Set<string>();
    let hasUnset = false;
    all.forEach(v => {
      const g = rawGradeOf(v);
      if (!g) {
        hasUnset = true;
      } else if (!base.includes(g)) {
        extra.add(g);
      }
    });
    const ordered = [...base, ...Array.from(extra).sort((a, b) => a.localeCompare(b, "vi", { numeric: true }))];
    return { grades: ordered, hasUnset };
  }, [all]);

  // Top 5 most recently approved topics for quick inspection
  const recentApprovedList = useMemo(() => {
    return approvedVersions
      .map(v => ({
        version: v,
        ts: Date.parse(v.approvedAt ?? v.createdAt ?? "") || 0,
      }))
      .sort((a, b) => b.ts - a.ts)
      .slice(0, 5)
      .map(item => item.version);
  }, [approvedVersions]);

  // Active (APPROVED) topic distribution by grade
  const gradeBreakdown = useMemo(() => {
    const counts = new Map<string, number>([["10", 0], ["11", 0], ["12", 0]]);
    let unsetCount = 0;
    approvedVersions.forEach(v => {
      const g = rawGradeOf(v);
      if (!g) {
        unsetCount += 1;
      } else {
        counts.set(g, (counts.get(g) ?? 0) + 1);
      }
    });
    const items = Array.from(counts.entries()).map(([grade, total]) => ({
      key: grade,
      shortLabel: `L${grade}`,
      label: `Lớp ${grade}`,
      count: total,
    }));
    if (unsetCount > 0) {
      items.push({ key: "UNSET", shortLabel: "Khác", label: "Chưa gắn lớp", count: unsetCount });
    }
    return items;
  }, [approvedVersions]);

  const gradeScoped = useMemo(() => {
    if (gradeFilter === "ALL") return all;
    return all.filter(version => {
      const g = rawGradeOf(version);
      return gradeFilter === "UNSET" ? !g : g === gradeFilter;
    });
  }, [all, gradeFilter]);

  const tabCounts = useMemo(() => {
    let draft = 0;
    let approved = 0;
    let retired = 0;
    gradeScoped.forEach(version => {
      if (version.lifecycleStatus === "DRAFT") draft += 1;
      else if (version.lifecycleStatus === "APPROVED") approved += 1;
      else if (version.lifecycleStatus === "RETIRED") retired += 1;
    });
    return { draft, approved, retired, all: gradeScoped.length };
  }, [gradeScoped]);

  const rows = useMemo(
    () => gradeScoped
      .filter(version => {
        if (filter !== "ALL" && version.lifecycleStatus !== filter) return false;
        return matches(query, version.schemaId, version.name, version.topic, version.version, gradeOf(version));
      })
      .sort((a, b) => ORDER.indexOf(a.lifecycleStatus) - ORDER.indexOf(b.lifecycleStatus)),
    [gradeScoped, filter, query],
  );

  const sharedCatalogue = useMemo(() => {
    const roles: Record<string, unknown> = {};
    const kinds: Record<string, unknown> = {};
    const forceKinds: Record<string, unknown> = {};
    all.forEach(version => {
      const cat = asRecord(asRecord(version.definition).lawCatalogue);
      Object.entries(asRecord(cat.roles)).forEach(([k, v]) => { if (!(k in roles)) roles[k] = v; });
      Object.entries(asRecord(cat.kinds)).forEach(([k, v]) => { if (!(k in kinds)) kinds[k] = v; });
      Object.entries(asRecord(cat.forceKinds)).forEach(([k, v]) => { if (!(k in forceKinds)) forceKinds[k] = v; });
    });
    return { roles, kinds, forceKinds };
  }, [all]);

  const totalPages = pageSize > 0 ? Math.max(1, Math.ceil(rows.length / pageSize)) : 1;
  const currentPage = Math.min(page, totalPages);
  const visibleRows = pageSize > 0 ? rows.slice((currentPage - 1) * pageSize, currentPage * pageSize) : rows;
  const currentApprovedFor = (target?: Version) =>
    target ? all.find(item => item.id !== target.id && item.schemaId.toLowerCase() === target.schemaId.toLowerCase() && item.lifecycleStatus === "APPROVED") : undefined;

  const changeLifecycle = async () => {
    if (!decision) return;
    const targetId = decision.version.id;
    const isDelete = decision.status === "DELETE";
    let updatedVersion: Version | undefined;
    const pickIsDelete = () => {
      if (isDelete) return "Đã xoá bản nháp.";
      if (decision.status === "APPROVED") return "Đã phê duyệt phiên bản mới. Phiên bản cũ cùng chủ đề đã được chuyển sang ngừng dùng.";
      return "Đã ngừng sử dụng phiên bản.";
    };
    const ok = await action.run(
      async () => {
        if (isDelete) {
          await api.delete(`/reviewer/schema-versions/${targetId}`);
        } else {
          const response = await api.put<Version>(`/reviewer/schema-versions/${targetId}/lifecycle`, null, { params: { status: decision.status } });
          updatedVersion = response.data;
        }
      },
      pickIsDelete(),
    );
    if (ok) {
      if (isDelete) {
        resource.setData(prev => (prev ?? []).filter(item => item.id !== targetId));
        if (activeSelected?.id === targetId) clearSelection();
      } else if (updatedVersion) {
        const nextVersion = updatedVersion;
        resource.setData(prev => (prev ?? []).map(item => { if (item.id === targetId) { return nextVersion; } if (decision.status === "APPROVED" && item.schemaId.toLowerCase() === nextVersion.schemaId.toLowerCase() && item.lifecycleStatus === "APPROVED") { return { ...item, lifecycleStatus: "RETIRED" }; } return item; }));
        if (activeSelected?.id === targetId) setSelected(nextVersion);
      }
      setDecision(null);
      void queryClient.invalidateQueries({ queryKey: apiKey("/reviewer/schemas/summary") });
      void queryClient.invalidateQueries({ queryKey: apiKey("/reviewer/schemas/history") });
      void queryClient.invalidateQueries({ queryKey: apiKey(`/reviewer/schema-versions/${targetId}/history`) });
      void resource.refresh();
    }
  };

  const handleEditorSaved = (outcome?: VersionSaveOutcome) => {
    if (outcome?.deletedId) {
      resource.setData(prev => (prev ?? []).filter(item => item.id !== outcome.deletedId));
    } else if (outcome?.saved) {
      const saved = outcome.saved;
      resource.setData(prev => {
        const list = prev ?? [];
        const updated = list.some(item => item.id === saved.id)
          ? list.map(item => item.id === saved.id ? saved : item)
          : [saved, ...list];
        if (saved.lifecycleStatus !== "APPROVED") return updated;
        return updated.map(item => (
          item.id !== saved.id
          && item.schemaId.toLowerCase() === saved.schemaId.toLowerCase()
          && item.lifecycleStatus === "APPROVED"
            ? { ...item, lifecycleStatus: "RETIRED" }
            : item
        ));
      });
    }
    setEditor(null);
    void queryClient.invalidateQueries({ queryKey: apiKey("/reviewer/schemas/summary") });
    void queryClient.invalidateQueries({ queryKey: apiKey("/reviewer/schemas/history") });
    if (outcome?.saved?.id) {
      void queryClient.invalidateQueries({ queryKey: apiKey(`/reviewer/schema-versions/${outcome.saved.id}/history`) });
    }
    void resource.refresh();
  };

  if (editor) {
    return (
      <VersionEditorModal
        initial={editor.version}
        clone={editor.clone}
        autoOpenExtract={editor.autoExtract}
        sharedCatalogue={sharedCatalogue}
        existingSchemas={all}
        onClose={() => setEditor(null)}
        onSaved={handleEditorSaved}
      />
    );
  }

  if (activeSelected) {
    const selectedFamily = all
      .filter(v => v.schemaId.toLowerCase() === activeSelected.schemaId.toLowerCase())
      .sort((a, b) => Date.parse(b.createdAt ?? "") - Date.parse(a.createdAt ?? ""));
    return (
      <>
        <VersionDetail
          version={activeSelected}
          familyVersions={selectedFamily}
          sharedCatalogue={sharedCatalogue}
          onSelectVersion={ver => setSelected(ver)}
          onClose={clearSelection}
          onEdit={() => { setEditor({ version: activeSelected, clone: activeSelected.lifecycleStatus !== "DRAFT" }); clearSelection(); }}
          onApprove={activeSelected.lifecycleStatus === "DRAFT" ? () => setDecision({ version: activeSelected, status: "APPROVED" }) : undefined}
          onDelete={activeSelected.lifecycleStatus === "DRAFT" ? () => setDecision({ version: activeSelected, status: "DELETE" }) : undefined}
        />
        {decision && <DecisionDialog decision={decision} previousApproved={currentApprovedFor(decision.version)} busy={action.busy} feedback={action.feedback} onClose={() => setDecision(null)} onConfirm={() => void changeLifecycle()} />}
      </>
    );
  }

  const renderTopicList = () => (
    <div className={s.mainCol}>
      <section className={s.card} aria-label="Danh sách chủ đề">
        <div className={s.toolbar}>
          <fieldset className={s.seg} data-ui="group" aria-label="Lọc trạng thái">
            <button type="button" className={s.segItem} aria-pressed={filter === "DRAFT"} onClick={() => { setFilter("DRAFT"); setPage(1); }}>
              Bản nháp ({tabCounts.draft})
            </button>
            <button type="button" className={s.segItem} aria-pressed={filter === "APPROVED"} onClick={() => { setFilter("APPROVED"); setPage(1); }}>
              Đang dùng ({tabCounts.approved})
            </button>
            <button type="button" className={s.segItem} aria-pressed={filter === "RETIRED"} onClick={() => { setFilter("RETIRED"); setPage(1); }}>
              Ngừng dùng ({tabCounts.retired})
            </button>
            <button type="button" className={s.segItem} aria-pressed={filter === "ALL"} onClick={() => { setFilter("ALL"); setPage(1); }}>
              Tất cả ({tabCounts.all})
            </button>
          </fieldset>

          <select
            className={s.gradeSelect}
            aria-label="Lọc theo khối lớp"
            value={gradeFilter}
            onChange={event => { setGradeFilter(event.target.value); setPage(1); }}
          >
            <option value="ALL">Tất cả lớp</option>
            {gradeOptions.grades.map(grade => (
              <option key={grade} value={grade}>Lớp {grade}</option>
            ))}
            {gradeOptions.hasUnset && <option value="UNSET">Chưa gắn lớp</option>}
          </select>

          <div className={s.searchWrap}>
            <svg className={s.searchIcon} width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <circle cx="11" cy="11" r="7" /><path d="m21 21-4.3-4.3" />
            </svg>
            <input
              type="search"
              className={s.searchInput}
              aria-label="Tìm chủ đề"
              placeholder="Tìm tên hoặc mã chủ đề"
              value={query}
              onChange={event => { setQuery(event.target.value); setPage(1); }}
            />
          </div>

          <button
            type="button"
            className={s.iconBtn}
            onClick={() => void resource.refresh()}
            disabled={resource.refreshing}
            aria-label="Làm mới danh sách chủ đề"
            title="Làm mới"
          >
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={resource.refreshing ? s.spin : undefined} aria-hidden="true">
              <path d="M21 12a9 9 0 1 1-2.64-6.36" /><polyline points="21 3 21 9 15 9" />
            </svg>
          </button>
        </div>

        <LoadState {...resource} headers={["Chủ đề", "Phiên bản", "Trạng thái", "Thao tác"]} />
        {action.feedback}

        {!resource.loading && (
          <>
            <div className={s.scroll}>
              <table className={s.table}>
                <thead>
                  <tr>
                    <th>Chủ đề</th>
                    <th>Phiên bản</th>
                    <th>Trạng thái</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {visibleRows.map(version => {
                    const grade = gradeOf(version);
                    return (
                      <tr key={version.id}>
                        <td>
                          <button type="button" className={s.topicLink} onClick={() => setSelected(version)}>
                            {version.name || version.schemaId}
                          </button>
                          <span className={s.codeMono}>
                            {version.schemaId}{grade ? ` · ${grade}` : ""}
                          </span>
                        </td>
                        <td>
                          <span className={s.verMono}>v{version.version}</span>
                          {version.createdAt && <span className={s.dateSmall}>{formatDate(version.createdAt)}</span>}
                        </td>
                        <td>
                          <LifecyclePill status={version.lifecycleStatus} />
                        </td>
                        <td className={s.actionsCell}>
                          <div className={s.actionsWrap}>
                            {version.lifecycleStatus === "APPROVED" && (
                              <button type="button" className={s.surfaceBtn} onClick={() => setEditor({ version, clone: true })}>
                                Tạo phiên bản mới
                              </button>
                            )}
                            {version.lifecycleStatus === "DRAFT" && (
                              <button type="button" className={s.surfaceBtn} onClick={() => setEditor({ version, clone: false })}>
                                Sửa bản nháp
                              </button>
                            )}
                            {version.lifecycleStatus === "RETIRED" && (
                              <button type="button" className={s.surfaceBtn} onClick={() => setEditor({ version, clone: true })}>
                                Nhân bản
                              </button>
                            )}
                            <RowActions
                              subject={version.name || version.schemaId}
                              actions={[
                                { label: "Xem chi tiết", onSelect: () => setSelected(version) },
                                ...(version.lifecycleStatus === "DRAFT" ? [
                                  { label: "Phê duyệt", onSelect: () => setDecision({ version, status: "APPROVED" }) },
                                  { label: "Xoá bản nháp", danger: true, onSelect: () => setDecision({ version, status: "DELETE" }) },
                                ] : []),
                                ...(version.lifecycleStatus === "APPROVED" ? [
                                  { label: "Ngừng dùng", danger: true, onSelect: () => setDecision({ version, status: "RETIRED" }) },
                                ] : []),
                              ]}
                            />
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              {!resource.error && rows.length === 0 && (
                <p className={s.empty}>
                  {query || filter !== "ALL" || gradeFilter !== "ALL" ? "Không có chủ đề phù hợp." : "Chưa có chủ đề nào. Bấm “Thêm chủ đề” để bắt đầu."}
                </p>
              )}
            </div>

            <footer className={s.pager}>
              <span>
                Hiển thị {rows.length ? (currentPage - 1) * pageSize + 1 : 0}–{Math.min(currentPage * pageSize, rows.length)} / {rows.length} chủ đề
              </span>
              <div className={s.pagerActions}>
                <select
                  className={s.selectSm}
                  aria-label="Số dòng mỗi trang"
                  value={String(pageSize)}
                  onChange={event => { setPageSize(Number(event.target.value)); setPage(1); }}
                >
                  {[5, 10, 20].map(val => <option key={val} value={val}>Số dòng mỗi trang {val}</option>)}
                </select>
                <button type="button" className={s.surfaceBtn} disabled={currentPage <= 1} onClick={() => setPage(p => Math.max(1, p - 1))}>
                  ← Trước
                </button>
                <button type="button" className={s.surfaceBtn} disabled={currentPage >= totalPages} onClick={() => setPage(p => Math.min(totalPages, p + 1))}>
                  Sau →
                </button>
              </div>
            </footer>
          </>
        )}
      </section>
    </div>
  );

  const renderStats = () => (
    <section className={s.stats} aria-label="Chỉ số chủ đề vật lý">
      <article className={`${s.stat} ${s.statLav}`}>
        <span className={`${s.statIcon} ${s.icPlum}`} aria-hidden="true">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" /><path d="M14 2v6h6M16 13H8M16 17H8" />
          </svg>
        </span>
        <span className={s.statLabel}>Chủ đề đang dùng</span>
        <strong className={s.statVal}>{number(approvedVersions.length)}</strong>
        <span className={s.statHint}>{number(retiredCount)} đã ngừng dùng</span>
      </article>

      <article className={`${s.stat} ${s.statLav}`}>
        <span className={`${s.statIcon} ${s.icPlum}`} aria-hidden="true">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" /><path d="M14 2v6h6M16 13H8M16 17H8" />
          </svg>
        </span>
        <span className={s.statLabel}>Bản nháp</span>
        <strong className={s.statVal}>{number(draftVersions.length)}</strong>
        <span className={s.statHint}>Chờ phê duyệt</span>
      </article>

      <article className={`${s.stat} ${s.statLav}`}>
        <span className={`${s.statIcon} ${s.icPlum}`} aria-hidden="true">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <circle cx="12" cy="12" r="9" /><path d="m8.5 12.5 2.4 2.4 4.8-5.2" />
          </svg>
        </span>
        <span className={s.statLabel}>Đã duyệt gần đây</span>
        <strong className={s.statVal}>{number(recentApprovedCount)}</strong>
        <span className={s.statHint}>Trong 30 ngày qua</span>
      </article>

      <article className={`${s.stat} ${s.statMint}`}>
        <span className={`${s.statIcon} ${s.icTeal}`} aria-hidden="true">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20" /><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z" />
          </svg>
        </span>
        <span className={s.statLabel}>Số lượng chủ đề có trong từng lớp</span>
        <ul className={s.gradeStatList}>
          {gradeBreakdown.map(item => (
            <li key={item.key} className={s.gradeStatItem}>
              <span>{item.label}:</span>
              <b>{number(item.count)}</b>
            </li>
          ))}
        </ul>
      </article>
    </section>
  );

  return (
    <div className={s.page}>
      {/* Page Header */}
      <header className={s.heading}>
        <div className={s.headingCopy}>
          <h1 className={s.title}>Chủ đề vật lý</h1>
          <p className={s.sub}>Đối tượng, đại lượng và định luật của từng chủ đề. Bản đã duyệt không sửa được, hãy tạo phiên bản mới.</p>
        </div>
        <div className={s.headingRight}>
          <fieldset className={s.seg} data-ui="group" aria-label="Chế độ xem chủ đề vật lý">
            <button
              type="button"
              className={s.segItem}
              aria-pressed={viewMode === "topics"}
              onClick={() => setViewMode("topics")}
            >
              Danh sách chủ đề
            </button>
            <button
              type="button"
              className={s.segItem}
              aria-pressed={viewMode === "history"}
              onClick={() => setViewMode("history")}
            >
              Lịch sử thay đổi
            </button>
          </fieldset>
          <Button type="button" variant="soft" color="teal" size="2" onClick={() => setBatchAiOpen(true)}>
            Tạo chủ đề mới với AI
          </Button>
          <button type="button" className={s.primaryBtn} onClick={() => setEditor({ clone: false })}>
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M12 5v14M5 12h14" />
            </svg>
            Thêm chủ đề
          </button>
          <TopicsArt />
        </div>
      </header>

      {batchAiNotice && (
        <div className="reviewer-diff" style={{ marginBottom: 14, display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
          <Text size="2">{batchAiNotice}</Text>
          <Button type="button" variant="ghost" color="gray" size="1" onClick={() => setBatchAiNotice(null)}>Ẩn</Button>
        </div>
      )}
      {viewMode === "history" ? (
        <VersionHistoryDesk
          embedded
          onOpenVersion={(versionId, schemaId) => {
            const target = all.find(v => v.id === versionId)
              ?? all.find(v => v.schemaId.toLowerCase() === schemaId.toLowerCase());
            if (target) setSelected(target);
          }}
        />
      ) : (
        <>

      {/* 4 Tinted KPI Cards */}
      {renderStats()}

      {/* Main 2-Column Split */}
      <div className={s.split}>
        {/* Left Main Column */}
        {renderTopicList()}

        {/* Right Insight Column */}
        <aside className={s.asideCol}>
          <button
            type="button"
            className={`${s.card} ${s.actionCard}`}
            onClick={() => navigate("/reviewer/gaps")}
          >
            <div className={s.actionCardTop}>
              <div>
                <h2 className={s.cardTitle}>Định luật cần rà soát</h2>
                <p className={s.actionCardHint}>Đang chờ kiểm duyệt</p>
              </div>
              <span className={`${s.statIcon} ${s.icPlum} ${s.actionCardIcon}`} aria-hidden="true">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M3 3v18h18" /><path d="m19 9-5 5-4-4-3 3" />
                </svg>
              </span>
            </div>
            <div className={s.actionCardFoot}>
              <strong className={s.actionCardVal}>{number(openGaps)}</strong>
              <span className={s.actionCardLink}>Đi tới xử lý →</span>
            </div>
          </button>

          {recentApprovedList.length > 0 && (
            <section className={s.card} aria-label="Chủ đề vừa duyệt gần đây">
              <div className={s.cardHead}>
                <h2 className={s.cardTitle}>Vừa duyệt gần đây</h2>
                <button
                  type="button"
                  className={s.cardLinkBtn}
                  onClick={() => setViewMode("history")}
                >
                  Lịch sử →
                </button>
              </div>
              <div className={s.cardBody}>
                <div className={s.recentList}>
                  {recentApprovedList.map(version => {
                    const grade = gradeOf(version);
                    const stamp = version.approvedAt ?? version.createdAt;
                    return (
                      <button
                        key={version.id}
                        type="button"
                        className={s.recentItem}
                        onClick={() => setSelected(version)}
                      >
                        <div className={s.recentTop}>
                          <span className={s.recentName}>{version.name || version.schemaId}</span>
                          <span className={s.recentVer}>v{version.version}</span>
                        </div>
                        <span className={s.recentMeta}>
                          {[grade, stamp ? formatDate(stamp) : ""].filter(Boolean).join(" · ")}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </section>
          )}
        </aside>
      </div>
        </>
      )}

      {decision && (
        <DecisionDialog
          decision={decision}
          previousApproved={currentApprovedFor(decision.version)}
          busy={action.busy}
          feedback={action.feedback}
          onClose={() => setDecision(null)}
          onConfirm={() => void changeLifecycle()}
        />
      )}
      {batchAiOpen && (
        <AiTopicBatchCreatorModal
          existingSchemas={all}
          onClose={() => setBatchAiOpen(false)}
          onCreatedDrafts={count => {
            setBatchAiOpen(false);
            setFilter("DRAFT");
            setPage(1);
            setBatchAiNotice(`Đã đưa ${count} chủ đề mới vào danh sách Bản nháp. Bạn có thể mở từng bản nháp để chỉnh sửa, thử tạo mô phỏng rồi Phê duyệt.`);
            void queryClient.invalidateQueries({ queryKey: apiKey("/reviewer/schemas/summary") });
            void resource.refresh();
          }}
        />
      )}
    </div>
  );
}

function summarizeRecordDiff(
  prev: Record<string, unknown>,
  next: Record<string, unknown>,
  labelOf: (key: string, val: unknown) => string = (key) => key,
) {
  const prevKeys = new Set(Object.keys(prev));
  const nextKeys = new Set(Object.keys(next));
  const added = [...nextKeys].filter(k => !prevKeys.has(k)).map(k => labelOf(k, next[k]));
  const removed = [...prevKeys].filter(k => !nextKeys.has(k)).map(k => labelOf(k, prev[k]));
  const changed = [...nextKeys]
    .filter(k => prevKeys.has(k) && JSON.stringify(prev[k]) !== JSON.stringify(next[k]))
    .map(k => labelOf(k, next[k]));
  return { added, removed, changed };
}

function summarizeArrayDiff(
  prev: unknown,
  next: unknown,
  keyOf: (item: Record<string, unknown>) => string,
  labelOf: (item: Record<string, unknown>, key: string) => string,
) {
  const toMap = (list: unknown) => {
    const map: Record<string, unknown> = {};
    if (Array.isArray(list)) {
      list.forEach((item, index) => {
        const rec = asRecord(item);
        const key = keyOf(rec) || String(index);
        map[key] = item;
      });
    }
    return map;
  };
  return summarizeRecordDiff(toMap(prev), toMap(next), (k, val) => labelOf(asRecord(val), k));
}

function formatDiffNames(names: string[], max = 5) {
  if (names.length <= max) return names.join(", ");
  return `${names.slice(0, max).join(", ")} (+${names.length - max} mục khác)`;
}

function VersionDiffBox({ previous, next, collapsible = false }: Readonly<{ previous: Version; next: Version; collapsible?: boolean }>) {
  const prevDef = asRecord(previous.definition);
  const nextDef = asRecord(next.definition);
  const prevCat = asRecord(prevDef.lawCatalogue);
  const nextCat = asRecord(nextDef.lawCatalogue);
  const rows = [
    {
      label: "Định luật",
      ...summarizeArrayDiff(prevCat.laws, nextCat.laws, r => textOf(r.id ?? r.title), (r, k) => textOf(r.title || k)),
    },
    {
      label: "Danh mục đại lượng",
      ...summarizeRecordDiff(asRecord(prevCat.roles), asRecord(nextCat.roles), (k, v) => textOf(v || k).split("(")[0].trim() || k),
    },
    {
      label: "Vật thể gợi ý",
      ...summarizeArrayDiff(prevDef.objectTypes, nextDef.objectTypes, r => textOf(r.type ?? r.label), (r, k) => textOf(r.label || k)),
    },
    {
      label: "Đại lượng gợi ý",
      ...summarizeArrayDiff(prevDef.quantityDefinitions, nextDef.quantityDefinitions, r => textOf(r.key ?? r.label), (r, k) => textOf(r.label || k)),
    },
  ].filter(item => item.added.length > 0 || item.changed.length > 0 || item.removed.length > 0);
  const metaChanged = previous.name !== next.name || previous.topic !== next.topic;
  const totalAdded = rows.reduce((sum, r) => sum + r.added.length, 0);
  const totalChanged = rows.reduce((sum, r) => sum + r.changed.length, 0);
  const totalRemoved = rows.reduce((sum, r) => sum + r.removed.length, 0);
  const badgeSummary = [
    totalAdded > 0 && `+${totalAdded} thêm`,
    totalChanged > 0 && `~${totalChanged} sửa`,
    totalRemoved > 0 && `-${totalRemoved} xóa`,
  ].filter(Boolean).join(" · ");

  const body = !metaChanged && rows.length === 0 ? (
    <Text as="p" size="2" color="gray" mt="1">Không phát hiện thay đổi nội dung so với v{previous.version}.</Text>
  ) : (
    <ul className="reviewer-diff-list">
      {metaChanged && (
        <li>
          <strong>Thông tin chung:</strong> {previous.name === next.name ? "" : `Tên “${previous.name}” → “${next.name}”`}
          {previous.name === next.name || previous.topic === next.topic ? "" : " · "}
          {previous.topic === next.topic ? "" : `Nhóm “${previous.topic}” → “${next.topic}”`}
        </li>
      )}
      {rows.map(row => (
        <li key={row.label} style={{ display: "flex", flexDirection: "column", gap: 2 }}>
          <div>
            <strong>{row.label}:</strong>{" "}
            {[
              row.added.length > 0 && `+${row.added.length} thêm`,
              row.changed.length > 0 && `~${row.changed.length} sửa`,
              row.removed.length > 0 && `-${row.removed.length} xóa`,
            ].filter(Boolean).join(", ")}
          </div>
          {row.added.length > 0 && (
            <Text size="1" color="green">+ Thêm: {formatDiffNames(row.added)}</Text>
          )}
          {row.changed.length > 0 && (
            <Text size="1" color="amber">~ Sửa: {formatDiffNames(row.changed)}</Text>
          )}
          {row.removed.length > 0 && (
            <Text size="1" color="red">- Xóa: {formatDiffNames(row.removed)}</Text>
          )}
        </li>
      ))}
    </ul>
  );

  if (collapsible) {
    return (
      <details className="reviewer-disclosure" style={{ marginBottom: 14 }}>
        <summary>
          So sánh thay đổi so với bản đang dùng (v{previous.version})
          {badgeSummary ? ` · ${badgeSummary}` : " · Chưa có thay đổi"}
        </summary>
        <div style={{ marginTop: 8 }}>{body}</div>
      </details>
    );
  }

  return (
    <div className="reviewer-diff">
      <Text as="div" size="2" weight="bold">So sánh với bản đang dùng (v{previous.version})</Text>
      {body}
    </div>
  );
}

function DecisionDialog({
  decision,
  previousApproved,
  busy,
  feedback,
  onClose,
  onConfirm,
}: Readonly<{
  decision: { version: Version; status: "APPROVED" | "RETIRED" | "DELETE" };
  previousApproved?: Version;
  busy: boolean;
  feedback: ReactNode;
  onClose: () => void;
  onConfirm: () => void;
}>) {
  const isDelete = decision.status === "DELETE";
  const isApprove = decision.status === "APPROVED";
  let title: string;
  if (isDelete) title = "Xoá bản nháp?";
  else if (isApprove) title = "Phê duyệt phiên bản?";
  else title = "Ngừng sử dụng phiên bản?";
  let actionLabel: string;
  if (busy) actionLabel = isDelete ? "Đang xoá…" : "Đang cập nhật…";
  else if (isDelete) actionLabel = "Xoá bản nháp";
  else actionLabel = isApprove ? "Phê duyệt" : "Ngừng sử dụng";
  const renderIsDelete = () => {
    if (isDelete) return <>
            <li>Bản nháp này sẽ bị <strong>xoá vĩnh viễn</strong> và không thể khôi phục.</li>
            <li>Các phiên bản đang dùng hoặc ngừng dùng của chủ đề không bị ảnh hưởng.</li>
          </>;
    if (isApprove) return <>
            <li>Phiên bản đang dùng trước đó của cùng mã chủ đề sẽ tự chuyển sang <strong>Ngừng dùng</strong>.</li>
            <li>Hệ thống sẽ dùng phiên bản này cho các mô phỏng <strong>mới</strong>. Mô phỏng cũ giữ nguyên phiên bản đã dùng.</li>
            <li>Sau khi phê duyệt, nội dung <strong>không sửa được</strong> — muốn thay đổi phải tạo phiên bản mới.</li>
          </>;
    return <>
            <li>Mô phỏng mới sẽ không dùng phiên bản này nữa.</li>
            <li>Mô phỏng và bài tập đã tạo trước đó vẫn hoạt động bình thường.</li>
          </>;
  };
  return (
    <ReviewerDialog title={title} onClose={onClose}>
      <Text as="p" size="3"><strong>{decision.version.name || decision.version.schemaId}</strong> · v{decision.version.version}</Text>
      {isApprove && previousApproved && <VersionDiffBox previous={previousApproved} next={decision.version} />}
      <ul className="reviewer-consequences">
        {renderIsDelete()}
      </ul>
      {feedback}
      <div className="reviewer-form-footer">
        <Button type="button" variant="soft" color="gray" size="2" onClick={onClose}>Hủy</Button>
        <Button type="button" size="2" color={isApprove ? undefined : "red"} disabled={busy} onClick={onConfirm}>{actionLabel}</Button>
      </div>
    </ReviewerDialog>
  );
}

type SchemaAudit = {
  id: string;
  schemaVersionId: string;
  actorName?: string | null;
  actorEmail?: string | null;
  action: string;
  fromStatus?: string | null;
  toStatus?: string | null;
  note?: string | null;
  createdAt: string;
};

const SCHEMA_AUDIT_ACTION: Record<string, string> = {
  CREATE_DRAFT: "Tạo bản nháp",
  UPDATE_DRAFT: "Cập nhật bản nháp",
  APPROVE: "Phê duyệt phát hành",
  RETIRE: "Ngừng sử dụng",
  AUTO_RETIRE: "Tự động ngừng dùng",
};

function VersionDetail({
  version,
  familyVersions,
  sharedCatalogue,
  onSelectVersion,
  onClose,
  onEdit,
  onApprove,
  onDelete,
}: Readonly<{
  version: Version;
  familyVersions: Version[];
  sharedCatalogue?: Record<string, unknown>;
  onSelectVersion: (ver: Version) => void;
  onClose: () => void;
  onEdit: () => void;
  onApprove?: () => void;
  onDelete?: () => void;
}>) {
  const historyResource = useResource<SchemaAudit[]>(`/reviewer/schema-versions/${version.id}/history`);
  const history = historyResource.data ?? [];
  const [sandboxOpen, setSandboxOpen] = useState(false);
  const definition = (version.definition && typeof version.definition === "object" ? version.definition : {}) as Record<string, unknown>;
  const objects = objectRows(definition.objectTypes);
  const quantities = objectRows(definition.quantityDefinitions);
  const examples = objectRows(definition.capabilities);
  const catalogue = (definition.lawCatalogue && typeof definition.lawCatalogue === "object" ? definition.lawCatalogue : {}) as Record<string, unknown>;
  const limitations = Array.isArray(definition.limitations) ? definition.limitations.map(String) : [];
  const previousApproved = familyVersions.find(v => v.lifecycleStatus === "APPROVED" && v.id !== version.id);

  return (
    <Card size="3" className="reviewer-panel">
      <div className="reviewer-toolbar reviewer-sticky-header" style={{ alignItems: "center", gap: 8 }}>
        <Button type="button" variant="soft" color="gray" size="2" onClick={onClose}>← Danh sách chủ đề</Button>
        <Heading as="h2" size="5" style={{ flex: 1, minWidth: 0 }}>{version.name || version.schemaId} · v{version.version}</Heading>
        {onDelete && <Button type="button" variant="ghost" color="red" size="2" onClick={onDelete}>Xoá bản nháp</Button>}
        <Button type="button" variant="soft" color="teal" size="2" onClick={() => setSandboxOpen(true)}>Thử tạo mô phỏng</Button>
        <Button type="button" variant={onApprove ? "outline" : "solid"} color={onApprove ? "gray" : undefined} size="2" onClick={onEdit}>
          {version.lifecycleStatus === "DRAFT" ? "Sửa bản nháp" : "Tạo phiên bản mới để sửa"}
        </Button>
        {onApprove && <Button type="button" size="2" color="green" onClick={onApprove}>Phê duyệt</Button>}
      </div>
      {sandboxOpen && (
        <TopicSandboxModal
          target={{
            schemaId: version.schemaId,
            version: version.version,
            name: version.name || version.schemaId,
            topic: version.topic || version.schemaId.toUpperCase(),
            lifecycleStatus: version.lifecycleStatus,
            definition,
          }}
          onClose={() => setSandboxOpen(false)}
        />
      )}
      <div className="reviewer-detail-meta">
        <ReviewStatus status={version.lifecycleStatus} />
        <Text size="2" color="gray">Tạo ngày {formatDate(version.createdAt)}</Text>
        <Text size="2" color="gray">· Người tạo: <strong>{version.createdByName || "Hệ thống"}</strong></Text>
        {version.approvedByName && (
          <Text size="2" color="gray">· Người duyệt: <strong>{version.approvedByName}</strong></Text>
        )}
      </div>
      {version.lifecycleStatus === "DRAFT" && previousApproved && (
        <VersionDiffBox previous={previousApproved} next={version} collapsible />
      )}
      <div className="reviewer-summary">
        {typeof definition.description === "string" && <Text as="p" size="2" className="reviewer-context-text">{definition.description}</Text>}
        <Heading as="h3" size="3">Định luật dùng để xác minh mô phỏng</Heading>
        <Text as="p" size="2" color="gray">AI viết mô hình theo mô tả của giáo viên; hệ thống tính rồi đối chiếu kết quả với từng định luật dưới đây.</Text>
        <LawBook value={catalogue} shared={sharedCatalogue} />
        <details className="reviewer-disclosure">
          <summary>Vật và đại lượng thường gặp trong đề bài (gợi ý cho AI): {objects.length} vật, {quantities.length} đại lượng</summary>
          <div className="reviewer-chips">{objects.map((item, index) => <Badge key={"o" + index} color="gray" variant="soft" size="2">{textOf(item.label ?? item.type ?? "—")}</Badge>)}</div>
          <div className="reviewer-chips" style={{ marginTop: 8 }}>{quantities.map((item, index) => <Badge key={"q" + index} color="indigo" variant="soft" size="2">{textOf(item.label ?? item.key ?? "—")}{item.symbol ? ` (${textOf(item.symbol)})` : ""}</Badge>)}</div>
        </details>
        {examples.length > 0 && (
          <details className="reviewer-disclosure">
            <summary>Bài mẫu ({examples.length}) — chỉ để tham khảo</summary>
            <Text as="p" size="1" color="gray" mb="2">Ví dụ về kí hiệu và công thức cho AI, và để mở lại mô phỏng đã lưu trước đây. Chúng không còn quyết định mô phỏng nào được tạo.</Text>
            <ul>{examples.map((item, index) => <li key={index} /* NOSONAR: read-only list rebuilt from the same data on every render and never reordered; its position is its identity */><Text size="2">{textOf(item.title ?? item.capabilityId)}</Text></li>)}</ul>
          </details>
        )}
        {limitations.length > 0 && (
          <>
            <Heading as="h3" size="2">Giới hạn</Heading>
            <ul className="reviewer-consequences">{limitations.map(item => <li key={item}>{item}</li>)}</ul>
          </>
        )}
      </div>
      {(history.length > 0 || familyVersions.length > 1) && (
        <details className="reviewer-disclosure" open>
          <summary>Lịch sử phiên bản ({familyVersions.length} phiên bản · {history.length} thao tác)</summary>
          {familyVersions.length > 1 && (
            <table className="reviewer-mini-table" style={{ marginBottom: history.length > 0 ? 12 : 0 }}>
              <thead><tr><th>Phiên bản</th><th>Trạng thái</th><th>Người tạo</th><th>Người duyệt</th><th>Ngày tạo</th><th /></tr></thead>
              <tbody>
                {familyVersions.map(ver => (
                  <tr key={ver.id}>
                    <td><strong>v{ver.version}</strong>{ver.id === version.id ? " (đang xem)" : ""}</td>
                    <td>{reviewerStatusLabel(ver.lifecycleStatus)}</td>
                    <td>{ver.createdByName || "Hệ thống"}</td>
                    <td>{ver.approvedByName || "—"}</td>
                    <td>{formatDate(ver.createdAt)}</td>
                    <td>
                      {ver.id !== version.id && (
                        <button type="button" className={s.inlineTopicLink} onClick={() => onSelectVersion(ver)}>
                          Mở v{ver.version} →
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          {history.length > 0 && (
            <table className="reviewer-mini-table">
              <thead><tr><th>Thời điểm</th><th>Người thực hiện</th><th>Hành động</th><th>Trạng thái</th><th>Ghi chú</th></tr></thead>
              <tbody>
                {history.map(entry => (
                  <tr key={entry.id}>
                    <td title={formatDate(entry.createdAt)}>{timeAgo(entry.createdAt) || formatDate(entry.createdAt)}</td>
                    <td>{entry.actorName || entry.actorEmail || "Hệ thống"}</td>
                    <td>{SCHEMA_AUDIT_ACTION[entry.action] ?? entry.action}</td>
                    <td>{entry.fromStatus ? `${reviewerStatusLabel(entry.fromStatus)} → ` : ""}{entry.toStatus ? reviewerStatusLabel(entry.toStatus) : "—"}</td>
                    <td>{entry.note || "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </details>
      )}
      <details className="reviewer-disclosure">
        <summary>Thông tin kỹ thuật</summary>
        <dl className="reviewer-evidence-grid">
          <div><dt>Mã chủ đề</dt><dd><code>{version.schemaId}</code></dd></div>
          <div><dt>Số lần chỉnh sửa</dt><dd>{version.recordVersion ?? 0}</dd></div>
          <div><dt>Mã kiểm tra nội dung</dt><dd><code>{version.definitionChecksum ?? "—"}</code></dd></div>
        </dl>
        <pre className="reviewer-json">{JSON.stringify(version.definition, null, 2)}</pre>
      </details>
    </Card>
  );
}
