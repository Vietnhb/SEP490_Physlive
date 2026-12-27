import { isJobLost, jobTaken, latestJob, newJobId, waitForJob } from "../../../../shared/api/longJob";
import { usePlanEnded } from "../../../../shared/hooks/useSchoolPlan";
import { useCallback, useEffect, useRef, useState, type ChangeEvent, type DragEvent } from "react";
import { Badge, Button, Callout, IconButton, Select, Text, TextField } from "@radix-ui/themes";
import { CheckCircledIcon, DownloadIcon, ExclamationTriangleIcon, FileTextIcon, ReloadIcon, TrashIcon, UploadIcon } from "@radix-ui/react-icons";
import { apiMessage } from "../../../../shared/lib/apiError";
import {
  commitImport,
  credentialsCsv,
  downloadBlob,
  downloadImportTemplate,
  IMPORT_LABELS,
  previewImportFile,
  previewImportRows,
  type ImportKind,
  type ImportPreview,
  type ImportResult,
} from "../api/importApi";
import PhysicsMark from "../../../../shared/ui/PhysicsMark";
import s from "./SchoolBulkImport.module.css";
import ImportTemplateExample from "./ImportTemplateExample";
import { tableBlob } from "../../../../shared/lib/spreadsheet";
import ExportMenu from "../../../../shared/ui/ExportMenu";
import { dayFirst } from "../model/credentialsCsv";

const columnLabels: Record<string, string> = {
  fullName: "Họ và tên",
  dateOfBirth: "Ngày sinh",
  email: "Email",
  initialPassword: "Mật khẩu ban đầu",
  role: "Vai trò",
  permissions: "Quyền trong trường",
  classCode: "Mã lớp",
  schoolYear: "Năm học",
  avatarUrl: "Ảnh đại diện (URL)",
  gradeLevel: "Khối",
  subject: "Môn học",
  studentEmail: "Email học sinh",
  teacherEmail: "Email giáo viên",
};

/** What one imported row became. */
const RESULT_NOUNS: Record<ImportKind, string> = { USERS: "tài khoản", CLASSES: "lớp học", ENROLLMENTS: "lượt xếp lớp", TEACHER_ASSIGNMENTS: "phân công giáo viên" };
const SHOWN_ACCOUNTS = 5;
const STEPS = ["Chọn tệp", "Kiểm tra & xác nhận"] as const;
const savedAt = (file: File) => new Date(file.lastModified).toLocaleString("vi-VN", { hour: "2-digit", minute: "2-digit", day: "2-digit", month: "2-digit", year: "numeric" });
type RowFilter = "all" | "errors" | "warnings";
type Props = { schoolId: string; kind: ImportKind; label?: string; disabled?: boolean; onImported?: () => void | Promise<void> };
export type ImportCompletion = { kind: ImportKind; filename: string; imported: number; warnings: number; completedAt: string };
type WorkflowProps = Props & { showTemplateExample?: boolean; onCompleted?: (entry: ImportCompletion) => void; onPendingChange?: (pending: boolean) => void; onBusyChange?: (busy: boolean) => void };

/** What the last check said about one row, as one badge. */
function RowStatus({ errors, warnings }: Readonly<{ errors: string[]; warnings: string[] }>) {
  if (errors.length) return <Badge color="red">{errors.length} lỗi</Badge>;
  return <Badge color="amber">{warnings.length} cảnh báo</Badge>;
}

const importError = (cause: unknown) => isJobLost(cause)
  ? "Máy chủ khởi động lại trong lúc ghi. Hãy xem danh sách trong trường trước khi nhập lại tệp này."
  : apiMessage(cause, "Không thể nhập dữ liệu. Hãy kiểm tra lại trước khi thử tiếp.");

export function SchoolImportWorkflow({ schoolId, kind, onImported, onPendingChange, onBusyChange, showTemplateExample = false, onCompleted }: Readonly<WorkflowProps>) {
  const fileRef = useRef<HTMLInputElement>(null);
  const busyRef = useRef(false);
  const [busy, setBusy] = useState(false);
  const planEnded = usePlanEnded();
  const [writing, setWriting] = useState(false);
  /** How many rows an import found still being written has; 0 when there is none. */
  const [resuming, setResuming] = useState(0);
  const [templateBusy, setTemplateBusy] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<ImportPreview | null>(null);
  const [result, setResult] = useState<ImportResult | null>(null);
  const [importedFile, setImportedFile] = useState("");
  const [dirty, setDirty] = useState(false);
  const [error, setError] = useState("");
  const [filter, setFilter] = useState<RowFilter>("all");
  const [opened, setOpened] = useState<ReadonlySet<number>>(new Set());
  const step = preview ? 2 : 1;

  const pending = Boolean(selectedFile || preview) && !result;
  useEffect(() => onPendingChange?.(pending), [onPendingChange, pending]);
  useEffect(() => onBusyChange?.(busy), [busy, onBusyChange]);

  // The server writes the file even if this page is left. Whoever comes back finds the result, first passwords included,
  // until it is shown here and put away.
  const written = useRef<string | null>(null);
  const putAway = useCallback(() => {
    const id = written.current;
    written.current = null;
    if (id) jobTaken(id).catch(cause => { console.warn("The server still offers a result this page has shown", cause); });
  }, []);
  const show = useCallback((next: ImportResult, filename: string) => {
    setResult(next);
    setImportedFile(filename);
    // first passwords are kept until they are downloaded; there is nothing to lose otherwise
    if (!next.credentials.length) putAway();
  }, [putAway]);
  useEffect(() => {
    const left = new AbortController();
    const takeUp = async () => {
      const job = await latestJob("IMPORT_" + kind, left.signal);
      const asked = job?.asked as { schoolId: string; rows: number } | undefined;
      if (!job || !asked || asked.schoolId !== schoolId || busyRef.current) return;
      busyRef.current = true;
      setBusy(true);
      setResuming(asked.rows);
      written.current = job.id;
      try {
        const next = await waitForJob<ImportResult>(job.id, left.signal);
        show(next, "đã gửi trước đó");
      } catch (cause) {
        if (left.signal.aborted) return;
        setError(importError(cause));
        putAway();
      } finally {
        if (!left.signal.aborted) { busyRef.current = false; setBusy(false); setResuming(0); }
      }
    };
    takeUp().catch(cause => { if (!left.signal.aborted) console.warn("An earlier import could not be looked up", cause); });
    return () => { left.abort(); busyRef.current = false; };
  }, [kind, schoolId, putAway, show]);

  const start = () => {
    if (busyRef.current) return false;
    busyRef.current = true;
    setBusy(true);
    setError("");
    return true;
  };
  const finish = () => { busyRef.current = false; setBusy(false); setWriting(false); };

  const reset = () => {
    if (busyRef.current) return;
    putAway();
    setSelectedFile(null);
    setPreview(null);
    setResult(null);
    setDirty(false);
    setDragging(false);
    setError("");
  };

  const inspectFile = async (file: File) => {
    if (!start()) return;
    try {
      const next = await previewImportFile(schoolId, kind, file);
      setPreview(next);
      setOpened(new Set());
      setFilter(next.invalidRows ? "errors" : "all");
    } catch (err) {
      setError(apiMessage(err, "Không đọc được tệp. Nếu vừa sửa tệp, hãy chọn lại tệp đó."));
    } finally { finish(); }
  };

  const selectFile = (file?: File) => {
    if (!file || busyRef.current) return;
    setError("");
    const name = file.name.toLocaleLowerCase("vi");
    if (!name.endsWith(".csv") && !name.endsWith(".xlsx")) {
      setSelectedFile(null);
      setError("Chỉ chấp nhận tệp .csv hoặc Excel .xlsx.");
      return;
    }
    if (file.size === 0) {
      setSelectedFile(null);
      setError("Tệp trống.");
      return;
    }
    if (file.size > 1_048_576) {
      setSelectedFile(null);
      setError("Tệp tối đa 1 MB.");
      return;
    }
    setSelectedFile(file);
    setPreview(null);
    setResult(null);
    setDirty(false);
    void inspectFile(file);
  };

  const chooseFile = (event: ChangeEvent<HTMLInputElement>) => {
    selectFile(event.currentTarget.files?.[0]);
    event.currentTarget.value = "";
  };

  const dropFile = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setDragging(false);
    selectFile(event.dataTransfer.files?.[0]);
  };

  const edit = (rowNumber: number, column: string, value: string) => {
    setPreview(current => current ? {
      ...current,
      canCommit: false,
      previewToken: null,
      rows: current.rows.map(row => row.row === rowNumber ? {
        ...row,
        data: { ...row.data, [column]: value },
      } : row),
    } : current);
    setDirty(true);
    setError("");
  };

  const remove = (rowNumber: number) => {
    setPreview(current => current ? { ...current, canCommit: false, previewToken: null, rows: current.rows.filter(row => row.row !== rowNumber) } : current);
    setDirty(true);
    setError("");
  };

  const validate = async () => {
    if (!preview?.rows.length || !start()) return;
    try {
      setPreview(await previewImportRows(schoolId, kind, preview.rows.map(({ row, data }) => ({ row, data }))));
      setDirty(false);
    } catch (err) {
      setError(apiMessage(err, "Không thể kiểm tra dữ liệu."));
    } finally { finish(); }
  };

  const commit = async () => {
    if (!preview?.canCommit || dirty || !start()) return;
    setWriting(true);
    try {
      written.current = newJobId();
      const next = await commitImport(schoolId, preview, written.current);
      show(next, selectedFile?.name ?? "");
      onCompleted?.({ kind, filename: selectedFile?.name ?? "Dữ liệu nhập", imported: next.imported, warnings: preview.rows.filter(row => row.warnings.length > 0).length, completedAt: new Date().toISOString() });
      setPreview(null);
      setSelectedFile(null);
      setDirty(false);
      try { await onImported?.(); }
      catch { setError("Đã nhập thành công. Tải lại danh sách để xem dữ liệu mới."); }
    } catch (err) {
      putAway();
      setError(importError(err));
      setDirty(true);
    } finally { finish(); }
  };

  const template = async () => {
    if (templateBusy) return;
    setTemplateBusy(true);
    setError("");
    try { await downloadImportTemplate(schoolId, kind); }
    catch (err) { setError(apiMessage(err, "Không thể tải tệp mẫu.")); }
    finally { setTemplateBusy(false); }
  };

  const selectOptions = (column: string, row: Record<string, string>) => { if (column === "role") { return [{ value: "STAFF", label: "Giáo viên" }, { value: "STUDENT", label: "Học sinh" }]; } if (column === "permissions" && row.role === "STAFF") { return [{ value: "TEACH", label: "Giáo viên" }, { value: "DEPARTMENT_HEAD_PHYSICS", label: "Tổ trưởng bộ môn" }, { value: "TEACH|DEPARTMENT_HEAD_PHYSICS", label: "Giáo viên + Tổ trưởng bộ môn" }]; } if (column === "gradeLevel") { return [10, 11, 12].map(value => ({ value: String(value), label: String(value) })); } return null; };

  // Excel's plain "CSV" has no letters like ễ or ầ and writes a question mark in their place
  const lostAccents = preview?.rows.some(row => row.data.fullName?.includes("?")) ?? false;
  const errorRows = preview?.rows.filter(row => row.errors.length > 0) ?? [];
  const warningRows = preview?.rows.filter(row => row.errors.length === 0 && row.warnings.length > 0) ?? [];
  const byFilter: Record<RowFilter, ImportPreview["rows"]> = { all: preview?.rows ?? [], errors: errorRows, warnings: warningRows };
  // once the last wrong row is put right, its filter has nothing left to show
  const shownFilter: RowFilter = byFilter[filter].length ? filter : "all";
  // an older file may still carry a photo address; the column is not worth a field when it is empty everywhere
  const columns = preview?.columns.filter(column => column !== "avatarUrl" || preview.rows.some(row => row.data.avatarUrl)) ?? [];
  const toggle = (rowNumber: number) => setOpened(current => {
    const next = new Set(current);
    if (!next.delete(rowNumber)) next.add(rowNumber);
    return next;
  });

  let footnote = "Chưa có dữ liệu nào được ghi.";
  if (dirty) footnote = "Đã sửa, cần kiểm tra lại trước khi nhập.";
  else if (errorRows.length) footnote = `Sửa hoặc xóa ${errorRows.length.toLocaleString("vi-VN")} dòng lỗi để nhập.`;

  if (result) return <section className={s.result} aria-live="polite" aria-atomic="true">
    <header className={s.resultHead}>
      <PhysicsMark drawing="magnet" size={52} />
      <div><h2>Đã nhập {result.imported.toLocaleString("vi-VN")} {RESULT_NOUNS[result.kind]}</h2>{importedFile && <p>Từ tệp {importedFile}</p>}</div>
    </header>
    {error && <Callout.Root color="amber" role="alert"><Callout.Text>{error}</Callout.Text></Callout.Root>}
    {result.credentials.length > 0 && <>
      <div className={s.accounts}><table>
        <thead><tr><th>Họ và tên</th><th>Email</th><th>Vai trò</th><th>Lớp</th></tr></thead>
        <tbody>{result.credentials.slice(0, SHOWN_ACCOUNTS).map(account => <tr key={account.email}>
          <td>{account.fullName}</td><td>{account.email}</td><td>{account.role === "STUDENT" ? "Học sinh" : "Giáo viên"}</td><td>{account.classCode || "–"}</td></tr>)}</tbody>
      </table>
      {result.credentials.length > SHOWN_ACCOUNTS && <p>và {(result.credentials.length - SHOWN_ACCOUNTS).toLocaleString("vi-VN")} tài khoản khác trong tệp tải về</p>}</div>
      <p className={s.passwordNote}><ExclamationTriangleIcon /><span><strong>Tải mật khẩu ban đầu trước khi rời trang.</strong> Hệ thống không hiển thị lại các mật khẩu này.</span></p>
    </>}
    <footer className={s.resultActions}>
      <Button variant="outline" color="gray" onClick={reset}>Nhập tệp khác</Button>
      {result.credentials.length > 0 && <ExportMenu onSelect={format => { downloadBlob(tableBlob(credentialsCsv(result.credentials), format), "tai-khoan-moi." + format); putAway(); }}><Button className={s.download}><DownloadIcon />Tải tài khoản và mật khẩu</Button></ExportMenu>}
    </footer>
  </section>;

  return <div className={`${s.workflow} ${showTemplateExample ? s.pageWorkflow : ""}`}>
    <ol className={s.stepper} aria-label="Tiến trình nhập dữ liệu">
      {STEPS.map((label, index) => {
        const number = index + 1;
        const active = step === number;
        const completed = step > number;
        return <li key={label} className={`${active ? s.activeStep : ""} ${completed ? s.completedStep : ""}`} aria-current={active ? "step" : undefined}><span>{completed ? <CheckCircledIcon /> : number}</span><div><small>Bước {number}</small><strong>{label}</strong></div></li>;
      })}
    </ol>

    {error && <Callout.Root color="red" role="alert"><Callout.Text>{error}</Callout.Text></Callout.Root>}

    {step === 1 && <section className={s.stepContent} aria-labelledby="import-step-file">
      <div className={s.sectionHeading}><div><h2 id="import-step-file">Chọn tệp {IMPORT_LABELS[kind].toLocaleLowerCase("vi")}</h2><p>Tải lên tệp CSV hoặc Excel (.xlsx) để hệ thống kiểm tra trước khi ghi dữ liệu.</p></div><Button variant="outline" onClick={() => void template()} loading={templateBusy} disabled={templateBusy || busy}><DownloadIcon />Tải tệp mẫu Excel</Button></div>
      <div className={`${s.dropzone} ${dragging ? s.dropzoneActive : ""}`} onDragEnter= /* NOSONAR: drop target; the file button inside is the keyboard way to pick a file */{event => { event.preventDefault(); setDragging(true); }} onDragOver={event => event.preventDefault()} onDragLeave={event => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDragging(false); }} onDrop={dropFile}>
        <span className={s.uploadIcon}><UploadIcon /></span>
        <strong>{selectedFile ? selectedFile.name : "Kéo và thả tệp CSV hoặc Excel vào đây"}</strong>
        <Text size="2" color="gray">{selectedFile ? `${busy ? "Đang kiểm tra · " : ""}Lưu lúc ${savedAt(selectedFile)}` : resuming ? `Đang ghi ${resuming.toLocaleString("vi-VN")} ${RESULT_NOUNS[kind]} từ lần nhập trước…` : "hoặc chọn tệp từ máy tính"}</Text>
        <Button type="button" variant="soft" loading={busy} disabled={busy} onClick={() => fileRef.current?.click()}><FileTextIcon />{selectedFile ? "Chọn lại tệp" : "Chọn tệp CSV / Excel"}</Button>
        <input ref={fileRef} type="file" accept=".csv,text/csv,.xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" hidden aria-label="Chọn tệp CSV hoặc Excel" disabled={busy} onChange={chooseFile} />
      </div>
      {showTemplateExample && !selectedFile && <ImportTemplateExample kind={kind} />}
    </section>}

    {preview && <section className={s.stepContent} aria-labelledby="import-step-review">
      <div className={s.sectionHeading}>
        <div className={s.fileLine}><FileTextIcon /><div><h2 id="import-step-review">{selectedFile?.name ?? "Dữ liệu nhập"}</h2>{selectedFile && <small>Lưu lúc {savedAt(selectedFile)}</small>}</div></div>
        <Button variant="outline" color="gray" disabled={busy} onClick={reset}>Chọn tệp khác</Button>
      </div>
      {lostAccents && <Callout.Root color="amber" mb="4"><Callout.Icon><ExclamationTriangleIcon /></Callout.Icon><Callout.Text>
        <strong>Excel đã làm mất dấu tiếng Việt khi lưu tệp CSV này.</strong> Chữ bị thay bằng dấu “?” nên không khôi phục được. Sửa tên ngay bên dưới, hoặc trong Excel lưu lại tệp gốc dạng .xlsx (hay “CSV UTF-8”) rồi chọn lại.
      </Callout.Text></Callout.Root>}
      <div className={s.filters} role="group" aria-label="Lọc dòng">
        {([["all", "Tất cả"], ["errors", "Có lỗi"], ["warnings", "Cảnh báo"]] as const).filter(([key]) => key === "all" || byFilter[key].length > 0).map(([key, label]) =>
          <button key={key} type="button" aria-pressed={shownFilter === key} onClick={() => setFilter(key)}>{label}<b className={key === "errors" ? s.invalidCount : undefined}>{byFilter[key].length}</b></button>)}
      </div>
      <div className={s.rowList}>{byFilter[shownFilter].map(row => {
        const invalid = row.errors.length > 0;
        const expanded = invalid || opened.has(row.row);
        const [title, ...details] = columns.filter(column => row.data[column] && column !== "initialPassword" && column !== "permissions" && column !== "avatarUrl")
          .map(column => selectOptions(column, row.data)?.find(option => option.value === row.data[column])?.label ?? row.data[column]);
        return <article key={row.row} className={`${s.rowCard} ${invalid && !dirty ? s.rowInvalid : ""}`} aria-label={`Dòng ${row.row}`}>
          <header className={s.rowHead}>
            <span className={s.rowNumber}>Dòng {row.row}</span>
            <div className={s.rowSummary}><strong>{title}</strong>{!expanded && <span>{details.join(" · ")}</span>}</div>
            {!dirty && (invalid || row.warnings.length > 0) && <RowStatus errors={row.errors} warnings={row.warnings} />}
            {!invalid && <Button variant="ghost" size="1" disabled={busy} aria-expanded={expanded} aria-label={`${expanded ? "Thu gọn" : "Sửa"} dòng ${row.row}`} onClick={() => toggle(row.row)}>{expanded ? "Thu gọn" : "Sửa"}</Button>}
            <IconButton variant="ghost" color="red" aria-label={`Xóa dòng ${row.row}`} disabled={busy} onClick={() => remove(row.row)}><TrashIcon /></IconButton>
          </header>
          {!dirty && (row.errors.length > 0 || row.warnings.length > 0 || row.matches.length > 0) && <div className={s.rowMessages}>
            {row.errors.map(message => <p className={s.errorText} key={message}>{message}</p>)}
            {row.warnings.map(message => <p className={s.warningText} key={message}>{message}</p>)}
            {row.matches.map(match => <p key={match.id}>Trùng với: {match.fullName} · {dayFirst(match.dateOfBirth)} · {match.email}</p>)}
          </div>}
          {expanded && <div className={s.fieldGrid}>{columns.map(column => {
            const options = selectOptions(column, row.data);
            const label = `${columnLabels[column] ?? column}, dòng ${row.row}`;
            return <div key={column} className={s.field}>
              <span className={s.fieldLabel}>{columnLabels[column] ?? column}</span>
              {options ? <Select.Root size="2" value={row.data[column] || undefined} disabled={busy} onValueChange={value => edit(row.row, column, value)}><Select.Trigger aria-label={label} placeholder="Chọn…" style={{ width: "100%" }} /><Select.Content>{options.map(option => <Select.Item key={option.value} value={option.value}>{option.label}</Select.Item>)}</Select.Content></Select.Root>
                : <TextField.Root aria-label={label} disabled={busy} type={column === "initialPassword" ? "password" : "text"} placeholder={column === "dateOfBirth" ? "dd/mm/yyyy" : undefined} value={row.data[column] ?? ""} onChange={event => edit(row.row, column, event.target.value)} />}
            </div>;
          })}</div>}
        </article>;
      })}</div>
      {!preview.rows.length && <Text as="p" size="2" color="gray">Không còn dòng nào. Hãy chọn tệp khác.</Text>}
      <div className={s.actions}>
        <Text size="2" color="gray" aria-live="polite">{writing && preview.rows.length > 20 ? `Đang ghi ${preview.rows.length.toLocaleString("vi-VN")} ${RESULT_NOUNS[kind]}, có thể mất vài chục giây. Rời trang, hệ thống vẫn ghi tiếp.` : footnote}</Text>
        {dirty ? <Button size="3" disabled={busy || !preview.rows.length} loading={busy} onClick={() => void validate()}><ReloadIcon />Kiểm tra lại</Button>
          : <Button size="3" disabled={busy || planEnded || !preview.canCommit} loading={busy} onClick={() => void commit()}><CheckCircledIcon />Nhập {preview.rows.length.toLocaleString("vi-VN")} {RESULT_NOUNS[kind]}</Button>}
      </div>
    </section>}
  </div>;
}
