import { saveFile } from "../../../shared/lib/saveFile";
import type { ExportFormat } from "../../../shared/lib/spreadsheet";
import axiosClient from "../../../shared/api/client";
import type { Assignment, AssignmentQuestions, AssignmentSubmission, CreateAssignment, ExplorationTrial, PersonalizationRequest, PersonalTemplate } from "../../../shared/types/physlive";
import { normalizeSimulation, type BackendSimulation } from "../../simulation/api/simulationApi";
import type { SimulationValidation } from "../../simulation/api/simulationUnderstandingApi";
import type { SolverTimeline } from "../../simulation/model/svgScene";
import type { TeacherPresentation } from "../../simulation/model/teacherPresentation";

/**
 * API endpoints for assignment management
 * Handles assignment creation, submission, and student management
 */

/** Sent with the same key again, the server answers with the assignment it already gave instead of giving it twice. */
export const createAssignment = (request: CreateAssignment, sendingKey: string) =>
  axiosClient.post<Assignment>("/assignments", request, { headers: { "Idempotency-Key": sendingKey } }).then(r => r.data);

export const newSendingKey = () => `${Date.now()}-${Array.from(crypto.getRandomValues(new Uint8Array(8)), byte => byte.toString(16)).join("")}`;

/** Checks every student's version and solves its answer on the server before sending; nothing is stored. */
export const previewPersonalization = (request: { libraryItemId: string; questions: AssignmentQuestions; studentIds: number[]; personalization: PersonalizationRequest }) =>
  axiosClient.post<PersonalTemplate>("/assignments/personal-preview", request, { timeout: 120000 }).then(r => r.data);

export const studentAssignments = () => 
  axiosClient.get<Assignment[]>("/assignments/mine/student").then(r => r.data);

export const assignedSimulation = (assignmentId: string) =>
  axiosClient.get<BackendSimulation>(`/assignments/${assignmentId}/simulation`).then(r => normalizeSimulation(r.data));

/** Solves the assigned simulation again with the student's slider values (the solver only, never an AI call). */
/** `picture`: a still beside the page's own run, so the server must not drop either for the other. */
export const computeAssignedSimulation = (assignmentId: string, parameters: Record<string, number>, signal: AbortSignal, picture = false) =>
  axiosClient.post<{ solverTimeline: SolverTimeline; validation: SimulationValidation; presentation: TeacherPresentation }>(
    `/assignments/${assignmentId}/simulation/compute`, { parameters, ...(picture ? { picture } : {}) }, { signal, timeout: 30000 }).then(r => r.data);

export const adjustAssignedSimulation = (
  assignmentId: string,
  simulationId: string,
  adjustableParams: Record<string, number>
) => axiosClient.post<BackendSimulation>(
  `/assignments/${assignmentId}/simulation/adjust`,
  { simulationId, adjustableParams },
  { timeout: 60000 }
).then(r => normalizeSimulation(r.data));

export const assignmentSubmissions = (assignmentId: string) => 
  axiosClient.get<AssignmentSubmission[]>(`/assignments/${assignmentId}/submissions`).then(r => r.data);

export const gradeAssignmentSubmission = (assignmentId: string, submissionId: string, score: number, feedback: string, confirm = true, reason?: string) =>
  axiosClient.put<AssignmentSubmission>(`/assignments/${assignmentId}/submissions/${submissionId}/grade`, { score, feedback, confirm, reason }).then(r => r.data);

export const reopenAssignmentSubmission = (assignmentId: string, submissionId: string, reason?: string, feedback?: string) =>
  axiosClient.post<AssignmentSubmission>(`/assignments/${assignmentId}/submissions/${submissionId}/reopen`, { reason, feedback }).then(r => r.data);

/** Closing stops students from handing in; reopening accepts work again. */
export const setAssignmentOpen = (assignmentId: string, open: boolean) =>
  axiosClient.post<Assignment>(`/assignments/${assignmentId}/${open ? "open" : "close"}`).then(r => r.data);

export const submitAssignmentPrediction = (assignmentId: string, predictions: unknown) => 
  axiosClient.post<AssignmentSubmission>(
    `/assignments/${assignmentId}/predictions`, 
    { predictions }
  ).then(r => r.data);

export const completeAssignment = (assignmentId: string, request: { conclusion: string; answerText?: string; estimatedValue?: number; explorationTrials?: ExplorationTrial[] }) =>
  axiosClient.post<AssignmentSubmission>(`/assignments/${assignmentId}/submit`, request).then(r => r.data);

export const logStudentAction = (assignmentId: string, action: string, payload?: unknown) =>
  axiosClient.post("/student/action-logs", { assignmentId, action, payload }).then(r => r.data);

/** The new deadline must be later than the one there is. */
export const extendDeadline = (assignmentId: string, dueAt: string) =>
  axiosClient.put<Assignment>(`/assignments/${assignmentId}/deadline`, { dueAt }).then(r => r.data);

/** The whole class: a row for each student, a column for each assignment. */
export async function downloadClassGradebook(classId: string, className: string, format: ExportFormat) {
  const response = await axiosClient.get<Blob>("/assignments/mine/teacher/classes/" + encodeURIComponent(classId) + "/grades.csv", { responseType: "blob", params: { format } });
  saveFile("bang-diem-" + (className.replaceAll(/[^\p{L}\p{N}._-]/gu, "-") || classId) + "." + format, response.data);
}

export async function downloadAssignmentGrades(assignmentId: string, title: string, format: ExportFormat = "csv") {
  const response = await axiosClient.get<Blob>("/assignments/" + assignmentId + "/grades.csv", { responseType: "blob", params: { format } });
  const name = title.replaceAll(/[^\p{L}\p{N}._-]/gu, "-").slice(0, 80) || assignmentId;
  saveFile("diem-" + name + "." + format, response.data);
}
