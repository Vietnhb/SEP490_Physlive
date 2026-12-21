import { useEffect, useRef, useState, type ChangeEvent, type DragEvent } from "react";
import { Badge, Button, Callout, IconButton, Select, Text, TextField } from "@radix-ui/themes";
import { CheckCircledIcon, DownloadIcon, FileTextIcon, ReloadIcon, TrashIcon, UploadIcon } from "@radix-ui/react-icons";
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
import s from "./SchoolBulkImport.module.css";
import ImportTemplateExample from "./ImportTemplateExample";
import { tableBlob, type ExportFormat } from "../../../../shared/lib/spreadsheet";
import ExportMenu from "../../../../shared/ui/ExportMenu";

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

const STEPS = ["Chọn tệp", "Kiểm tra dữ liệu", "Xem trước & xác nhận"] as const;
const localIsoDate = () => {
  const today = new Date();
  const year = today.getFullYear();
  const month = String(today.getMonth() + 1).padStart(2, "0");
  const day = String(today.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
};
type Props = { schoolId: string; kind: ImportKind; label?: string; disabled?: boolean; onImported?: () => void | Promise<void> };
export type ImportCompletion = { kind: ImportKind; filename: string; imported: number; warnings: number; completedAt: string };
type WorkflowProps = Props & { showTemplateExample?: boolean; onCompleted?: (entry: ImportCompletion) => void; onPendingChange?: (pending: boolean) => void; onBusyChange?: (busy: boolean) => void };

/** What the last check said about one row, as one badge. */
function RowStatus({ errors, warnings }: Readonly<{ errors: string[]; warnings: string[] }>) {
  if (errors.length) return <Badge color="red">{errors.length} lỗi</Badge>;
  if (warnings.length) return <Badge color="amber">{warnings.length} cảnh báo</Badge>;
  return <Badge color="green">Hợp lệ</Badge>;
}

export function SchoolImportWorkflow({ schoolId, kind, onImported, onPendingChange, onBusyChange, showTemplateExample = false, onCompleted }: Readonly<WorkflowProps>) {
  const fileRef = useRef<HTMLInputElement>(null);
  const busyRef = useRef(false);
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [busy, setBusy] = useState(false);
  const [templateBusy, setTemplateBusy] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<ImportPreview | null>(null);
  const [result, setResult] = useState<ImportResult | null>(null);
  const [dirty, setDirty] = useState(false);
  const [error, setError] = useState("");
  const maximumDateOfBirth = localIsoDate();

  const pending = Boolean(selectedFile || preview) && !result;
  useEffect(() => onPendingChange?.(pending), [onPendingChange, pending]);
  useEffect(() => onBusyChange?.(busy), [busy, onBusyChange]);

  const start = () => {
    if (busyRef.current) return false;
    busyRef.current = true;
    setBusy(true);
    setError("");
    return true;
  };
  const finish = () => { busyRef.current = false; setBusy(false); };

  const reset = () => {
    if (busyRef.current) return;
    setStep(1);
    setSelectedFile(null);
    setPreview(null);
    setResult(null);
    setDirty(false);
    setDragging(false);
    setError("");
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
    setStep(1);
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

  const inspectFile = async () => {
    if (!selectedFile || !start()) return;
    try {
      const next = await previewImportFile(schoolId, kind, selectedFile);
      setPreview(next);
      setDirty(false);
      setStep(2);
    } catch (err) {
      setError(apiMessage(err, err instanceof Error ? err.message : "Không thể kiểm tra tệp."));
    } finally { finish(); }
  };

  const edit = (rowNumber: number, column: string, value: string) => {
    setPreview(current => current ? {
      ...current,
      canCommit: false,
      previewToken: null,
      rows: current.rows.map(row => row.row === rowNumber ? {
        ...row,
        data: { ...row.data, [column]: value, ...(column === "role" ? { staffType: value === "STAFF" ? row.data.staffType || "TEACHER" : "" } : {}) },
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
    try {
      const next = await commitImport(schoolId, preview);
      setResult(next);
      onCompleted?.({ kind, filename: selectedFile?.name ?? "Dữ liệu nhập", imported: next.imported, warnings: preview.rows.filter(row => row.warnings.length > 0).length, completedAt: new Date().toISOString() });
      setPreview(null);
      setSelectedFile(null);
      setDirty(false);
      try { await onImported?.(); }
      catch { setError("Đã nhập thành công. Tải lại danh sách để xem dữ liệu mới."); }
    } catch (err) {
      setError(apiMessage(err, "Không thể nhập dữ liệu. Hãy kiểm tra lại trước khi thử tiếp."));
      setDirty(true);
    } finally { finish(); }
  };

  const template = async (format: ExportFormat) => {
    if (templateBusy) return;
    setTemplateBusy(true);
    setError("");
    try { await downloadImportTemplate(schoolId, kind, format); }
    catch (err) { setError(apiMessage(err, "Không thể tải tệp mẫu.")); }
    finally { setTemplateBusy(false); }
  };

  const selectOptions = (column: string, row: Record<string, string>) => { if (column === "role") { return [{ value: "STAFF", label: "Giáo viên" }, { value: "STUDENT", label: "Học sinh" }]; } if (column === "permissions" && row.role === "STAFF") { return [{ value: "TEACH", label: "Giáo viên" }, { value: "DEPARTMENT_HEAD_PHYSICS", label: "Tổ trưởng bộ môn" }, { value: "TEACH|DEPARTMENT_HEAD_PHYSICS", label: "Giáo viên + Tổ trưởng bộ môn" }]; } if (column === "gradeLevel") { return [10, 11, 12].map(value => ({ value: String(value), label: String(value) })); } return null; };

  const validationRows = preview?.rows.filter(row => row.errors.length > 0 || row.warnings.length > 0) ?? [];

  if (result) return <div className={s.result} aria-live="polite" aria-atomic="true">
    <span className={s.resultIcon}><CheckCircledIcon width="28" height="28" /></span>
    <div><Text as="p" size="5" weight="bold">Nhập dữ liệu thành công</Text><Text as="p" size="2" color="gray">Đã nhập thành công {result.imported.toLocaleString("vi-VN")} bản ghi.</Text></div>
    <div className={s.resultCount}><span>Đã xử lý</span><strong>{result.imported.toLocaleString("vi-VN")}</strong></div>
    {error && <Callout.Root color="amber" role="alert"><Callout.Text>{error}</Callout.Text></Callout.Root>}
    {result.credentials.length > 0 && <div className={s.credentials}><Text as="p" size="2">Hãy tải danh sách tài khoản và mật khẩu ban đầu ngay. Mật khẩu sẽ không hiển thị lại trong danh sách người dùng.</Text><ExportMenu onSelect={format => downloadBlob(tableBlob(credentialsCsv(result.credentials), format), "tai-khoan-moi." + format)}><Button><DownloadIcon />Tải tài khoản và mật khẩu</Button></ExportMenu></div>}
    <Button variant="soft" color="gray" onClick={reset}><ReloadIcon />Nhập tệp khác</Button>
  </div>;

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
      <div className={s.sectionHeading}><div><h2 id="import-step-file">Chọn tệp {IMPORT_LABELS[kind].toLocaleLowerCase("vi")}</h2><p>Tải lên tệp CSV hoặc Excel (.xlsx) để hệ thống kiểm tra trước khi ghi dữ liệu.</p></div><ExportMenu onSelect={format => void template(format)}><Button variant="outline" loading={templateBusy} disabled={templateBusy || busy}><DownloadIcon />Tải tệp mẫu</Button></ExportMenu></div>
      <div className={`${s.dropzone} ${dragging ? s.dropzoneActive : ""}`} onDragEnter= /* NOSONAR: drop target; the file button inside is the keyboard way to pick a file */{event => { event.preventDefault(); setDragging(true); }} onDragOver={event => event.preventDefault()} onDragLeave={event => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDragging(false); }} onDrop={dropFile}>
        <span className={s.uploadIcon}><UploadIcon /></span>
        <strong>{selectedFile ? selectedFile.name : "Kéo và thả tệp CSV hoặc Excel vào đây"}</strong>
        <Text size="2" color="gray">{selectedFile ? `${Math.max(1, Math.ceil(selectedFile.size / 1024)).toLocaleString("vi-VN")} KB · Sẵn sàng kiểm tra` : "hoặc chọn tệp từ máy tính"}</Text>
        <Button type="button" variant="soft" disabled={busy} onClick={() => fileRef.current?.click()}><FileTextIcon />{selectedFile ? "Chọn tệp khác" : "Chọn tệp CSV / Excel"}</Button>
        <input ref={fileRef} type="file" accept=".csv,text/csv,.xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" hidden aria-label="Chọn tệp CSV hoặc Excel" disabled={busy} onChange={chooseFile} />
      </div>
      {showTemplateExample && <ImportTemplateExample kind={kind} />}
      <div className={s.actions}><span /><Button size="3" disabled={!selectedFile || busy} loading={busy} onClick={() => void inspectFile()}>Tiếp tục kiểm tra</Button></div>
    </section>}

    {step === 2 && preview && <section className={s.stepContent} aria-labelledby="import-step-validation">
      <div className={s.sectionHeading}><div><h2 id="import-step-validation">Kết quả kiểm tra dữ liệu</h2><p>Kết quả dưới đây được trả về từ API preview; chưa có dữ liệu nào được ghi.</p></div><Badge color={preview.invalidRows ? "red" : "green"} size="2">{preview.invalidRows ? "Cần chỉnh sửa" : "Sẵn sàng xem trước"}</Badge></div>
      <div className={s.summaryGrid}>
        <article><span>Tổng số dòng</span><strong>{preview.rows.length}</strong></article>
        <article><span>Hợp lệ</span><strong className={s.validCount}>{preview.validRows}</strong></article>
        <article><span>Có lỗi</span><strong className={preview.invalidRows ? s.invalidCount : ""}>{preview.invalidRows}</strong></article>
      </div>
      <div className={s.detectedColumns}><h3>Cột được nhận diện</h3><div>{preview.columns.map(column => <Badge key={column} color="gray" variant="soft">{columnLabels[column] ?? column}<small>{column}</small></Badge>)}</div></div>
      <div className={s.validationList}><h3>Lỗi và cảnh báo</h3>{validationRows.length === 0 ? <div className={s.allValid}><CheckCircledIcon />Không phát hiện lỗi định dạng hoặc dữ liệu thiếu.</div> : validationRows.map(row => <article key={row.row}><strong>Dòng {row.row}</strong><div>{row.errors.map(message => <p className={s.errorText} key={message}>{message}</p>)}{row.warnings.map(message => <p className={s.warningText} key={message}>{message}</p>)}</div></article>)}</div>
      <div className={s.actions}><Button variant="soft" color="gray" disabled={busy} onClick={() => setStep(1)}>Quay lại</Button><Button size="3" disabled={!preview.rows.length || busy} onClick={() => setStep(3)}>Xem trước dữ liệu</Button></div>
    </section>}

    {step === 3 && preview && <section className={s.stepContent} aria-labelledby="import-step-preview">
      <div className={s.sectionHeading}><div><h2 id="import-step-preview">Xem trước và xác nhận</h2><p>Có thể sửa hoặc loại bỏ dòng, sau đó phải kiểm tra lại trước khi xác nhận.</p></div><Button variant="soft" onClick={() => void validate()} loading={busy} disabled={busy || !preview.rows.length}><ReloadIcon />Kiểm tra lại</Button></div>
      <div className={s.previewMeta}><Badge color="indigo">{preview.rows.length} dòng</Badge>{dirty ? <Badge color="amber">Cần kiểm tra lại</Badge> : <><Badge color="green">{preview.validRows} hợp lệ</Badge>{preview.invalidRows > 0 && <Badge color="red">{preview.invalidRows} lỗi</Badge>}</>}</div>
      <div className={s.rowList}>{preview.rows.map(row => {
        const invalid = !dirty && row.errors.length > 0;
        return <article key={row.row} className={`${s.rowCard} ${invalid ? s.rowInvalid : ""}`} aria-label={`Dòng ${row.row}`}>
          <header className={s.rowHead}>
            <strong>Dòng {row.row}</strong>
            {dirty ? <Badge color="amber">Cần kiểm tra lại</Badge> : <RowStatus errors={row.errors} warnings={row.warnings} />}
            <IconButton variant="ghost" color="red" aria-label={`Xóa dòng ${row.row}`} disabled={busy} onClick={() => remove(row.row)}><TrashIcon /></IconButton>
          </header>
          <div className={s.fieldGrid}>{preview.columns.map(column => {
            const options = selectOptions(column, row.data);
            const label = `${columnLabels[column] ?? column}, dòng ${row.row}`;
            const pickType = () => {
              if (column === "initialPassword") return "password";
              if (column === "dateOfBirth") return "date";
              return "text";
            };
            const notApplicable = column === "staffType" && row.data.role !== "STAFF";
            return <div key={column} className={s.field}>
              <span className={s.fieldLabel}>{columnLabels[column] ?? column}</span>
              {options ? <Select.Root size="2" value={row.data[column] || undefined} disabled={busy} onValueChange={value => edit(row.row, column, value)}><Select.Trigger aria-label={label} placeholder="Chọn…" style={{ width: "100%" }} /><Select.Content>{options.map(option => <Select.Item key={option.value} value={option.value}>{option.label}</Select.Item>)}</Select.Content></Select.Root>
                : <TextField.Root aria-label={label} disabled={busy || notApplicable} placeholder={notApplicable ? "Không áp dụng" : undefined} type={pickType()} min={column === "dateOfBirth" ? "1900-01-01" : undefined} max={column === "dateOfBirth" ? maximumDateOfBirth : undefined} value={row.data[column] ?? ""} onChange={event => edit(row.row, column, event.target.value)} />}
            </div>;
          })}</div>
          {!dirty && (row.errors.length > 0 || row.warnings.length > 0 || row.matches.length > 0) && <div className={s.rowMessages}>
            {row.errors.map(message => <Text as="p" color="red" size="2" key={message}>{message}</Text>)}
            {row.warnings.map(message => <Text as="p" color="amber" size="2" key={message}>{message}</Text>)}
            {row.matches.map(match => <Text as="p" size="2" color="gray" key={match.id}>Trùng với: {match.fullName} · {match.dateOfBirth} · {match.email}</Text>)}
          </div>}
        </article>;
      })}</div>
      {!preview.rows.length && <Text as="p" size="2" color="gray">Không còn dòng nào. Hãy quay lại và chọn tệp khác.</Text>}
      <div className={s.actions}><Button variant="soft" color="gray" disabled={busy} onClick={() => setStep(2)}>Quay lại</Button><Button size="3" disabled={busy || dirty || !preview.canCommit || !preview.rows.length} loading={busy} onClick={() => void commit()}><CheckCircledIcon />Xác nhận nhập {preview.rows.length} dòng</Button></div>
    </section>}
  </div>;
}
