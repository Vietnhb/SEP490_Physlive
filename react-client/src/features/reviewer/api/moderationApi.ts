import api from "../../../shared/api/client";
import type { SolveScene } from "../../simulation/model/sceneReview";

/** Solves a shared simulation again with the reviewer's slider values; nothing is saved. */
export const solveSharedSimulation = (simulationId: string, values: Record<string, number>, signal: AbortSignal) =>
  api.post<Awaited<ReturnType<SolveScene>>>(`/reviewer/library/simulations/${simulationId}/compute`, values, { signal, timeout: 30000 }).then(response => response.data);
