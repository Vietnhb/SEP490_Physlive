import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { Badge, Button, Card, Heading, Text, TextField } from "@radix-ui/themes";
import api from "../../../shared/api/client";
import { useAction } from "../../../shared/hooks/operationsData";
import type { Version } from "../model/reviewerTypes";
import { ReviewerDialog } from "./ReviewerDialog";
import { TopicDefinitionForm, type UnsavedTopicDiff } from "./TopicDefinitionForm";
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
  sharedCatalogue,
  existingSchemas = [],
  onClose,
  onSaved,
}: Readonly<{
  initial?: Version;
  clone: boolean;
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
      : "Đã lưu bản nháp. Giáo viên chỉ dùng được sau khi bạn phê duyệt.");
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
    </div>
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
    <TopicDefinitionForm value={definition} sharedCatalogue={sharedCatalogue} unsavedDiff={unsavedDiff} onChange={setDefinition} />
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
          title="Kiểm tra cú pháp toán học, ký hiệu đại lượng và mức độ phủ định luật"
          disabled={action.busy || dryRunBusy || !schemaId.trim() || !topic.trim() || invalidSchemaId}
          onClick={() => void runDryCheck()}
        >
          {dryRunBusy ? "Đang kiểm tra…" : "Kiểm tra lỗi định luật"}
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
