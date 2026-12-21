import axiosClient from "../../../../shared/api/client";
import { saveFile } from "../../../../shared/lib/saveFile";
import type { ExportFormat } from "../../../../shared/lib/spreadsheet";

export type ImportKind = "USERS" | "CLASSES" | "ENROLLMENTS" | "TEACHER_ASSIGNMENTS";
export const IMPORT_LABELS: Record<ImportKind, string> = {
  USERS: "Tài khoản",
  CLASSES: "Lớp học",
  ENROLLMENTS: "Xếp lớp học sinh",
  TEACHER_ASSIGNMENTS: "Phân công giáo viên",
};
type ImportRow = { row: number; data: Record<string, string> };
type PreviewRow = ImportRow & { errors: string[]; warnings: string[]; matches: { id: number; email: string; fullName: string; dateOfBirth: string }[] };
export type ImportPreview = { kind: ImportKind; columns: string[]; rows: PreviewRow[]; validRows: number; invalidRows: number; canCommit: boolean; previewToken: string | null };
export type ImportCredential = { fullName: string; dateOfBirth: string; email: string; initialPassword: string; role: string; classCode: string; schoolYear: string };
export type ImportResult = { kind: ImportKind; imported: number; credentials: ImportCredential[] };

const base = (schoolId: string) => `/schools/${schoolId}/imports`;
export async function previewImportFile(schoolId: string, kind: ImportKind, file: File) {
  const data = new FormData(); data.append("file", file);
  return (await axiosClient.post<ImportPreview>(`${base(schoolId)}/preview`, data, { params: { kind } })).data;
}
export async function previewImportRows(schoolId: string, kind: ImportKind, rows: ImportRow[]) {
  return (await axiosClient.post<ImportPreview>(`${base(schoolId)}/preview`, { kind, rows })).data;
}
export async function commitImport(schoolId: string, preview: ImportPreview) {
  return (await axiosClient.post<ImportResult>(`${base(schoolId)}/commit`, { kind: preview.kind, rows: preview.rows.map(({ row, data }) => ({ row, data })), previewToken: preview.previewToken })).data;
}
export function downloadBlob(blob: Blob, filename: string) {
  saveFile(filename, blob);
}
export async function downloadImportTemplate(schoolId: string, kind: ImportKind, format: ExportFormat = "csv") {
  const response = await axiosClient.get<Blob>(`${base(schoolId)}/template`, { params: { kind, format }, responseType: "blob" });
  downloadBlob(response.data, `mau-${kind.toLowerCase()}.${format}`);
}
export { credentialsCsv } from "../model/credentialsCsv";
