/**
 * School (B2B customer) contracts shared by billing and school pages.
 */

export interface SchoolBilling {
  planCode: string | null;
  nextPlanCode: string | null;
  licenseStart: string | null;
  licenseEnd: string | null;
  studentQuota: number | null;
  studentsUsed: number;
  monthlyTokenQuota: number | null;
  tokensUsed: number;
  payments: { id: string; planCode: string; previousPlanCode: string | null; purpose: string; amountVnd: number; status: string; createdAt: string; paidAt: string | null }[];
  planChoices: { planCode: string; allowed: boolean; purpose: "UPGRADE" | "RENEWAL" | null; reason: string | null }[];
}
export interface PlanQuote {
  planCode: string;
  purpose: "UPGRADE" | "RENEWAL";
  amountVnd: number;
  licenseStart: string;
  licenseEnd: string;
}

export interface SchoolClassSummary {
  nextClassId?: string | null;
  nextClassName?: string | null;
  id: string;
  name: string;
  gradeLevel: number;
  schoolYear: string;
  subject: string | null;
  active: boolean;
  teacherCount: number;
  teacherNames?: string[];
  studentCount: number;
}
export interface SchoolClassDetail extends SchoolClassSummary {
  teachers: { id: number; fullName: string; email: string; avatarUrl?: string | null }[];
  students: { id: number; fullName: string; email: string; avatarUrl?: string | null }[];
}
export interface SchoolClassOverview extends Omit<SchoolClassSummary, "teacherCount"> {
  teachers: { id: number; fullName: string; email: string; avatarUrl?: string | null }[];
}
export interface SchoolClassRequest { name: string; gradeLevel: number; schoolYear: string; subject: string; }

export type PromotionStatus = "PROMOTED" | "RETAINED" | "TRANSFERRED" | "UNPLACED" | "ADDED";
export interface ClosingCheck { openWork: number; pending: number }
export interface PromotionPreview extends ClosingCheck {
  gradeLevel: number;
  schoolYear: string;
  roster: SchoolClassDetail["students"];
  available: SchoolClassDetail["students"];
  teachers: SchoolClassDetail["teachers"];
  teacherId: number | null;
  targets: SchoolClassSummary[];
}
export interface PromotionRequest {
  gradeLevel: number;
  schoolYear: string;
  name?: string;
  subject?: string;
  teacherId?: number;
  targetId?: string;
  students: {studentId: number; status: PromotionStatus}[];
}
