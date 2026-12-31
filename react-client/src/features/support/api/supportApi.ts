import type { SolveScene } from "../../simulation/model/sceneReview";
import axiosClient from "../../../shared/api/client";

type SupportKind = "FEEDBACK" | "MESSAGE" | "COMPLAINT";
export type SupportStatus = "OPEN" | "READ" | "RESOLVED";
/** Where the law gap raised from a complaint stands. */
export type SupportItem = { id: string; kind: SupportKind; senderId: number; senderName: string; senderEmail: string; subject: string; content: string; status: SupportStatus; adminResponse?: string | null; createdAt: string; respondedAt?: string | null; reviewerReferred?: boolean; responderName?: string | null };
export type ComplaintCounts = {
  open: number;
  read: number;
  resolved: number;
  total: number;
  under24h: number;
  from24To48h: number;
  over48h: number;
  oldestOpenCreatedAt?: string | null;
};
/** `seen` is the request as it was when the answer was written, so an answer given meanwhile by someone else is not overwritten. */
export const updateSupportItem = (seen: Pick<SupportItem, "id" | "status" | "respondedAt">, status: SupportStatus, response?: string) =>
  axiosClient.put<SupportItem>(`/support/admin/${seen.id}`, { status, response, expectedStatus: seen.status, expectedRespondedAt: seen.respondedAt ?? undefined }).then(r => r.data);
/** Simulation complaints: sent by teachers, answered by reviewers. */
export type SimulationComplaint = SupportItem & {
  simulationId?: string | null;
  simulationSnapshot?: unknown;
  hasSimulationSnapshot?: boolean;
  assignedToId?: number | null;
  assignedToName?: string | null;
  responderName?: string | null;
};
export type ComplaintPage = {
  items: SimulationComplaint[];
  page: number;
  size: number;
  totalElements: number;
  totalPages: number;
};
export const submitSimulationComplaint = (subject: string, content: string, simulationId?: string, simulationSnapshot?: unknown) =>
  axiosClient.post<SimulationComplaint>("/support/complaints", { subject, content, simulationId, ...(simulationSnapshot ? { simulationSnapshot } : {}) }).then(r => r.data);
export const mySupportItems = () => axiosClient.get<SimulationComplaint[]>("/support/mine").then(r => r.data);
export const submitSupportRequest = (kind: "MESSAGE" | "FEEDBACK", subject: string, content: string) =>
  axiosClient.post<SupportItem>(kind === "MESSAGE" ? "/support/messages" : "/support/feedback", { subject, content }).then(r => r.data);
export const complaintForReview = (id: string) => axiosClient.get<SimulationComplaint>(`/support/complaints/review/${id}`).then(r => r.data);
export const resolveComplaint = (id: string, status: SupportStatus, response?: string, expectedStatus?: SupportStatus, expectedRespondedAt?: string | null) =>
  axiosClient.put<SimulationComplaint>(`/support/complaints/review/${id}`, {
    status,
    response,
    ...(expectedStatus ? { expectedStatus } : {}),
    ...(expectedRespondedAt ? { expectedRespondedAt } : {}),
  }).then(r => r.data);
export const claimComplaint = (id: string, release = false, force = false) =>
  axiosClient.post<SimulationComplaint>(`/support/complaints/review/${id}/claim`, null, { params: { release, force } }).then(r => r.data);
/** Solves the simulation a complaint is about again with other slider values; nothing is saved. */
export const solveComplaintSimulation = (id: string, values: Record<string, number>, signal: AbortSignal) =>
  axiosClient.post<Awaited<ReturnType<SolveScene>>>(`/support/complaints/review/${id}/compute`, values, { signal, timeout: 30000 }).then(r => r.data);
