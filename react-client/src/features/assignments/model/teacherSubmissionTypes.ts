import type { Assignment, AssignmentSubmission, StudentOption } from "../../../shared/types/physlive";

type AssignmentRecord = {
  assignment: Assignment;
  submissions: AssignmentSubmission[];
};

export type SubmissionFilter = "all" | "submitted" | "pending";

export type SubmissionTableProps = {
  record: AssignmentRecord;
  students: Map<number, StudentOption>;
  filter: SubmissionFilter;
  query: string;
  onGrade: (submissionId: string, score: number, feedback: string, reason?: string) => Promise<void>;
  onReopen: (submissionId: string, reason?: string, feedback?: string) => Promise<void>;
};
