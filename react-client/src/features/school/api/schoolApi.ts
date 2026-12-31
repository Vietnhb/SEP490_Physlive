import axiosClient from "../../../shared/api/client";
import { saveFile } from "../../../shared/lib/saveFile";
import type { ExportFormat } from "../../../shared/lib/spreadsheet";
import type { SchoolClassDetail, SchoolClassRequest, PromotionRequest } from "../types";

const classesPath = (schoolId: string) => `/schools/${schoolId}/classes`;

export const downloadSchoolClassStudentsCsv = async (schoolId: string, classId: string, className: string, schoolYear: string, format: ExportFormat = "csv") => {
  const response = await axiosClient.get<Blob>(`${classesPath(schoolId)}/${classId}/students.csv`, { responseType: "blob", params: { format } });
  const fileName = `${className}-${schoolYear}`.replaceAll(/[^\p{L}\p{N}._-]+/gu, "-").slice(0, 120);
  saveFile(`danh-sach-hoc-sinh-${fileName || classId}.${format}`, response.data);
};

export const createSchoolClass = (schoolId: string, payload: SchoolClassRequest) => axiosClient.post<SchoolClassDetail>(classesPath(schoolId), payload).then(r => r.data);

export const updateSchoolClass = (schoolId: string, classId: string, payload: SchoolClassRequest) => axiosClient.put<SchoolClassDetail>(`${classesPath(schoolId)}/${classId}`, payload).then(r => r.data);

export const archiveSchoolClass = (schoolId: string, classId: string) => axiosClient.delete<void>(`${classesPath(schoolId)}/${classId}`).then(r => r.data);

export const promoteSchoolClass = (schoolId: string, classId: string, payload: PromotionRequest) =>
  axiosClient.post<SchoolClassDetail>(`${classesPath(schoolId)}/${classId}/promotion`, payload).then(r => r.data);

export const assignClassTeacher = (schoolId: string, classId: string, teacherId: number) => axiosClient.post(`${classesPath(schoolId)}/${classId}/teachers`, { teacherId }).then(r => r.data);
export const replaceClassTeacher = (schoolId: string, classId: string, teacherId: number, expectedTeacherId: number) =>
  axiosClient.put(`${classesPath(schoolId)}/${classId}/teacher`, { teacherId, expectedTeacherId }).then(r => r.data);

export const removeClassTeacher = (schoolId: string, classId: string, teacherId: number) => axiosClient.delete(`${classesPath(schoolId)}/${classId}/teachers/${teacherId}`).then(r => r.data);

export const enrollClassStudent = (schoolId: string, classId: string, studentId: number) => axiosClient.post(`${classesPath(schoolId)}/${classId}/students`, { studentId }).then(r => r.data);

export const transferClassStudent = (schoolId: string, classId: string, studentId: number) => axiosClient.put(`${classesPath(schoolId)}/${classId}/students/${studentId}/transfer`).then(r => r.data);

export const removeClassStudent = (schoolId: string, classId: string, studentId: number) => axiosClient.delete(`${classesPath(schoolId)}/${classId}/students/${studentId}`).then(r => r.data);

export type StudentClassSummary = { id: string; name: string; gradeLevel: number; schoolYear: string; subject?: string | null; schoolId: string; schoolName: string; teachers: { id: number; fullName: string }[]; classmateCount: number };

export type SchoolReportSummary = { schoolId: string; schoolName: string; students: number; teachers: number; managers: number; activeClasses: number; enrolledStudents: number; usedTokens: number; tokenQuota: number | null; licenseEnd: string | null; usageMonth: string; studentQuota: number | null; planCode: string | null; licenseStart: string | null; licenseStatus: "ACTIVE" | "EXPIRED" | "UPCOMING" | "UNLICENSED" | "SUSPENDED" };

export type AssignmentTotals = { assignments: number; recipients: number; submitted: number; notSubmitted: number; late: number; awaitingGrade: number; confirmed: number; missedDeadline: number; average10: number | null; submissionRate: number | null };
export type SchoolAssignmentReport = {
  teachers: number; totals: AssignmentTotals;
  timeline: { from: string; to: string; totals: AssignmentTotals }[];
  classes: { id: string; name: string; schoolYear: string; totals: AssignmentTotals }[];
  teacherList: { id: number; name: string; classes: number; classList: SchoolAssignmentReport["classes"]; totals: AssignmentTotals }[];
};
export type SchoolAssignmentLessons = {
  items: { className: string; row: { id: string; title: string; assignedBy: string; status: string; assignedAt: string; dueAt: string | null; recipients: number; submitted: number; late: number; awaitingGrade: number; average10: number | null } }[];
  page: number; totalPages: number;
};
export type SchoolReportClass = { id: string; name: string; gradeLevel: number; schoolYear: string; teachers: number; students: number };

type SchoolTokenAudit = { teacherName: string | null; userEmail: string; tokens: number; operation: string; usageMonth: string; recordedAt: string };

const reportPath = (schoolId: string) => `/schools/${schoolId}/reports`;

export type SchoolTokenPage = { items: SchoolTokenAudit[]; totalElements: number; totalPages: number; page: number; size: number };
export type SchoolTokenOptions = { operations: string[]; months: string[] };

export const downloadSchoolClassesCsv = async (schoolId: string, params?: { grade?: number; year?: string; query?: string }, format: ExportFormat = "csv") => {
  const response = await axiosClient.get<Blob>(`${reportPath(schoolId)}/classes.csv`, { responseType: "blob", params: { ...params, format } });
  saveFile("danh-sach-lop." + format, response.data);
};

export const downloadSchoolAssignments = async (schoolId: string, period: string, format: ExportFormat) => {
  const response = await axiosClient.get<Blob>(`${reportPath(schoolId)}/assignments/file${period}`, { responseType: "blob", params: { format } });
  saveFile("giao-bai-tap." + format, response.data);
};

export type ManagedSchool = { id: string; code: string; name: string; address?: string | null; active: boolean; licenseStart?: string | null; licenseEnd?: string | null; monthlyTokenQuota?: number | null; studentQuota?: number | null; planCode?: string | null; annualPriceVnd?: number | null; nextPlanCode?: string | null; subscriptionStatus?: "ACTIVE" | "UPCOMING" | "EXPIRED" | "UNLICENSED" | "SUSPENDED" };

export type SchoolSubscription = { initialGrant?: { planCode: string; licenseStart: string; licenseEnd: string; grantedAt: string; grantedBy: number } | null; school: ManagedSchool; planName: string | null; managers: { id: number; fullName: string; email: string; active: boolean }[]; studentsUsed: number; tokensUsed: number; usageMonth: string };
export const schoolSubscription = (id: string) => axiosClient.get<SchoolSubscription>(`/admin/schools/${id}/subscription`).then(r => r.data);

type SchoolRequest = { code: string; name: string; address?: string; active: boolean };

export const adminSchools = () => axiosClient.get<ManagedSchool[]>("/admin/schools").then(r => r.data);

export const createSchool = (payload: SchoolRequest & { planCode: string; licenseStart: string }) => axiosClient.post<ManagedSchool>("/admin/schools", payload).then(r => r.data);

export const updateSchool = (id: string, payload: SchoolRequest) => axiosClient.put<ManagedSchool>(`/admin/schools/${id}`, payload).then(r => r.data);
