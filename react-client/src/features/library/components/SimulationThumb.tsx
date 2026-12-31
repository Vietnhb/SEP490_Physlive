import { useEffect, useMemo, useState } from "react";
import { apiKey, queryClient } from "../../../shared/api/queryClient";
import { openSharedGeneratedSimulation, type GeneratedSimulationResult } from "../../simulation/api/simulationUnderstandingApi";
import SavedScene from "../../simulation/components/SavedScene";
import { SceneCover } from "../../simulation/components/SceneCover";
import { physicsKind } from "../model/physicsTopic";

/** The author's scene; pointing at a card shortly after its picture was taken does not ask the server again. */
const openScene = (simulationId: string) => queryClient.query({ queryKey: apiKey(`/simulations/${simulationId}/preview`), staleTime: 60_000,
  queryFn: () => openSharedGeneratedSimulation(simulationId) });

/** The scene playing over its picture while the card is pointed at; it shows once it is drawn. */
function PlayingScene({ simulationId }: Readonly<{ simulationId: string }>) {
  const [scene, setScene] = useState<GeneratedSimulationResult | null>(null);
  const [drawn, setDrawn] = useState(false);
  useEffect(() => {
    let active = true;
    void openScene(simulationId).then(value => { if (active) setScene(value); }).catch(() => { /* the picture stays */ });
    return () => { active = false; };
  }, [simulationId]);
  return scene?.simulationSpec?.solverTimeline && <span className="simulation-thumb__playing" data-drawn={drawn}>
    <SavedScene scene={scene} cover coverPlaying onStill={() => setDrawn(true)} />
  </span>;
}

/** Card cover showing the shared simulation itself: its picture, and the simulation playing while the card is pointed at. */
export default function SimulationThumb({ simulationId, about }: Readonly<{ simulationId: string; /** Title, lesson, chapter…: what tells the phenomenon. */ about: readonly (string | undefined)[] }>) {
  const [playing, setPlaying] = useState(false);
  const source = useMemo(() => ({ key: `shared/${simulationId}`, load: async () => {
    const scene = await openScene(simulationId);
    return scene.simulationSpec?.solverTimeline ? { scene } : null;
  } }), [simulationId]);
  return <div className="simulation-thumb" onPointerEnter={event => setPlaying(event.pointerType === "mouse")} onPointerLeave={() => setPlaying(false)}>
    <SceneCover source={source} kind={physicsKind(...about)} />
    {playing && <PlayingScene simulationId={simulationId} />}
  </div>;
}
