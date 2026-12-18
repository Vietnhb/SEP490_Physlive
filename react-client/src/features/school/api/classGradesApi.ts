import api from "../../../shared/api/client";
import { saveFile } from "../../../shared/lib/saveFile";
import type { ExportFormat } from "../../../shared/lib/spreadsheet";

export type GradeAssignment = { id: string; title: string; status: string; maxScore: number; assignedBy: string; dueAt?: string | null };
export type GradeCell = { submissionId?: string | null; assignmentId: string; state: string; score: number | null; maxScore: number; feedback?: string | null; gradedBy?: string | null; gradedAt?: string | null; completedAt?: string | null };
export type GradeStudent = { id: number; fullName: string; email: string; current: boolean; cells: GradeCell[] };
type ClassGradebook = { classId: string; className: string; schoolYear: string; assignments: GradeAssignment[]; students: GradeStudent[] };

export type ClassGradebookPage = ClassGradebook & { totalAssignments: number; assignmentPage: number; assignmentSize: number; assignmentPages: number; totalStudents: number; studentPage: number; studentSize: number; studentPages: number };

export async function downloadClassGrades(schoolId: string, classId: string, name: string, format: ExportFormat = "csv") {
  const response = await api.get<Blob>(`/schools/${schoolId}/classes/${classId}/grades.csv`, { responseType: "blob", params: { format } });
  saveFile(`bang-diem-${name.replaceAll(/[^\p{L}\p{N}._-]/gu, "-")}.${format}`, response.data);
}
