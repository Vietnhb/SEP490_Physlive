import pixiBundle from "../../../../node_modules/pixi.js/dist/webworker.min.js?raw"; // NOSONAR: pixi.js does not export its prebuilt worker bundle, which the export must inline as text
import { PIXI_BRIDGE, PIXI_WORKER } from "./pixiRuntime";
import { playRate, sampleTimeline, type SolverTimeline } from "../model/svgScene";
import { exportFields, scriptJson } from "./exportData";
import { namedFields, prettyUnit, sentenceCase, type FieldNames, type SceneObservable } from "../model/sceneModel";
import { readVerification } from "../model/verification";

/** Replays captured samples and the original scene; no server or new physics calculation. */
export function offlineReplay(snapshot: Record<string, unknown>, timeline: SolverTimeline, parameters: Record<string, number>): string {
  const spec = snapshot.simulationSpec as Record<string, unknown>;
  const program = spec.visualProgram as { code?: string; playbackRate?: number } | undefined;
  if (!program?.code || !timeline.frames.length) throw new Error("Chưa có cảnh và dữ liệu để xuất.");
  const nonce = crypto.randomUUID();
  const bridge = PIXI_BRIDGE.replaceAll(/<\/script/gi, String.raw`<\/script`);
  const child = `<!doctype html><meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'nonce-${nonce}' 'unsafe-eval'; worker-src blob:; img-src blob: data:; style-src 'unsafe-inline'; connect-src 'none'"><style>html,body{margin:0;width:100%;height:100%;overflow:hidden}canvas{width:100%;height:100%;display:block}</style><canvas></canvas><script nonce="${nonce}">${bridge}</script>`;
  const start = {
    channel: "pixi-host", type: "start", code: program.code, timeline, parameters,
    fieldMeta: spec.solverFieldMeta, models: spec.physicsModels, observables: spec.observables,
    parameterInfo: spec.parameters, presentation: snapshot.presentation,
    verificationStatus: (snapshot.validation as { status?: string })?.status,
    theme: "light", bundle: pixiBundle,
    runtime: `const sampleTimeline = (${sampleTimeline.toString()});\n${PIXI_WORKER}`,
    limits: { maxCode: 250000, maxTextureSide: 4096, maxTexturePixels: 33554432, timeoutMs: 15000 },
  };
  const fields = exportFields(timeline, namedFields((spec.solverFieldMeta ?? {}) as FieldNames, (spec.observables ?? []) as SceneObservable[]));
  const declared = (spec.parameters ?? snapshot.parameters ?? []) as Array<{ name: string; label?: string; unit?: string }>;
  const inputs = Object.entries(parameters).map(([name, value]) => {
    const parameter = declared.find(item => item.name === name);
    return { name: sentenceCase(parameter?.label || name), value, unit: prettyUnit(parameter?.unit ?? "") };
  });
  return `<!doctype html><html lang="vi"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'nonce-${nonce}' 'unsafe-eval'; worker-src blob:; img-src blob: data:; frame-src 'self' blob: data:; style-src 'unsafe-inline'; connect-src 'none'"><title>PhysLive — Phát lại</title><style>body{font:16px system-ui;margin:16px;color:#172033;background:#f4f6fa}iframe{width:100%;height:65vh;border:1px solid #bbc4d2;background:white}button,input{margin:8px}table{border-collapse:collapse;margin:8px 0}td{padding:4px 16px 4px 0;border-bottom:1px solid #dfe4ec}td+td{text-align:right;font-variant-numeric:tabular-nums}details{margin-top:16px}@media print{iframe{height:400px}button,input{display:none}}</style><h1>PhysLive — Phát lại ngoại tuyến</h1><p id="description"></p><p id="verification"></p><iframe title="Mô phỏng" sandbox="allow-scripts"></iframe><div><button id="play">Tạm dừng / Phát</button><button id="reset">Về đầu</button><input id="seek" aria-label="Thời gian" type="range" min="0" max="${timeline.durationSeconds}" step="any" value="0"><output id="time">0 s</output><button id="print">In / Lưu PDF</button></div><table id="values"></table><p id="error" role="alert"></p><details open><summary>Thông số của lần chạy</summary><table id="params"></table></details><script nonce="${nonce}">
const replaySample=(${sampleTimeline.toString()});
const captured=${scriptJson(start)},snapshot=${scriptJson(snapshot)},frame=document.querySelector('iframe');
const send=(type,extra={})=>frame.contentWindow.postMessage({channel:'pixi-host',type,...extra},'*');let playing=true;
document.getElementById('description').textContent=String(snapshot.description||'');
document.getElementById('verification').textContent=${scriptJson(readVerification((snapshot.validation as { status?: string })?.status).sentence)}+' · Phát lại mẫu đã lưu; không tính lại khi ngoại tuyến.';
const number=value=>!Number.isFinite(value)?'—':(value!==0&&(Math.abs(value)>=1e7||Math.abs(value)<1e-4)?value.toExponential(3):String(Number(value.toPrecision(6)))).replace('.',',').replace('-','−');
const fill=(id,rows)=>document.getElementById(id).replaceChildren(...rows.map(row=>{const line=document.createElement('tr');[row.name,number(row.value)+(row.unit?' '+row.unit:'')].forEach(text=>{const cell=document.createElement('td');cell.textContent=text;line.append(cell);});return line;}));
const fields=${scriptJson(fields)};fill('params',${scriptJson(inputs)});
frame.onload=()=>{frame.contentWindow.postMessage(captured,'*');send('speed',{speed:${playRate(program.playbackRate, timeline.durationSeconds)}});send('play',{playing:true});};frame.srcdoc=${scriptJson(child)};
addEventListener('message',event=>{if(event.source!==frame.contentWindow||event.data?.channel!=='pixi-runtime')return;const data=event.data;if(data.type==='error')document.getElementById('error').textContent=data.message;if(Number.isFinite(data.t)){document.getElementById('seek').value=data.t;document.getElementById('time').textContent=data.t.toFixed(2).replace('.',',')+' s';const now=data.sample?.fields||replaySample(captured.timeline,data.t);fill('values',fields.map(field=>({...field,value:now[field.key]})));}});
document.getElementById('play').onclick=()=>{playing=!playing;send('play',{playing});};document.getElementById('reset').onclick=()=>send('seek',{t:0});document.getElementById('seek').oninput=event=>send('seek',{t:Number(event.target.value)});document.getElementById('print').onclick=()=>print();
</script></html>`;
}
