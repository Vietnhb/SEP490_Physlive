import { ShimmerBlock } from "../../../shared/ui/Shimmer";
import { useEffect, useState } from "react";
import { Button, Flex, Theme } from "@radix-ui/themes";
import { useEffectiveTheme } from "../../../shared/theme/themeStore";
import { getSharedSimulation } from "../../simulation/api/simulationApi";
import { hasSavedScene } from "../../simulation/api/simulationUnderstandingApi";
import SceneReview from "../../simulation/components/SceneReview";
import type { SolveScene } from "../../simulation/model/sceneReview";
import PhysicsScene from "../../simulation/components/BackendSimulationView";
import type { LibraryItem, Simulation } from "../../../shared/types/physlive";
import { ReviewerDialog } from "../../reviewer/components/ReviewerDialog";
import { indexAtTime } from "../../simulation/model/learningModel";

/** A shared simulation with everything its approver judges: scene, sliders, problem, formulas and laws. */
export function ModerationPreview({ item, solve, onClose }: Readonly<{ item: Pick<LibraryItem, "simulationId" | "title">; solve: SolveScene; onClose: () => void }>) {
  const [simulation, setSimulation] = useState<Simulation | null>(null);
  const [error, setError] = useState("");
  const [time, setTime] = useState(0);
  const [playing, setPlaying] = useState(false);
  const appearance = useEffectiveTheme();
  useEffect(() => {
    let active = true;
    void getSharedSimulation(item.simulationId).then(value => { if (active) { setSimulation(value); setTime(value.time[0] ?? 0); } })
      .catch(() => { if (active) setError("Không thể mở bản mô phỏng cần duyệt."); });
    return () => { active = false; };
  }, [item.simulationId]);
  const renderContent = () => {
    if (error) return <p role="alert">{error}</p>;
    if (simulation && hasSavedScene(simulation.result)) return <SceneReview scene={simulation.result} solve={solve} />;
    if (simulation) return <>
      <div style={{ height: 360, borderRadius: 12, overflow: "hidden" }}><PhysicsScene simulation={simulation} index={indexAtTime(simulation.time, time)} overlays={{ grid: true, trajectory: true, velocity: false, acceleration: false }} time={time} playing={playing} onTimeChange={setTime} onPlaybackEnd={() => setPlaying(false)} /></div>
      <Flex gap="3" align="center" mt="4"><Button onClick={() => { if (time >= (simulation.time.at(-1) ?? 0)) { setTime(simulation.time[0] ?? 0); } setPlaying(value => !value); }}>{playing ? "Tạm dừng" : "Chạy mô phỏng"}</Button><Button variant="soft" color="gray" onClick={() => { setPlaying(false); setTime(simulation.time[0] ?? 0); }}>Về đầu</Button><span>{time.toFixed(2)} s</span></Flex>
    </>;
    return <ShimmerBlock height={410} label="Đang mở mô phỏng…" />;
  };
  // teacher pages have no Radix theme around them, and a dialog without one lays itself out below the page
  return <Theme appearance={appearance} accentColor="indigo" grayColor="slate" radius="large" hasBackground={false} style={{ display: "contents" }}>
    <ReviewerDialog title={item.title} onClose={onClose} wide showClose>
      {renderContent()}
    </ReviewerDialog>
  </Theme>;
}