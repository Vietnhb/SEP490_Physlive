import type { ImportCredential } from "../api/importApi";

/** yyyy-MM-dd as people here write it: dd/MM/yyyy. */
export const dayFirst = (isoDate: string) => isoDate.split("-").reverse().join("/");

export function credentialsCsv(rows: ImportCredential[]) {
  const columns: (keyof ImportCredential)[] = ["fullName", "dateOfBirth", "email", "initialPassword", "role", "classCode", "schoolYear"];
  const cell = (value: string, credential: boolean) => `"${(!credential && /^[=+@\-\t\r\n]/.test(value) ? "'" + value : value).replaceAll('"', '""')}"`;
  return "\uFEFF" + [columns.join(","), ...rows.map(row => columns.map(column => cell(column === "dateOfBirth" ? dayFirst(row[column] ?? "") : row[column] ?? "", column === "initialPassword")).join(","))].join("\r\n") + "\r\n";
}