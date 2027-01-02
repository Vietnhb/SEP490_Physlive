import { useEffect, useRef, useState, type CSSProperties } from "react";
import MathFormula from "../../../shared/ui/MathFormula";
import { DecimalInput } from "../../../shared/ui/DecimalInput";
import { formatNumber, prettyUnit } from "../model/sceneModel";
import type { IntentResult, RecognitionResult, SimulationParameter, SimulationFormulaBinding } from "../api/simulationUnderstandingApi";

export function RecognitionDisplay({ recognition }: Readonly<{ recognition: RecognitionResult }>) {
  const source = recognition.displayText || recognition.recognizedText || "";
  if (recognition.sourceMode === "LATEX") {
    return <div className="simulation-recognized-math" aria-label={source}>
      <MathFormula latex={recognition.recognizedText} />
    </div>;
  }
  return <div className="simulation-recognized-text">
    {source.split(/\n\s*\n/).map((paragraph, index) => <p key={index} /* NOSONAR: read-only list rebuilt from the same data on every render and never reordered; its position is its identity */>{paragraph}</p>)}
  </div>;
}

/** How long the thumb rests before its value is solved, in milliseconds. */
const REST = 200;

export function SimulationParameterControl({ parameter, value, onChange, locked, stops }: Readonly<{
  parameter: SimulationParameter;
  value: number;
  onChange: (value: number) => void;
  /** A stretch the owner of the value will not take; it is marked on the slider. */
  locked?: { from: number; to: number };
  /** The only values the thumb may rest on, when not every value can be solved. */
  stops?: readonly number[];
}>) {
  const { min, max, step } = parameter;
  const [draft, setDraft] = useState<string | null>(null);
  // While the thumb moves only the number follows it; the value is sent when the thumb rests or is let go.
  const [dragging, setDragging] = useState<number | null>(null);
  const latest = useRef({ value, onChange });
  useEffect(() => { latest.current = { value, onChange }; });
  useEffect(() => {
    if (dragging === null) return;
    const rest = globalThis.setTimeout(() => { if (dragging !== latest.current.value) latest.current.onChange(dragging); }, REST);
    return () => globalThis.clearTimeout(rest);
  }, [dragging]);
  const release = () => {
    if (dragging !== null && dragging !== value) onChange(dragging);
    setDragging(null);
  };
  const commit = () => {
    const numeric = draft?.trim() ? Number(draft) : Number.NaN;
    if (Number.isFinite(numeric) && numeric !== value) onChange(numeric);
    setDraft(null);
  };
  const unit = prettyUnit(parameter.unit ?? "");
  const rawLabel = parameter.label || parameter.name;
  // labels come from the model as written ("vận tốc đầu"); shown with a capital like any field label
  const label = rawLabel.charAt(0).toLocaleUpperCase("vi") + rawLabel.slice(1);
  const validBounds = typeof min === "number" && Number.isFinite(min) && typeof max === "number" && Number.isFinite(max) && min <= max;
  const showSlider = validBounds && min < max && value >= min && value <= max;
  const shown = dragging ?? value;
  const at = (point: number) => showSlider ? Math.min(100, Math.max(0, ((point - min) / (max - min)) * 100)) : 0;
  // with stops the thumb moves from one to the next, whatever lies between them
  const stop = stops ? stops.reduce((best, item, index) => Math.abs(item - shown) < Math.abs(stops[best] - shown) ? index : best, 0) : 0;
  const track = stops ? { min: 0, max: stops.length - 1, step: 1, value: stop, "aria-valuetext": `${formatBound(shown)} ${unit}` } : { min, max, step: step ?? "any", value: shown };
  const fill = stops ? stop / Math.max(1, stops.length - 1) * 100 : at(shown);
  return <div className="simulation-control">
    <div className="simulation-control__head">
      <label htmlFor={`sim-param-${parameter.name}`}>{label}</label>
      <span className="simulation-control__value">
        <DecimalInput id={`sim-param-${parameter.name}`} value={draft ?? String(shown)}
          onFocus={(event) => { setDraft(String(value)); event.currentTarget.select(); }} onValueChange={setDraft}
          onBlur={commit} onKeyDown={(event) => { if (event.key === "Enter") event.currentTarget.blur(); }} />
        {unit && <span className="simulation-control__unit">{unit}</span>}
      </span>
    </div>
    {showSlider && <>
      <div className="simulation-control__track"><input className="simulation-control__range" type="range" aria-label={`Điều chỉnh ${rawLabel}`} {...track}
        style={{ "--fill": `${fill}%` } as CSSProperties}
        onChange={(event) => setDragging(stops ? stops[Number(event.target.value)] : Number(event.target.value))}
        onPointerUp={release} onPointerCancel={release} onKeyUp={release} onBlur={release} />
      {locked && <span className="simulation-control__locked" aria-hidden="true" style={{ "--from": at(locked.from) / 100, "--to": at(locked.to) / 100 } as CSSProperties} />}</div>
      <div className="simulation-control__scale" aria-hidden="true"><span>{formatBound(min)}</span>{locked && <span className="simulation-control__locked-note">khóa {formatBound(locked.from)}–{formatBound(locked.to)}</span>}<span>{formatBound(max)}</span></div>
    </>}
  </div>;
}

const formatBound = (value: number) => formatNumber(value, 6);

const bindingSource = (row: SimulationFormulaBinding) =>
  { if (row.source === "PARAMETER") { return `thanh trượt “${row.parameterLabel || row.parameter}”`; } if (row.source === "OUTPUT") { return `${row.outputLabel || row.output} của “${row.participantLabel || row.participant}”`; } if (row.source === "FIXED") { return "giá trị cố định (không có thanh trượt)"; } return "giá trị mặc định của định luật"; };

/** Value → law-input table taken from the signed plan, so a wrong binding is visible before confirming; with `values`, the sliders as they stand now. */
function BindingTable({ bindings, parameters, values }: Readonly<{ bindings: SimulationFormulaBinding[]; parameters?: readonly SimulationParameter[]; values?: Record<string, number> }>) {
  const now = (row: SimulationFormulaBinding) => {
    const moved = row.parameter === undefined ? undefined : values?.[row.parameter];
    // a law may take the slider's quantity in another unit: only one that starts from the same number follows it
    return moved !== undefined && parameters?.find(item => item.name === row.parameter)?.value === row.value ? moved : row.value;
  };
  return <table className="simulation-bindings">
    <caption>Giá trị đưa vào công thức</caption>
    <thead><tr><th scope="col">Đại lượng trong định luật</th><th scope="col">Giá trị</th><th scope="col">Lấy từ</th></tr></thead>
    <tbody>{bindings.map(row => ({ ...row, value: now(row) })).map(row => <tr key={row.quantity}>
      <td>{row.label}</td>
      <td className="simulation-bindings__value">{typeof row.value === "number" && Number.isFinite(row.value)
        ? `${formatNumber(Number(row.value), 6)} ${prettyUnit(row.unit)}`.trim() : "—"}</td>
      <td>{bindingSource(row)}</td>
    </tr>)}</tbody>
  </table>;
}

/** The values the model starts from, as its author lists them: read before building, when a wrong one is cheapest to put right. */
export function ChosenValues({ values }: Readonly<{ values?: readonly string[] }>) {
  if (!values?.length) return null;
  return <div className="simulation-defaults">
    <strong>Giá trị AI sẽ dùng, hãy kiểm tra trước khi dựng</strong>
    <ul>{values.map((item, index) => <li key={index} /* NOSONAR: read-only list rebuilt from the same data on every render and never reordered; its position is its identity */>{item}</li>)}</ul>
  </div>;
}

export function FormulaReview({ intent, values }: Readonly<{ intent: Pick<IntentResult, "formulas" | "simulationSpec">; /** Where the sliders stand, when they can be moved. */ values?: Record<string, number> }>) {
  const labels = new Map((intent.simulationSpec?.physicsModels ?? []).map(model => [model.id, model.label]));
  return <div className="simulation-formulas">
    <h3>Công thức áp dụng</h3>
    {intent.formulas?.length ? intent.formulas.map(formula => <div key={formula.modelId}>
      <strong>{formula.label || labels.get(formula.modelId) || "Đối tượng"}</strong>
      {formula.canonical.map((equation, index) => <MathFormula key={index} /* NOSONAR: read-only list rebuilt from the same data on every render and never reordered; its position is its identity */ equation={equation} block />)}
      {!!formula.derived?.length && <div><span>Suy ra: </span>{formula.derived.map((equation, index) => <span key={index} /* NOSONAR: read-only list rebuilt from the same data on every render and never reordered; its position is its identity */>{index > 0 && "; "}<MathFormula equation={equation} /></span>)}</div>}
      {!!formula.bindings?.length && <BindingTable bindings={formula.bindings} parameters={intent.simulationSpec?.parameters} values={values} />}
    </div>) : <p>Hiện chưa có công thức tính toán đã kiểm duyệt cho tình huống này; hình sẽ chỉ mang tính minh họa.</p>}
  </div>;
}
