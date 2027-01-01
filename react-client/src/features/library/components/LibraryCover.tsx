import { useMemo } from "react";
import type { LibraryItem } from "../../../shared/types/physlive";
import { openGeneratedSimulation, openSharedGeneratedSimulation } from "../../simulation/api/simulationUnderstandingApi";
import { SceneCover } from "../../simulation/components/SceneCover";
import type { StillSource } from "../../simulation/components/sceneStills";
import { physicsKind } from "../model/physicsTopic";

/** The picture of a simulation in the teacher's library, or of one shared with them. It fills the frame it is put in. */
export default function LibraryCover({ item, topic, shared = false }: Readonly<{ item: LibraryItem; /** The topic's Vietnamese name: with the title it tells the phenomenon to draw when there is no picture. */ topic?: string; shared?: boolean }>) {
  const { simulationId } = item;
  const source = useMemo<StillSource>(() => ({ key: `${shared ? "shared" : "own"}/${simulationId}`, load: async () => {
    const scene = await (shared ? openSharedGeneratedSimulation : openGeneratedSimulation)(simulationId);
    return scene.simulationSpec?.solverTimeline ? { scene } : null;
  } }), [simulationId, shared]);
  return <SceneCover source={source} kind={physicsKind(item.title, topic)} />;
}
