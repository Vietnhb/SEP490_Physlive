import { ShimmerBlock } from "../../../shared/ui/Shimmer";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Button, Text } from "@radix-ui/themes";
import { getSharedSimulation } from "../../simulation/api/simulationApi";
import { openSharedGeneratedSimulation, type GeneratedSimulationResult } from "../../simulation/api/simulationUnderstandingApi";
import SavedScene from "../../simulation/components/SavedScene";
import SceneReview from "../../simulation/components/SceneReview";
import { valuesOf, type ReviewPart, type SolveScene } from "../../simulation/model/sceneReview";
import { solveSharedSimulation } from "../api/moderationApi";
import PhysicsScene from "../../simulation/components/BackendSimulationView";
import type { Simulation } from "../../../shared/types/physlive";
import { indexAtTime } from "../../simulation/model/learningModel";
import { ReviewerIcon } from "./ReviewerKit";

/** Inline player so the reviewer judges the simulation itself, not just its title; with onPart, everything it carries is laid out and each part gone through is reported. */
export function SimulationPreviewPane({ simulationId, onLoaded, onScene, onPart, onMeta, errorText, startValues, solveWith }: Readonly<{ simulationId: string; onLoaded?: (ok: boolean) => void; onScene?: (scene: GeneratedSimulationResult) => void; onPart?: (part: ReviewPart) => void; onMeta?: (meta: { schemaId?: string; topic?: string }) => void; errorText?: string; /** Lays everything out with working sliders, opened at these values (null: the stored ones). */ startValues?: Record<string, number> | null; solveWith?: SolveScene }>) {
  const [state, setState] = useState<{ id: string; simulation?: Simulation; generated?: GeneratedSimulationResult; error?: string }>({ id: "" });
  const [time, setTime] = useState(0);
  const [playing, setPlaying] = useState(false);
  useEffect(() => {
    let active = true;
    // The reviewer should judge the scene the teacher actually built; older saves fall back to the generic player.
    void openSharedGeneratedSimulation(simulationId).catch(() => null)
      .then(scene => {
        if (scene?.simulationSpec?.solverTimeline) {
          if (active) {
            setState({ id: simulationId, generated: scene });
            onScene?.(scene);
            onMeta?.({
              schemaId: typeof scene.simulationSpec.schemaId === "string" ? scene.simulationSpec.schemaId : undefined,
              topic: typeof scene.simulationSpec.topic === "string" ? scene.simulationSpec.topic : undefined,
            });
            onLoaded?.(true);
          }
          return null;
        }
        return getSharedSimulation(simulationId);
      })
      .then(value => {
        if (value === null) return;
        if (active) {
          setState({ id: simulationId, simulation: value });
          setTime(value.time[0] ?? 0);
          setPlaying(false);
          onMeta?.({ schemaId: value.schemaId });
          onLoaded?.(true);
        }
      })
      .catch(() => { if (active) { setState({ id: simulationId, error: errorText ?? "Không mở được mô phỏng này. Có thể dữ liệu mô phỏng bị lỗi — bạn nên từ chối và ghi rõ lý do." }); onLoaded?.(false); } });
    return () => { active = false; };
  }, [simulationId, onLoaded, onScene, onMeta, errorText]);
  const solve = useCallback((values: Record<string, number>, signal: AbortSignal) => solveSharedSimulation(simulationId, values, signal), [simulationId]);
  const simulation = state.id === simulationId ? state.simulation : undefined;
  const generated = state.id === simulationId ? state.generated : undefined;
  const error = state.id === simulationId ? state.error : undefined;
  const opened = useMemo(() => generated && startValues ? valuesOf(generated, startValues) : null, [generated, startValues]);
  if (error) return <div className="reviewer-preview reviewer-preview-message" role="alert"><ReviewerIcon name="ban" size={22} /><Text size="2">{error}</Text></div>;
  if (generated?.simulationSpec.solverTimeline && (onPart || solveWith)) return <SceneReview key={simulationId} scene={generated} solve={solveWith ?? solve} start={opened} onPart={onPart} />;
  if (generated?.simulationSpec.solverTimeline) return <div className="reviewer-preview">
    <SavedScene scene={generated} />
  </div>;
  if (!simulation) return <div className="reviewer-preview"><ShimmerBlock height={560} label="Đang mở mô phỏng…" /></div>;
  const end = simulation.time.at(-1) ?? 0;
  const start = simulation.time[0] ?? 0;
  return <div className="reviewer-preview">
    <div className="reviewer-preview-stage"><PhysicsScene simulation={simulation} index={indexAtTime(simulation.time, time)} overlays={{ grid: true, trajectory: true, velocity: false, acceleration: false }} time={time} playing={playing} onTimeChange={setTime} onPlaybackEnd={() => setPlaying(false)} /></div>
    <div className="reviewer-preview-controls">
      <Button size="2" onClick={() => { if (time >= end) { setTime(start); } setPlaying(value => !value); }}><ReviewerIcon name={playing ? "pause" : "play"} size={14} />{playing ? "Tạm dừng" : "Chạy"}</Button>
      <input type="range" aria-label="Thời gian mô phỏng" min={start} max={end || 1} step={(end - start) / 200 || 0.01} value={time} onChange={event => { setPlaying(false); setTime(Number(event.target.value)); }} />
      <Text size="2" color="gray" className="reviewer-preview-time">{time.toFixed(2)} / {end.toFixed(2)} s</Text>
    </div>
  </div>;
}
