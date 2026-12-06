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
