import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { Badge, Button, Card, Heading, Text, TextField } from "@radix-ui/themes";
import api from "../../../shared/api/client";
import { useAction } from "../../../shared/hooks/operationsData";
import type { Version } from "../model/reviewerTypes";
import { ReviewerDialog } from "./ReviewerDialog";
import { TopicDefinitionForm, type UnsavedTopicDiff } from "./TopicDefinitionForm";
import { TopicSandboxModal } from "./TopicSandboxModal";
import { TopicAiExtractDialog, type ExtractedTopicPayload } from "./TopicAiExtractDialog";
import { parseRelation } from "../model/lawText";
import { textOf } from "../../../shared/lib/textOf";

type Definition = Record<string, unknown>;
type DryRunResult = { valid: boolean; errors: string[]; openGapsTotal: number; coveredCount: number; gaps: { id: string; kind: string; label: string; occurrences: number; covered: boolean }[] };
type ExistingSchemaRef = { schemaId: string; version?: string; name?: string; topic?: string };

const SCHEMA_ID_PATTERN = /^[a-z][a-z0-9_]*$/;
const CUSTOM_TOPIC_VALUE = "__CUSTOM__";

function slugifySchemaId(raw: string): string {
  const ascii = raw
    .normalize("NFD")
    .replaceAll(/[\u0300-\u036f]/g, "")
    .replaceAll(/[đĐ]/g, "d")
    .toLowerCase()
    .replaceAll(/[^a-z0-9]+/g, "_")
    .replaceAll(/^_+|_+$/g, "");
  if (!ascii) return "";
  return ascii.startsWith("thpt_") ? ascii : `thpt_${ascii}`;
}

function normalizeTopicGroup(raw: string): string {
  return raw
    .normalize("NFD")
    .replaceAll(/[\u0300-\u036f]/g, "")
    .replaceAll(/[đĐ]/g, "D")
    .toUpperCase()
    .replaceAll(/[^A-Z0-9]+/g, "_")
    .replaceAll(/^_+|_+$/g, "");
}

function plainObject(value: unknown): Definition {
  return value && typeof value === "object" && !Array.isArray(value) ? structuredClone(value as Definition) : {};
}

/** 1.0 → 1.1, 2.3.4 → 2.3.5, past the versions already taken; anything else is left for the reviewer to type. */
function nextVersion(version: string | undefined, taken: ReadonlySet<string | undefined>): string {
  if (!version) return "";
  const parts = version.split(".");
  const last = Number(parts.at(-1));
  if (!Number.isInteger(last)) return "";
  parts[parts.length - 1] = String(last + 1);
  const next = parts.join(".");
  return taken.has(next) ? nextVersion(next, taken) : next;
}

export type VersionSaveOutcome = { saved?: Version; deletedId?: string };

export function VersionEditorModal({
  initial,
  clone,
  autoOpenExtract = false,
  sharedCatalogue,
  existingSchemas = [],
  onClose,
  onSaved,
}: Readonly<{
  initial?: Version;
  clone: boolean;
  autoOpenExtract?: boolean;
  sharedCatalogue?: Definition;
  existingSchemas?: ExistingSchemaRef[];
  onClose: () => void;
  onSaved: (outcome?: VersionSaveOutcome) => void;
}>) {
  const isEdit = Boolean(initial && !clone);
  const lockSchemaId = isEdit || (clone && Boolean(initial));
  const [initialMeta] = useState(() => ({
    schemaId: initial?.schemaId ?? "",
    version: clone ? nextVersion(initial?.version, new Set(existingSchemas.filter(item => item.schemaId === initial?.schemaId).map(item => item.version))) : initial?.version ?? "1.0",
    name: initial?.name ?? "",
    topic: initial?.topic ?? "",
  }));
  const [schemaId, setSchemaId] = useState(initialMeta.schemaId);
  const [schemaIdTouched, setSchemaIdTouched] = useState(lockSchemaId || Boolean(initialMeta.schemaId));
  const [version, setVersion] = useState(initialMeta.version);
  const [name, setName] = useState(initialMeta.name);
  const [topic, setTopic] = useState(initialMeta.topic);
  const topicOptions = useMemo(() => {
    const set = new Set<string>();
    existingSchemas.forEach(item => {
      const t = (item.topic ?? "").trim().toUpperCase();
      if (t) set.add(t);
    });
    if (initialMeta.topic.trim()) set.add(initialMeta.topic.trim().toUpperCase());
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [existingSchemas, initialMeta.topic]);
  const [customTopicMode, setCustomTopicMode] = useState(
    () => Boolean(initialMeta.topic) && !topicOptions.includes(initialMeta.topic.trim().toUpperCase()),
  );
  const navigate = useNavigate();
  const location = useLocation();
  const [definition, setDefinition] = useState<Definition>(() => plainObject(initial?.definition));
  const [confirmAction, setConfirmAction] = useState<"leave" | "delete" | "approve" | null>(null);
  const [pendingRoute, setPendingRoute] = useState<string | null>(null);
  const [dryRunResult, setDryRunResult] = useState<DryRunResult | null>(null);
  const [dryRunBusy, setDryRunBusy] = useState(false);
  const [sandboxOpen, setSandboxOpen] = useState(false);
  const [extractOpen, setExtractOpen] = useState(Boolean(autoOpenExtract));
  const [autoOpenParts, setAutoOpenParts] = useState<string[]>([]);
  const [extractNotice, setExtractNotice] = useState<{
    summary: string;
    skipped?: string;
    targets: Array<{ label: string; anchorId: string; openDetails?: boolean }>;
  } | null>(null);

  const jumpToSection = (anchorId: string, openDetails = false) => {
    const el = document.getElementById(anchorId);
    if (!el) return;
    if (openDetails && el instanceof HTMLDetailsElement) {
      el.open = true;
    }
    el.scrollIntoView({ behavior: "smooth", block: "start" });
  };
  const dryRunRef = useRef<HTMLDivElement | null>(null);
  const action = useAction();
  const [initialDef] = useState<Definition>(() => plainObject(initial?.definition));
  const [original] = useState(() => JSON.stringify(plainObject(initial?.definition)));
  const dirty = JSON.stringify(definition) !== original
    || schemaId !== initialMeta.schemaId
    || version !== initialMeta.version
    || name !== initialMeta.name
    || topic !== initialMeta.topic;

  const unsavedDiff = useMemo<UnsavedTopicDiff>(() => {
    const prevCat = plainObject(initialDef.lawCatalogue);
    const nextCat = plainObject(definition.lawCatalogue);
    const prevLaws = new Map<string, string>();
    if (Array.isArray(prevCat.laws)) {
      prevCat.laws.forEach(item => {
        const rec = plainObject(item);
        const k = textOf(rec.id || rec.title).trim();
        if (k) prevLaws.set(k, JSON.stringify(rec));
      });
    }
    const changedLawKeys = new Set<string>();
    if (Array.isArray(nextCat.laws)) {
      nextCat.laws.forEach(item => {
        const rec = plainObject(item);
        const k = textOf(rec.id || rec.title).trim();
        if (k && prevLaws.get(k) !== JSON.stringify(rec)) changedLawKeys.add(k);
      });
    }
    const prevRoles = plainObject(prevCat.roles);
    const nextRoles = plainObject(nextCat.roles);
    const changedRoleKeys = new Set<string>();
    Object.entries(nextRoles).forEach(([k, v]) => {
      if (JSON.stringify(prevRoles[k]) !== JSON.stringify(v)) changedRoleKeys.add(k);
    });
    return {
      description: textOf(initialDef.description) !== textOf(definition.description),
      hints: JSON.stringify(initialDef.objectTypes ?? []) !== JSON.stringify(definition.objectTypes ?? [])
        || JSON.stringify(initialDef.quantityDefinitions ?? []) !== JSON.stringify(definition.quantityDefinitions ?? []),
      limitations: JSON.stringify(initialDef.limitations ?? []) !== JSON.stringify(definition.limitations ?? []),
      changedLawKeys,
      changedRoleKeys,
    };
  }, [definition, initialDef]);

  const unsavedFieldStyle = (changed: boolean) => changed
    ? { padding: 8, borderRadius: 8, background: "var(--amber-2)", border: "1px solid var(--amber-7)" }
    : undefined;

  const gradeValue = textOf(definition.grade).trim();
  const duplicateSchemaId = !lockSchemaId && Boolean(schemaId.trim())
    && existingSchemas.some(item => item.schemaId.toLowerCase() === schemaId.trim().toLowerCase());
  const invalidSchemaId = !lockSchemaId && Boolean(schemaId.trim()) && !SCHEMA_ID_PATTERN.test(schemaId.trim());
  const duplicateName = !lockSchemaId && Boolean(name.trim())
    && existingSchemas.some(item => (item.name ?? "").trim().toLowerCase() === name.trim().toLowerCase());
  // Leaving with unsaved edits asks first: both browser tab close and sidebar link clicks.
  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); };
    const interceptLink = (event: MouseEvent) => {
      if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const anchor = (event.target as HTMLElement | null)?.closest("a[href]") as HTMLAnchorElement | null;
      if (!anchor || anchor.target === "_blank") return;
      const url = new URL(anchor.href, globalThis.location.origin);
      if (url.origin !== globalThis.location.origin) return;
      const nextRoute = url.pathname + url.search + url.hash;
      const currentRoute = location.pathname + location.search + location.hash;
      if (nextRoute === currentRoute) return;
      event.preventDefault();
      event.stopPropagation();
      setPendingRoute(nextRoute);
      setConfirmAction("leave");
    };
    window.addEventListener("beforeunload", warn);
    document.addEventListener("click", interceptLink, true);
    return () => {
      window.removeEventListener("beforeunload", warn);
      document.removeEventListener("click", interceptLink, true);
    };
  }, [dirty, location.pathname, location.search, location.hash]);
  const leave = () => {
    if (!dirty) { onClose(); return; }
    setPendingRoute(null);
    setConfirmAction("leave");
  };

  const handleNameChange = (nextName: string) => {
    setName(nextName);
    if (!lockSchemaId && !schemaIdTouched) {
      setSchemaId(slugifySchemaId(nextName));
    }
  };

  const handleGradeChange = (nextGrade: string) => {
    setDefinition(prev => {
      const next = { ...prev };
      if (nextGrade) next.grade = nextGrade;
      else delete next.grade;
      return next;
    });
  };

  const applyExtractedTopic = (payload: ExtractedTopicPayload, meta: { usedModel?: string; tokens?: number }) => {
    const addedSummary: string[] = [];
    const skippedDuplicates: string[] = [];
    const newlyOpenedParts: string[] = [];
    const jumpTargets: Array<{ label: string; anchorId: string; openDetails?: boolean }> = [];
    if (!name.trim() && payload.name?.trim()) {
      const nextName = payload.name.trim();
      setName(nextName);
      if (!lockSchemaId && !schemaIdTouched) {
        setSchemaId(slugifySchemaId(nextName));
      }
      addedSummary.push("tên chủ đề");
    }
    if (!topic.trim() && payload.topic?.trim()) {
      const normalized = normalizeTopicGroup(payload.topic.trim());
      if (normalized) {
        setTopic(normalized);
        if (!topicOptions.includes(normalized)) setCustomTopicMode(true);
        addedSummary.push("nhóm chủ đề");
      }
    }

    const next: Definition = structuredClone(definition);

      if (!textOf(next.grade).trim() && payload.grade && ["10", "11", "12"].includes(payload.grade.trim())) {
        next.grade = payload.grade.trim();
        addedSummary.push(`Lớp ${payload.grade.trim()}`);
      }
      if (!textOf(next.description).trim() && payload.description?.trim()) {
        next.description = payload.description.trim();
        addedSummary.push("mô tả chủ đề");
      }

      // Append objectTypes without removing or overwriting existing ones
      if (Array.isArray(payload.objectTypes) && payload.objectTypes.length > 0) {
        const existing = Array.isArray(next.objectTypes) ? [...(next.objectTypes as Record<string, unknown>[])] : [];
        const seen = new Set(existing.map(o => textOf(o.type || o.label).trim().toLowerCase()).filter(Boolean));
        let added = 0;
        payload.objectTypes.forEach(item => {
          const label = (item.label ?? "").trim();
          const type = (item.type ?? "").trim();
          const key = (type || label).toLowerCase();
          if (!key) return;
          if (seen.has(key)) {
            skippedDuplicates.push(label || type);
            return;
          }
          seen.add(key);
          existing.push({ label: label || type, description: (item.description ?? "").trim(), type: type || slugifySchemaId(label).replace(/^thpt_/, "") });
          added += 1;
        });
        if (added > 0) {
          next.objectTypes = existing;
          addedSummary.push(`+${added} đối tượng`);
          if (!jumpTargets.some(t => t.anchorId === "topic-section-hints")) {
            jumpTargets.push({ label: "Vật & đại lượng gợi ý cho AI ↓", anchorId: "topic-section-hints", openDetails: true });
          }
        }
      }

      // Append quantityDefinitions without removing existing ones
      if (Array.isArray(payload.quantityDefinitions) && payload.quantityDefinitions.length > 0) {
        const existing = Array.isArray(next.quantityDefinitions) ? [...(next.quantityDefinitions as Record<string, unknown>[])] : [];
        const seen = new Set(existing.map(q => textOf(q.key || q.label).trim().toLowerCase()).filter(Boolean));
        let added = 0;
        payload.quantityDefinitions.forEach(item => {
          const label = (item.label ?? "").trim();
          const key = (item.key ?? "").trim();
          const dedup = (key || label).toLowerCase();
          if (!dedup) return;
          if (seen.has(dedup)) {
            skippedDuplicates.push(label || key);
            return;
          }
          seen.add(dedup);
          existing.push({
            label: label || key,
            symbol: (item.symbol ?? "").trim(),
            allowedUnits: Array.isArray(item.allowedUnits) ? item.allowedUnits.map(u => String(u).trim()).filter(Boolean) : [],
            description: (item.description ?? "").trim(),
            key: key || slugifySchemaId(label).replace(/^thpt_/, ""),
          });
          added += 1;
        });
        if (added > 0) {
          next.quantityDefinitions = existing;
          addedSummary.push(`+${added} đại lượng (Gợi ý cho AI)`);
          if (!jumpTargets.some(t => t.anchorId === "topic-section-hints")) {
            jumpTargets.push({ label: "Vật & đại lượng gợi ý cho AI ↓", anchorId: "topic-section-hints", openDetails: true });
          }
        }
      }

      // Merge lawCatalogue.roles & lawCatalogue.laws safely
      const cat: Record<string, unknown> = next.lawCatalogue && typeof next.lawCatalogue === "object" && !Array.isArray(next.lawCatalogue)
        ? { ...(next.lawCatalogue as Record<string, unknown>) }
        : {};
      const existingRoles: Record<string, unknown> = cat.roles && typeof cat.roles === "object" && !Array.isArray(cat.roles)
        ? { ...(cat.roles as Record<string, unknown>) }
        : {};
      let addedRoles = 0;
      if (payload.roles && typeof payload.roles === "object") {
        Object.entries(payload.roles).forEach(([k, v]) => {
          const key = k.trim();
          if (!key || !v?.trim()) return;
          if (key in existingRoles) {
            skippedDuplicates.push(v.trim().split("(")[0].trim() || key);
            return;
          }
          existingRoles[key] = v.trim();
          addedRoles += 1;
        });
      }

      if (Array.isArray(payload.laws) && payload.laws.length > 0) {
        const existingLaws = Array.isArray(cat.laws) ? [...(cat.laws as Record<string, unknown>[])] : [];
        const seenIds = new Set(existingLaws.map(l => textOf(l.id).trim().toLowerCase()).filter(Boolean));
        const seenTitles = new Set(existingLaws.map(l => textOf(l.title).trim().toLowerCase()).filter(Boolean));
        const newlyAddedLaws: Record<string, unknown>[] = [];
        payload.laws.forEach((law, idx) => {
          const title = (law.title ?? "").trim();
          const rawId = (law.id ?? "").trim() || `ai_law_${Date.now()}_${idx}`;
          if (!title && !law.formula) return;
          if (seenIds.has(rawId.toLowerCase()) || (title && seenTitles.has(title.toLowerCase()))) {
            skippedDuplicates.push(title || rawId);
            return;
          }
          seenIds.add(rawId.toLowerCase());
          if (title) seenTitles.add(title.toLowerCase());
          const partName = (law.curriculum ?? "").split(" – ")[0].trim() || "Chưa xếp vào phần nào";
          if (!newlyOpenedParts.includes(partName)) newlyOpenedParts.push(partName);
          const bindMap = law.bind && typeof law.bind === "object" ? law.bind : {};
          // Ensure any newly referenced role in bind also appears in Danh mục đại lượng của chủ đề
          Object.values(bindMap).forEach(binding => {
            const roleKey = typeof binding?.role === "string" ? binding.role.trim() : "";
            if (!roleKey || roleKey in existingRoles) return;
            const matchedQ = Array.isArray(payload.quantityDefinitions)
              ? payload.quantityDefinitions.find(q => (q.key ?? "").trim().toLowerCase() === roleKey.toLowerCase())
              : undefined;
            existingRoles[roleKey] = matchedQ?.label?.trim()
              ? `${matchedQ.label.trim()} (of)`
              : roleKey.replaceAll("_", " ");
            addedRoles += 1;
          });
          const entry: Record<string, unknown> = {
            id: rawId,
            title: title || rawId,
            curriculum: (law.curriculum ?? "").trim(),
            scope: Array.isArray(law.scope) && law.scope.length > 0 ? law.scope : ["of"],
            bind: bindMap,
          };
          if (law.formula?.trim()) {
            const parsed = parseRelation(law.formula.trim());
            if (typeof parsed !== "string") {
              entry[parsed.sign === "=" ? "equal" : "atMost"] = [parsed.left, parsed.right];
            }
          }
          newlyAddedLaws.push(entry);
        });
        if (newlyAddedLaws.length > 0) {
          // Prepend newly extracted laws so they appear right at the top instead of buried at the bottom
          cat.laws = [...newlyAddedLaws, ...existingLaws];
          addedSummary.push(`+${newlyAddedLaws.length} định luật (đã đưa lên đầu danh sách)`);
          jumpTargets.unshift({ label: `Định luật mới (+${newlyAddedLaws.length}) ↓`, anchorId: "topic-section-laws" });
        }
      }

      if (addedRoles > 0) {
        cat.roles = existingRoles;
        addedSummary.push(`+${addedRoles} đại lượng (Danh mục đại lượng)`);
        jumpTargets.push({ label: `Danh mục đại lượng (+${addedRoles}) ↓`, anchorId: "topic-section-roles", openDetails: true });
      }

      if (Object.keys(cat).length > 0) {
        next.lawCatalogue = cat;
      }

      // Append limitations without removing existing ones
      if (Array.isArray(payload.limitations) && payload.limitations.length > 0) {
        const existingLim = Array.isArray(next.limitations) ? (next.limitations as unknown[]).map(String) : [];
        const seenLim = new Set(existingLim.map(l => l.trim().toLowerCase()));
        let addedLim = 0;
        payload.limitations.forEach(line => {
          const trimmed = String(line ?? "").trim();
          if (!trimmed || seenLim.has(trimmed.toLowerCase())) return;
          seenLim.add(trimmed.toLowerCase());
          existingLim.push(trimmed);
          addedLim += 1;
        });
        if (addedLim > 0) {
          next.limitations = existingLim;
          addedSummary.push(`+${addedLim} giới hạn`);
          jumpTargets.push({ label: `Giới hạn (+${addedLim}) ↓`, anchorId: "topic-section-limitations" });
        }
      }

      setDefinition(next);
      if (newlyOpenedParts.length > 0) {
        setAutoOpenParts(newlyOpenedParts);
      }

    const modelNote = meta.usedModel ? ` (${meta.usedModel})` : "";
    const tokenNote = meta.tokens ? ` · ${meta.tokens.toLocaleString("vi-VN")} token` : "";
    const uniqueSkipped = [...new Set(skippedDuplicates.map(s => s.trim()).filter(Boolean))];
    const skippedText = uniqueSkipped.length > 0
      ? `Đã bỏ qua ${uniqueSkipped.length} mục vì đã tồn tại: ${uniqueSkipped.slice(0, 5).join(", ")}${uniqueSkipped.length > 5 ? ` (+${uniqueSkipped.length - 5} mục khác)` : ""}.`
      : undefined;
    setExtractNotice({
      summary:
        addedSummary.length > 0
          ? `AI${modelNote} đã thêm mới: ${addedSummary.join(", ")}${tokenNote}. Toàn bộ dữ liệu cũ vẫn được giữ nguyên.`
          : `AI${modelNote} đã đọc xong nhưng không có mục mới nào ngoài những gì bạn đã có sẵn${tokenNote}.`,
      skipped: skippedText,
      targets: jumpTargets,
    });
    if (jumpTargets.length > 0) {
      const first = jumpTargets[0];
      globalThis.requestAnimationFrame(() => {
        jumpToSection(first.anchorId, first.openDetails);
      });
    }
  };

  // a draft saved on the way to an approval that was then refused is the one to go on with, not to create again
  const stored = useRef(isEdit ? initial : undefined);
  const saveDraftAndOptionallyApprove = async (approveAfterSave: boolean) => {
    let savedVersion: Version | undefined;
    const ok = await action.run(async () => {
      const body = {
        schemaId: schemaId.trim(),
        version: version.trim(),
        name: name.trim(),
        topic: topic.trim(),
        definition,
      };
      if (approveAfterSave) {
        const check = await api.post<DryRunResult>("/reviewer/schema-versions/dry-run", body);
        if (!check.data.valid) throw new Error(`Chưa thể phê duyệt. ${check.data.errors.join(". ")}.`);
      }
      const draft = stored.current?.version === body.version && stored.current.schemaId === body.schemaId ? stored.current : undefined;
      const response = draft
        ? await api.put<Version>(`/reviewer/schema-versions/${draft.id}`, { ...body, expectedRecordVersion: draft.recordVersion })
        : await api.post<Version>("/schemas", body);
      savedVersion = response.data;
      stored.current = savedVersion;
      if (approveAfterSave && savedVersion?.id) {
        const approved = await api.put<Version>(`/reviewer/schema-versions/${savedVersion.id}/lifecycle`, null, {
          params: { status: "APPROVED" },
        });
        savedVersion = approved.data;
      }
    }, approveAfterSave
      ? "Đã lưu và phê duyệt chủ đề. Phiên bản này đã chuyển sang Đang dùng cho toàn bộ giáo viên."
      : "Đã lưu bản nháp. Bản nháp chỉ dùng trong thử nghiệm cho đến khi bạn phê duyệt.");
    if (ok) {
      setConfirmAction(null);
      onSaved({ saved: savedVersion });
    }
  };

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    await saveDraftAndOptionallyApprove(false);
  };

  const runDryCheck = async () => {
    setDryRunBusy(true);
    try {
      const response = await api.post<DryRunResult>("/reviewer/schema-versions/dry-run", {
        schemaId: schemaId.trim(),
        version: version.trim(),
        name: name.trim() || schemaId.trim(),
        topic: topic.trim(),
        definition,
      });
      setDryRunResult(response.data);
      globalThis.requestAnimationFrame(() => {
        dryRunRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
      });
    } catch {
      setDryRunResult({ valid: false, errors: ["Không thể chạy kiểm thử bản nháp. Vui lòng thử lại."], openGapsTotal: 0, coveredCount: 0, gaps: [] });
      globalThis.requestAnimationFrame(() => {
        dryRunRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
      });
    } finally {
      setDryRunBusy(false);
    }
  };

  const deleteDraft = async () => {
    if (!isEdit || !initial?.id) return;
    const deletedId = initial.id;
    const ok = await action.run(() => api.delete(`/reviewer/schema-versions/${deletedId}`), "Đã xoá bản nháp.");
    if (ok) { setConfirmAction(null); onSaved({ deletedId }); }
  };

  let title: string;
  if (isEdit) title = "Chỉnh sửa bản nháp";
  else if (clone) title = "Tạo phiên bản mới";
  else title = "Thêm chủ đề mới";
  /* A full page instead of a dialog: a topic has many roles and laws, and editing them needs the whole width,
     the page's own scrolling, and a save bar that stays in reach. */
  return <Card size="3" className="reviewer-panel"><form onSubmit={submit}>
    <div className="reviewer-toolbar reviewer-sticky-header" style={{ alignItems: "center" }}>
      <Button type="button" variant="soft" color="gray" size="2" onClick={leave}>← Danh sách chủ đề</Button>
      <Heading as="h2" size="5" style={{ flex: 1, minWidth: 0 }}>{title}{initial?.name ? ` · ${initial.name}` : ""}</Heading>
      {dirty && <Badge color="amber" variant="soft" size="2">Có thay đổi chưa lưu</Badge>}
      <Button type="button" variant="soft" color="teal" size="2" onClick={() => setExtractOpen(true)}>
        + Nhập nhanh bằng AI
      </Button>
    </div>
    {extractNotice && (
      <div className="reviewer-diff" style={{ marginBottom: 12, display: "flex", flexDirection: "column", gap: 8 }}>
        <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 10 }}>
          <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
            <Text size="2">{extractNotice.summary}</Text>
            {extractNotice.skipped && (
              <Text size="1" color="gray">{extractNotice.skipped}</Text>
            )}
          </div>
          <Button type="button" variant="ghost" color="gray" size="1" onClick={() => setExtractNotice(null)}>Ẩn</Button>
        </div>
        {extractNotice.targets.length > 0 && (
          <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 6 }}>
            <Text size="1" color="gray">Đi nhanh tới mục vừa thêm:</Text>
            {extractNotice.targets.map(target => (
              <Button
                key={target.anchorId}
                type="button"
                size="1"
                variant="soft"
                color="teal"
                onClick={() => jumpToSection(target.anchorId, target.openDetails)}
              >
                {target.label}
              </Button>
            ))}
          </div>
        )}
      </div>
    )}
    {clone && initial && <div className="reviewer-note" style={{ marginBottom: 18 }}><strong>Phiên bản đang dùng không sửa trực tiếp được.</strong> Bạn đang tạo bản nháp mới dựa trên v{initial.version}; bản cũ vẫn hoạt động cho tới khi bản mới được phê duyệt.</div>}
    <div className="reviewer-form-row">
      <label className="reviewer-field" style={unsavedFieldStyle(name !== initialMeta.name)}>
        <span>Tên chủ đề *{name !== initialMeta.name && <Badge color="amber" variant="soft" size="1" style={{ marginLeft: 6 }}>Chưa lưu</Badge>}</span>
        <TextField.Root maxLength={120} size="3" name="name" required value={name} onChange={event => handleNameChange(event.target.value)} placeholder="Động học" />
        {duplicateName && <Text size="1" color="amber">Tên chủ đề này đã tồn tại trong danh sách.</Text>}
      </label>
      <label className="reviewer-field" style={unsavedFieldStyle(schemaId !== initialMeta.schemaId)}>
        <span>Mã chủ đề *{schemaId !== initialMeta.schemaId && <Badge color="amber" variant="soft" size="1" style={{ marginLeft: 6 }}>Chưa lưu</Badge>}</span>
        <TextField.Root
          size="3"
          name="schemaId"
          required
          maxLength={80}
          readOnly={lockSchemaId}
          value={schemaId}
          onChange={event => {
            setSchemaIdTouched(true);
            setSchemaId(event.target.value);
          }}
          placeholder="thpt_kinematics"
        />
        {!lockSchemaId && !invalidSchemaId && !duplicateSchemaId && (
          <Text size="1" color="gray">Tự sinh từ tên chủ đề (có thể sửa tay, dạng chữ thường không dấu nối bằng gạch dưới).</Text>
        )}
        {invalidSchemaId && <Text size="1" color="red">Mã chỉ được chứa chữ thường a–z, số 0–9 và dấu gạch dưới (_), bắt đầu bằng chữ cái.</Text>}
        {duplicateSchemaId && <Text size="1" color="red">Mã chủ đề này đã tồn tại. Nếu muốn cập nhật, hãy tạo phiên bản mới từ chủ đề đó.</Text>}
        {lockSchemaId && <Text size="1" color="gray">Mã chủ đề được khóa cố định để nối đúng lịch sử phiên bản.</Text>}
      </label>
    </div>
    <div className="reviewer-form-row">
      <label className="reviewer-field">
        <span>Nhóm chủ đề *</span>
        {!customTopicMode && topicOptions.length > 0 ? (
          <select
            name="topic"
            required
            value={topicOptions.includes(topic.trim().toUpperCase()) ? topic.trim().toUpperCase() : ""}
            onChange={event => {
              if (event.target.value === CUSTOM_TOPIC_VALUE) {
                setCustomTopicMode(true);
                setTopic("");
              } else {
                setTopic(event.target.value);
              }
            }}
            style={{ height: 40, padding: "0 12px", borderRadius: 8, border: "1px solid var(--gray-6)", background: "var(--color-panel-solid)", color: "var(--gray-12)", fontSize: 14 }}
          >
            <option value="" disabled>Chọn nhóm chủ đề…</option>
            {topicOptions.map(opt => <option key={opt} value={opt}>{opt}</option>)}
            <option value={CUSTOM_TOPIC_VALUE}>+ Thêm nhóm chủ đề mới…</option>
          </select>
        ) : (
          <div style={{ display: "flex", gap: 8 }}>
            <TextField.Root maxLength={32}
              size="3"
              name="topic"
              required
              style={{ flex: 1 }}
              value={topic}
              onChange={event => setTopic(event.target.value)}
              onBlur={() => setTopic(prev => normalizeTopicGroup(prev))}
              placeholder="KINEMATICS"
            />
            {topicOptions.length > 0 && (
              <Button type="button" variant="soft" color="gray" size="3" onClick={() => { setCustomTopicMode(false); setTopic(topicOptions[0] ?? ""); }}>
                Chọn có sẵn
              </Button>
            )}
          </div>
        )}
      </label>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
        <label className="reviewer-field">
          <span>Khối lớp</span>
          <select
            name="grade"
            value={gradeValue}
            onChange={event => handleGradeChange(event.target.value)}
            style={{ height: 40, padding: "0 12px", borderRadius: 8, border: "1px solid var(--gray-6)", background: "var(--color-panel-solid)", color: "var(--gray-12)", fontSize: 14 }}
          >
            <option value="">Chưa gắn lớp</option>
            <option value="10">Lớp 10</option>
            <option value="11">Lớp 11</option>
            <option value="12">Lớp 12</option>
          </select>
        </label>
        <label className="reviewer-field">
          <span>Phiên bản *</span>
          <TextField.Root size="3" name="version" required maxLength={16} readOnly={isEdit} value={version} onChange={event => setVersion(event.target.value)} placeholder="1.0" />
        </label>
      </div>
    </div>
    <TopicDefinitionForm value={definition} sharedCatalogue={sharedCatalogue} autoOpenParts={autoOpenParts} unsavedDiff={unsavedDiff} onChange={setDefinition} />
    {dryRunResult && <div ref={dryRunRef} className={dryRunResult.valid ? "reviewer-diff" : "reviewer-note reviewer-note-danger"} aria-live="polite" aria-atomic="true">
      <Text as="div" size="2" weight="bold">
        {dryRunResult.valid ? "Kiểm thử bản nháp hợp lệ" : "Bản nháp có lỗi định nghĩa"}
        {dryRunResult.openGapsTotal > 0 ? ` · Đã xử lý ${dryRunResult.coveredCount}/${dryRunResult.openGapsTotal} mục định luật đang mở` : ""}
      </Text>
      {dryRunResult.errors.length > 0 && <ul>{dryRunResult.errors.map(err => <li key={err}>{err}</li>)}</ul>}
      {dryRunResult.gaps.length > 0 && <div className="reviewer-chips" style={{ marginTop: 8 }}>
        {dryRunResult.gaps.slice(0, 10).map(gap => <Badge key={gap.id} color={gap.covered ? "green" : "amber"} variant="soft">
          {gap.covered ? "✓ " : "○ "}{gap.label} ({gap.occurrences} lần)
        </Badge>)}
      </div>}
    </div>}
    <div
      className="reviewer-form-footer reviewer-sticky-footer"
      style={{ justifyContent: "space-between", flexWrap: "wrap", gap: 10 }}
    >
      {/* beside the buttons: the end of a long form is out of sight */}
      {!confirmAction && <div className="reviewer-form-outcome">{action.feedback}</div>}
      <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 8 }}>
        {isEdit && initial?.id && (
          <>
            <Button type="button" variant="ghost" color="red" size="2" disabled={action.busy} onClick={() => setConfirmAction("delete")}>
              Xoá bản nháp
            </Button>
            <span aria-hidden="true" style={{ width: 1, height: 18, background: "var(--gray-5)" }} />
          </>
        )}
        <Button
          type="button"
          variant="ghost"
          color="gray"
          size="2"
          title="Kiểm tra cú pháp toán học, ký hiệu đại lượng và mức độ phủ định luật (miễn phí, không tốn token AI)"
          disabled={action.busy || dryRunBusy || !schemaId.trim() || !topic.trim() || invalidSchemaId}
          onClick={() => void runDryCheck()}
        >
          {dryRunBusy ? "Đang kiểm tra…" : "Kiểm tra lỗi định luật"}
        </Button>
        <Button
          type="button"
          variant="soft"
          color="teal"
          size="2"
          disabled={action.busy || !schemaId.trim() || invalidSchemaId}
          onClick={() => setSandboxOpen(true)}
        >
          Thử tạo mô phỏng
        </Button>
      </div>

      <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 8, marginLeft: "auto" }}>
        <Button type="button" variant="ghost" color="gray" size="2" onClick={leave}>
          Hủy
        </Button>
        <Button
          type="submit"
          variant="outline"
          size="2"
          disabled={action.busy || invalidSchemaId || duplicateSchemaId}
        >
          {action.busy ? "Đang lưu…" : "Lưu bản nháp"}
        </Button>
        <Button
          type="button"
          size="2"
          color="green"
          disabled={action.busy || !schemaId.trim() || !version.trim() || !name.trim() || !topic.trim() || invalidSchemaId || duplicateSchemaId}
          onClick={() => setConfirmAction("approve")}
        >
          Lưu & Phê duyệt
        </Button>
      </div>
    </div>
    {confirmAction === "approve" && (
      <ReviewerDialog title="Lưu và phê duyệt thành Đang dùng?" onClose={() => setConfirmAction(null)}>
        <Text as="p" size="3">
          <strong>{name.trim() || schemaId.trim()}</strong> · v{version.trim()}
        </Text>
        <ul className="reviewer-consequences">
          <li>Bản nháp hiện tại sẽ được lưu và chuyển ngay sang trạng thái <strong>Đang dùng</strong>.</li>
          <li>Toàn bộ <strong>giáo viên</strong> sẽ áp dụng phiên bản này khi tạo mô phỏng mới.</li>
          <li>Nếu chủ đề đã có phiên bản đang dùng trước đó, phiên bản cũ sẽ tự động chuyển sang <strong>Ngừng dùng</strong>.</li>
        </ul>
        {action.feedback}
        <div className="reviewer-form-footer">
          <Button type="button" variant="soft" color="gray" size="2" onClick={() => setConfirmAction(null)}>Hủy</Button>
          <Button type="button" color="green" size="2" disabled={action.busy} onClick={() => void saveDraftAndOptionallyApprove(true)}>
            {action.busy ? "Đang phê duyệt…" : "Xác nhận phê duyệt"}
          </Button>
        </div>
      </ReviewerDialog>
    )}
    {extractOpen && (
      <TopicAiExtractDialog
        schemaId={schemaId}
        version={version}
        currentState={{
          name: name.trim(),
          topic: topic.trim(),
          grade: gradeValue,
          description: textOf(definition.description),
          existingObjects: Array.isArray(definition.objectTypes) ? (definition.objectTypes as Record<string, unknown>[]).map(o => textOf(o.type || o.label)) : [],
          existingQuantities: Array.isArray(definition.quantityDefinitions) ? (definition.quantityDefinitions as Record<string, unknown>[]).map(q => textOf(q.key || q.label)) : [],
          existingLaws: Array.isArray((definition.lawCatalogue as Record<string, unknown> | undefined)?.laws)
            ? ((definition.lawCatalogue as Record<string, unknown>).laws as Record<string, unknown>[]).map(l => textOf(l.title || l.id))
            : [],
        }}
        onApply={applyExtractedTopic}
        onClose={() => setExtractOpen(false)}
      />
    )}
    {sandboxOpen && (
      <TopicSandboxModal
        target={{
          schemaId: schemaId.trim(),
          version: version.trim() || "draft",
          name: name.trim() || schemaId.trim(),
          topic: topic.trim() || schemaId.trim().toUpperCase(),
          lifecycleStatus: "DRAFT",
          definition,
        }}
        hasUnsavedChanges={dirty}
        onClose={() => setSandboxOpen(false)}
      />
    )}
    {confirmAction === "delete" && initial && <ReviewerDialog title="Xoá bản nháp?" onClose={() => setConfirmAction(null)}>
      <Text as="p" size="3"><strong>{initial.name || initial.schemaId}</strong> · v{initial.version}</Text>
      <ul className="reviewer-consequences">
        <li>Bản nháp này sẽ bị <strong>xoá vĩnh viễn</strong> và không thể khôi phục.</li>
        <li>Các phiên bản đang dùng hoặc ngừng dùng của chủ đề không bị ảnh hưởng.</li>
      </ul>
      {action.feedback}
      <div className="reviewer-form-footer">
        <Button type="button" variant="soft" color="gray" size="2" onClick={() => setConfirmAction(null)}>Hủy</Button>
        <Button type="button" color="red" size="2" disabled={action.busy} onClick={() => void deleteDraft()}>{action.busy ? "Đang xoá…" : "Xoá bản nháp"}</Button>
      </div>
    </ReviewerDialog>}
    {confirmAction === "leave" && <ReviewerDialog title="Bỏ các thay đổi chưa lưu?" onClose={() => { setConfirmAction(null); setPendingRoute(null); }}>
      <Text as="p" size="2" color="gray">Bạn có thay đổi chưa lưu. Nếu rời khỏi trang sửa, các thay đổi này sẽ bị mất.</Text>
      <div className="reviewer-form-footer">
        <Button type="button" variant="soft" color="gray" size="2" onClick={() => { setConfirmAction(null); setPendingRoute(null); }}>Ở lại tiếp tục sửa</Button>
        <Button type="button" color="red" size="2" onClick={() => {
          const target = pendingRoute;
          setConfirmAction(null);
          setPendingRoute(null);
          if (target) navigate(target);
          else onClose();
        }}>Rời khỏi trang</Button>
      </div>
    </ReviewerDialog>}
  </form></Card>;
}
