import type { SchoolReportSummary } from "../api/schoolApi";

/** Fills the school pages' real cards while the summary loads; its values are covered by the loading bars, never read. */
export const PENDING_SUMMARY: SchoolReportSummary = {
  schoolId: "", schoolName: "", students: 0, teachers: 10, managers: 1, activeClasses: 10, enrolledStudents: 100, usedTokens: 1_000_000,
  tokenQuota: null, licenseStart: "2026-01-01", licenseEnd: "2026-12-31", usageMonth: new Date().toLocaleDateString("en-CA"), studentQuota: 1000, planCode: "PLAN", licenseStatus: "ACTIVE",
};
