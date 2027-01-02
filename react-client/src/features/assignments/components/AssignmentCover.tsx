import { useMemo, type ComponentProps } from "react";
import type { Assignment } from "../../../shared/types/physlive";
import type { PhysicsPoster } from "../../library/components/PhysicsPoster";
import { hasSavedScene } from "../../simulation/api/simulationUnderstandingApi";
import { SceneCover } from "../../simulation/components/SceneCover";
import type { StillSource } from "../../simulation/components/sceneStills";
import { assignedSimulation, computeAssignedSimulation } from "../api/assignmentApi";
import { missedDeadline } from "../model/assignmentDeadline";
import { activityOf, assignmentKind } from "../model/assignmentPresentation";
import { studentVersion } from "../model/personalVersions";

/**
 * A picture of the assigned simulation, with the student's own values when each student has a version. Work that asks for
 * a prediction keeps a drawing until the prediction is in or the deadline is over: the simulation often has its results
 * written on it, and the server does not give it out earlier either.
 */
export function AssignmentCover({ item, ...look }: Readonly<{ item: Assignment } & Omit<ComponentProps<typeof PhysicsPoster>, "kind">>) {
  const secret = activityOf(item) === "PREDICT_OBSERVE_EXPLAIN" && !item.predictionSubmitted && !missedDeadline(item);
  const version = studentVersion(item.personal);
  const source = useMemo<StillSource | null>(() => secret ? null : { key: `assigned/${item.id}/${version?.code ?? ""}`, load: async () => {
    const { result } = await assignedSimulation(item.id);
    if (!hasSavedScene(result)) return null;
    if (!version) return { scene: result };
    const parameters = { ...(result.savedParameters ?? Object.fromEntries(result.parameters.map(parameter => [parameter.name, parameter.value]))), ...version.values };
    return { scene: result, run: { ...await computeAssignedSimulation(item.id, parameters, AbortSignal.timeout(30_000), true), parameters } };
  } }, [secret, item.id, version]);
  return <SceneCover source={source} kind={assignmentKind(item)} {...look} />;
}
