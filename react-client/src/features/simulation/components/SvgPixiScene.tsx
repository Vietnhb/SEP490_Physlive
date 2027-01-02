import "../styles/simulation.css";
import { createPortal } from "react-dom";
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import pixiBundle from "../../../../node_modules/pixi.js/dist/webworker.min.js?raw"; // NOSONAR: pixi.js does not export its prebuilt worker bundle, which the sandbox must inline as text
import { isStudentRole } from "../../../shared/auth/roles";
import { useSessionStore } from "../../../shared/auth/sessionStore";
import Icon from "../../../shared/ui/LearningIcon";
import { playRate, changedFields, rangesOf, sampleTimeline, type SolverTimeline, type PixiVisualProgram } from "../model/svgScene";
import { describeScene, formatNumber, formatReading, prettyUnit, formatTime, sentenceCase, seriesColor, stripTrailingUnit,
  type BackendFieldMeta, type SceneDescriptor, type SceneObservable, type SimulationModelRef } from "../model/sceneModel";
import { PIXI_WORKER, PIXI_BRIDGE } from "../engine/pixiRuntime";
import SimulationCharts from "./SimulationCharts";
import { useWorkspaceTheme } from "../hooks/useWorkspaceTheme";
import { readVerification } from "../model/verification";
import type { TeacherPresentation } from "../model/teacherPresentation";

const RUNTIME = "const sampleTimeline = (" + sampleTimeline.toString() + ");\n" + PIXI_WORKER;
const SPEEDS = [0.25, 0.5, 1, 2];
/** Pixels per CSS pixel the stage is drawn at, also on an ordinary screen; the worker lowers it when frames come late. */
const SHARP = 2;
const STILL_AFTER_MS = 400;
const formatRate = (value: number) => formatNumber(value >= 100 ? value : Math.round(value * 10) / 10, 3);

/** Says how far playback is from real time, once it is more than half again faster or slower. */
function rateNoteOf(effectiveRate: number) {
  if (effectiveRate > 1.5) return "Nhanh hơn thời gian thực " + formatRate(effectiveRate) + " lần";
  if (effectiveRate < 1 / 1.5) return "Chậm hơn thời gian thực " + formatRate(1 / effectiveRate) + " lần";
  return "";
}

export default function SvgPixiScene({ program, timeline, parameters, parameterInfo, verificationStatus, models, fieldMeta, observables, onRenderError, toolbarActions, cover = false, coverPlaying = false, onCoverFailed, onStill, pictureAsked, readoutsTarget, chartsTarget, presentation, playToTime, reference }: Readonly<{
  program: PixiVisualProgram; timeline: SolverTimeline; parameters: Record<string, number>; verificationStatus: string;
  presentation?: TeacherPresentation;
  models?: readonly SimulationModelRef[]; fieldMeta?: BackendFieldMeta; onRenderError?: (message: string) => void;
  /** The values the plan asks the learner to watch (simulationSpec.observables). */
  observables?: readonly SceneObservable[];
  /** The plan's parameters (name, label, unit), so the drawing can show a slider's current value. */
  parameterInfo?: readonly { name: string; label?: string; unit?: string }[];
  /** Page-level buttons shown at the end of the toolbar so the page needs no heading row of its own. */
  toolbarActions?: ReactNode;
  /** undefined: inline for standalone previews; null: workspace target not mounted yet. */
  readoutsTarget?: HTMLElement | null;
  /** Where the table and charts go; same rule as readoutsTarget. */
  chartsTarget?: HTMLElement | null;
  /** Card cover: only the scene, no toolbar, playback bar or charts. It rests on the first frame. */
  cover?: boolean;
  /** In cover mode, plays (looping) while true, e.g. while the card is hovered. */
  coverPlaying?: boolean;
  /** In cover mode, called when the authored scene cannot be drawn. */
  onCoverFailed?: () => void;
  /** In cover mode, called with a picture of the scene once it is drawn; otherwise with the one asked for. */
  onStill?: (picture: Blob) => void;
  /** Each new number asks for a picture of the scene. */
  pictureAsked?: number;
  /** External replay command: restart at zero, play, then pause exactly at target. */
  playToTime?: { target: number; revision: number };
  /** The run this one is compared with after a slider moved: what the scene was first drawn for. */
  reference?: SolverTimeline;
}>) {
  const theme = useWorkspaceTheme();
  const verification = readVerification(verificationStatus);
  // the check is the teacher's business; a student is told only when the figures should not be relied on
  const student = useSessionStore(state => isStudentRole(state.user?.role));
  const showStatus = !student || verification.tone === "warn";
  const code = program.code ?? "";
  const [failure, setFailure] = useState<{ code: string; message: string; technical?: string } | null>(null);
  const error = failure?.code === code ? failure.message : "";
  const setError = useCallback((message: string, technical?: string) => setFailure({ code, message, technical }), [code]);
  const [ready, setReady] = useState(false);
  const [time, setTime] = useState(0);
  const [receivedSample, setReceivedSample] = useState<{ contract: TeacherPresentation | undefined; sample: TeacherPresentation["initialFrame"] }>();
  const backendSample = receivedSample?.contract === presentation ? receivedSample?.sample ?? presentation?.initialFrame : presentation?.initialFrame;
  const [playing, setPlaying] = useState(!cover);
  const [speed, setSpeed] = useState(1);
  const rate = playRate(program.playbackRate, timeline.durationSeconds);
  const effectiveRate = rate * speed;
  const rateNote = rateNoteOf(effectiveRate);
  const [loop, setLoop] = useState(cover);
  const iframe = useRef<HTMLIFrameElement>(null);
  const stopAtTime = useRef<number | null>(null);
  const scene = useMemo(() => presentation ? presentation.scene : describeScene(timeline, models ?? [], fieldMeta ?? {}, observables ?? [], parameterInfo ?? []),
    [presentation, timeline, models, fieldMeta, observables, parameterInfo]);
  const compared = reference === timeline ? undefined : reference;
  const referenceRanges = useMemo(() => compared && rangesOf(compared), [compared]);
  const dataRef = useRef({ referenceRanges, timeline, parameters, verificationStatus, fieldMeta, models, observables, parameterInfo, presentation });
  const callbackRef = useRef(onRenderError);
  const coverRef = useRef(cover);
  const stillRef = useRef(onStill);
  const coverPlayingRef = useRef(coverPlaying);
  useEffect(() => { coverPlayingRef.current = coverPlaying; }, [coverPlaying]);
  useEffect(() => { stillRef.current = onStill; }, [onStill]);
  useEffect(() => { callbackRef.current = onRenderError; }, [onRenderError]);
  const nonce = useMemo(() => crypto.randomUUID(), []);
  const limits = useMemo(() => ({
    maxCode: Number(import.meta.env.VITE_SIMULATION_MAX_CODE_CHARACTERS || 250000),
    maxTextureSide: Number(import.meta.env.VITE_SIMULATION_MAX_TEXTURE_SIDE || 4096),
    maxTexturePixels: Number(import.meta.env.VITE_SIMULATION_MAX_TEXTURE_PIXELS || 33554432),
    timeoutMs: Number(import.meta.env.VITE_SIMULATION_RUNTIME_TIMEOUT_MS || 15000),
  }), []);
  const html = useMemo(() => {
    const script = PIXI_BRIDGE.replaceAll(/<\/script/gi, String.raw`<\/script`);
    return '<!doctype html><html><head><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; script-src \'nonce-'
      + nonce + '\' \'unsafe-eval\'; worker-src blob:; img-src blob: data:; style-src \'unsafe-inline\'; connect-src \'none\'; font-src \'none\';">'
      + '<style>html,body{margin:0;width:100%;height:100%;overflow:hidden;background:transparent}canvas{display:block;width:100%;height:100%;touch-action:none}</style>'
      + '</head><body><canvas></canvas><script nonce="' + nonce + '">' + script + '</script></body></html>';
  }, [nonce]);
  const send = useCallback((message: Record<string, unknown>) => iframe.current?.contentWindow?.postMessage( // NOSONAR: the sandboxed frame has an opaque origin, so no origin can be named; it only receives scene data
    { channel: "pixi-host", ...message }, "*"), []);

  // A new timeline is a new run: the scene starts it over from t = 0 in place, without reloading the sandbox.
  const shownTimeline = useRef(timeline);
  useEffect(() => {
    dataRef.current = { referenceRanges, timeline, parameters, verificationStatus, fieldMeta, models, observables, parameterInfo, presentation };
    if (shownTimeline.current === timeline) { send({ type: "data", ...dataRef.current }); return; }
    shownTimeline.current = timeline;
    send({ type: "replace", ...dataRef.current }); // the worker restarts at t = 0 and reports it through its ticks
    if (!cover) {
      setTime(0);
      setPlaying(true);
      send({ type: "play", playing: true });
    }
  }, [timeline, parameters, verificationStatus, fieldMeta, models, observables, parameterInfo, presentation, referenceRanges, send, cover]);
  useEffect(() => { send({ type: "theme", theme }); }, [theme, send]);
  useEffect(() => { if (ready) send({ type: "speed", speed: effectiveRate }); }, [effectiveRate, ready, send]);
  useEffect(() => {
    const receive = (event: MessageEvent) => {
      if (event.source !== iframe.current?.contentWindow || event.data?.channel !== "pixi-runtime") return;
      if (event.data.type === "error") {
        const message = String(event.data.message);
        // the program's own words are for whoever repairs it, not for a class
        setError("Hình minh họa chưa chạy được. Số liệu vật lý không bị ảnh hưởng.", message); setReady(false);
        callbackRef.current?.(message);
      }
      if (event.data.type === "ready") { setReady(true); if (coverRef.current && stillRef.current) takeStill(); }
      if (event.data.type === "still" && event.data.blob instanceof Blob) stillRef.current?.(event.data.blob);
      if (event.data.type === "ended") setPlaying(false);
      if (event.data.sample) setReceivedSample({contract: dataRef.current.presentation, sample: {t: event.data.sample.t, dt: event.data.sample.dt, values: event.data.sample.fields}});
      if ((event.data.type === "tick" || event.data.type === "ready" || event.data.type === "ended") && Number.isFinite(event.data.t)) {
        // Coalesce worker ticks into one React update per animation frame so a
        // busy main thread never builds a backlog (clock and charts stay in sync).
        const requestedStop = stopAtTime.current;
        if (requestedStop != null && event.data.t >= requestedStop) {
          stopAtTime.current = null;
          latestTime = requestedStop;
          send({ type: "seek", t: requestedStop });
          send({ type: "play", playing: false });
          setPlaying(false);
        } else latestTime = event.data.t;
        // A cover shows no clock or charts, so it skips the per-frame React update entirely.
        if (coverRef.current) return;
        if (!pending) pending = requestAnimationFrame(() => { pending = 0; setTime(latestTime); });
      }
    };
    // At rest a scene is often bare: its picture is taken a third of the way, after what it loads has had time to come.
    const takeStill = () => {
      if (!coverPlayingRef.current) send({ type: "seek", t: dataRef.current.timeline.durationSeconds / 3 });
      stillTimer = window.setTimeout(send, coverPlayingRef.current ? 0 : STILL_AFTER_MS, { type: "still" });
    };
    let latestTime = 0, pending = 0, stillTimer = 0;
    addEventListener("message", receive);
    return () => { removeEventListener("message", receive); cancelAnimationFrame(pending); clearTimeout(stillTimer); };
  }, [send, setError]);

  useEffect(() => {
    if (!playToTime || cover || !ready) return;
    const target = Math.min(timeline.durationSeconds, Math.max(0, playToTime.target));
    stopAtTime.current = target > 0 ? target : null;
    setLoop(false);
    send({ type: "loop", loop: false });
    send({ type: "seek", t: 0 });
    setTime(0);
    const shouldPlay = target > 0;
    setPlaying(shouldPlay);
    send({ type: "play", playing: shouldPlay });
  }, [cover, playToTime, ready, send, timeline.durationSeconds]);

  const moving = useRef(playing);
  useEffect(() => { moving.current = playing; }, [playing]);
  useEffect(() => {
    if (!pictureAsked || cover || !ready) return;
    // a run on the move is shown at its end, with the whole of it drawn; one the reader stopped stays where it is
    if (moving.current) {
      setPlaying(false); setTime(timeline.durationSeconds);
      send({ type: "play", playing: false }); send({ type: "seek", t: timeline.durationSeconds });
    }
    const timer = window.setTimeout(send, STILL_AFTER_MS, { type: "still" });
    return () => clearTimeout(timer);
  }, [pictureAsked, cover, ready, send, timeline.durationSeconds]);

  const start = () => {
    if (!code) {
      const message = program.scene ? "Cảnh này dùng định dạng StageKit cũ. Hãy yêu cầu AI dựng lại hình minh họa." : "Chưa có mã hình minh họa. Hãy yêu cầu AI dựng cảnh.";
      setError(message); callbackRef.current?.(message); return;
    }
    if (code.length > limits.maxCode) { const message = "Generated code exceeds its resource budget."; setError(message); callbackRef.current?.(message); return; }
    setReady(false); setError("");
    // a frame out of sight may not know its own size yet
    const size = iframe.current ? { width: iframe.current.offsetWidth, height: iframe.current.offsetHeight } : undefined;
    send({ type: "start", code, ...dataRef.current, size, density: cover ? undefined : SHARP, theme, limits, bundle: pixiBundle, runtime: RUNTIME });
    send({ type: "speed", speed: speed * rate }); send({ type: "loop", loop }); send({ type: "play", playing: cover ? coverPlaying : playing });
  };
  const togglePlay = () => { const next = !playing; setPlaying(next); send({ type: "play", playing: next }); };
  const restart = () => { send({ type: "seek", t: 0 }); setTime(0); setPlaying(true); send({ type: "play", playing: true }); };
  const seek = (value: number) => { send({ type: "seek", t: value }); setTime(value); };
  const coverFailedRef = useRef(onCoverFailed);
  useEffect(() => { coverFailedRef.current = onCoverFailed; }, [onCoverFailed]);
  useEffect(() => { if (cover && error) coverFailedRef.current?.(); }, [cover, error]);
  useEffect(() => {
    if (!cover) return;
    if (!coverPlaying && !stillRef.current) send({ type: "seek", t: 0 });
    send({ type: "play", playing: coverPlaying });
  }, [cover, coverPlaying, send]);
  const progress = timeline.durationSeconds > 0 ? Math.min(100, time / timeline.durationSeconds * 100) : 0;

  if (cover) return <div className="sim-player sim-player--cover" data-theme={theme === "DARK" ? "dark" : "light"}>
    <div className="sim-stage" data-ready={ready}>
      {!error && <iframe key={code} ref={iframe} className="sim-stage__frame" title={program.description || "Mô phỏng vật lý"}
        sandbox="allow-scripts" referrerPolicy="no-referrer" tabIndex={-1} srcDoc={html} onLoad={start} />}
      {!error && !ready && <div className="sim-stage__loading" aria-live="polite" aria-atomic="true"><span className="sim-spinner" /></div>}
    </div>
  </div>;

  const playLabel = playing ? "Tạm dừng" : "Phát";
  const readouts = !error && timeline.frames.length > 0
    ? <SceneReadouts scene={scene} values={presentation ? backendSample?.values ?? {} : sampleTimeline(timeline, time)} theme={theme} exact={Boolean(presentation)}
      timeline={timeline} reference={compared} time={presentation ? backendSample?.t ?? 0 : time} /> : null;
  const place = (node: ReactNode, target: HTMLElement | null | undefined) => {
    if (target === undefined) return node;
    if (target) return createPortal(
      <div className="sim-player" data-theme={theme === "DARK" ? "dark" : "light"}>{node}</div>, target);
    return null;
  };
  return <div className="sim-player" data-theme={theme === "DARK" ? "dark" : "light"}>
    {(showStatus || toolbarActions) && <div className="sim-player__toolbar">
      {showStatus && <span className={"sim-status sim-status--" + verification.tone} title={verification.sentence}>
        <span className="sim-status__dot" aria-hidden="true" />{verification.badge}
      </span>}
      {toolbarActions && <div className="sim-player__actions">{toolbarActions}</div>}
    </div>}
    <div className="sim-stage" data-ready={ready}>
      {!error && <iframe key={code} ref={iframe} className="sim-stage__frame"
        title={program.description || "Mô phỏng vật lý"} sandbox="allow-scripts" referrerPolicy="no-referrer"
        srcDoc={html} onLoad={start} />}
      {error && <div role="alert" className="simulation-error">
        <p>{error}</p>
        {failure?.technical && <details><summary>Chi tiết kỹ thuật</summary><code>{failure.technical}</code></details>}
      </div>}
      {!error && !ready && <div className="sim-stage__loading" aria-live="polite" aria-atomic="true"><span className="sim-spinner" /> Đang dựng cảnh…</div>}
    </div>
    {place(readouts, readoutsTarget)}
    <div className="sim-transport">
      <button type="button" className="sim-icon-button sim-icon-button--primary" onClick={togglePlay}
        aria-label={playLabel} title={playLabel}>
        <Icon name={playing ? "pause" : "play"} /></button>
      <button type="button" className="sim-icon-button" onClick={restart} aria-label="Phát lại từ đầu" title="Phát lại từ đầu">
        <Icon name="reset" /></button>
      <input className="sim-scrubber" aria-label="Thời gian mô phỏng" type="range" min={0} max={timeline.durationSeconds} step="any"
        value={time} style={{ "--progress": progress + "%" } as CSSProperties} onChange={event => seek(Number(event.target.value))} />
      <output className="sim-clock" aria-label="Thời gian mô phỏng" title="Thời gian của hiện tượng trong mô phỏng">
        {formatTime(presentation ? backendSample?.t ?? 0 : time, timeline.durationSeconds)} <span>/ {formatTime(timeline.durationSeconds, timeline.durationSeconds)}</span>
      </output>
      <select className="sim-select" aria-label="Tốc độ phát" value={speed}
        onChange={event => { const value = Number(event.target.value); setSpeed(value); send({ type: "speed", speed: value * rate }); }}>
        {SPEEDS.map(value => <option key={value} value={value}>Phát {value}×</option>)}
      </select>
      <label className="sim-toggle" title="Lặp lại khi hết thời gian">
        <input type="checkbox" checked={loop} onChange={event => { setLoop(event.target.checked); send({ type: "loop", loop: event.target.checked }); }} />{" "}
        Lặp
      </label>
      {rateNote && <span className="sim-rate-note">{rateNote}</span>}
    </div>
    {place(<SimulationCharts scene={scene} timeline={timeline} time={time} theme={theme} onSeek={seek} backendSample={presentation ? backendSample : undefined} />, chartsTarget)}
  </div>;
}

/** The signed plan selects focused numeric readings; no scene artwork is interpreted here. */
function SceneReadouts({ scene, values, theme, exact = false, timeline, reference, time }: Readonly<{
  scene: SceneDescriptor; values: Record<string, number>; theme: "LIGHT" | "DARK"; exact?: boolean;
  timeline: SolverTimeline; reference?: SolverTimeline; time: number;
}>) {
  const moved = useMemo(() => reference && changedFields(reference, timeline), [reference, timeline]);
  // a run of many bodies has thousands of readings: the full list is written only while it is open
  const [listed, setListed] = useState(false);
  const fieldsOf = useMemo(() => {
    if (!listed) return null;
    const groups = new Map<string, SceneDescriptor["fields"][string][]>();
    for (const meta of Object.values(scene.fields)) {
      const group = groups.get(meta.participantId);
      if (group) group.push(meta); else groups.set(meta.participantId, [meta]);
    }
    return groups;
  }, [listed, scene]);
  // the same instant of the first run; its end once this run has ended, for an end is compared with an end
  const ended = time >= timeline.durationSeconds * (1 - 1e-9);
  const first = reference && sampleTimeline(reference, ended ? reference.durationSeconds : Math.min(time, reference.durationSeconds));
  const comparison = (key: string) => {
    // past the end of either run the readings themselves tell: the same motion that lasts longer ends elsewhere
    const over = ended || (reference && time > reference.durationSeconds);
    if (!first || !(moved?.has(key) || over)) return "không đổi";
    const before = reading(key, 4, first);
    if (before !== reading(key, 4)) return `ban đầu ${before}`;
    return moved?.has(key) ? "bằng ban đầu" : "không đổi";
  };
  if (!scene.participants.length) return null;
  const focus = scene.observables.map(key => {
    const meta = scene.fields[key];
    return { key, label: stripTrailingUnit(meta.caption ?? meta.label, meta.unit) };
  });
  const reading = (key: string, significant: number, from = values) => {
    const meta = scene.fields[key];
    const unit = prettyUnit(meta.unit);
    return formatReading(from[key], significant, Math.max(Math.abs(meta.min), Math.abs(meta.max))) + (unit ? "\u00a0" + unit : "");
  };
  // the cards are glanced at while the run plays: four significant digits; the fuller reading is one hover or the table away
  const full = exact ? 6 : 4;
  return <section className="sim-measurements" aria-label="Số liệu mô phỏng">
    {focus.length > 0 && <dl className="sim-focus-readouts">
      {focus.map(item => <div key={item.key}><dt>{sentenceCase(item.label)}</dt><dd title={reading(item.key, full)}>{reading(item.key, 4)}
        {first && moved && <small data-moved={comparison(item.key) !== "không đổi" || undefined}>{comparison(item.key)}</small>}</dd></div>)}
    </dl>}
    <details className="sim-data-details" onToggle={event => setListed(event.currentTarget.open)}>
      <summary>Toàn bộ đại lượng và kết quả tính ({Object.keys(scene.fields).length})</summary>
      {fieldsOf && <dl className="sim-readouts">
        {scene.participants.map(participant => <div className="sim-readouts__row" key={participant.id}>
          <dt><span className="sim-readouts__dot" style={{ background: seriesColor(theme, participant.colorIndex) }} />{participant.label}</dt>
          {fieldsOf.get(participant.id)?.map(meta =>
            <dd key={meta.key}><span title={meta.label}>{meta.symbol}</span>{reading(meta.key, full)}</dd>)}
        </div>)}
      </dl>}
    </details>
  </section>;
}
