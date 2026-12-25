import { useState } from "react";
import { Button, Card, Heading, Spinner, Text } from "@radix-ui/themes";
import { DecimalInput } from "../../../shared/ui/DecimalInput";
import type { SimulationParameter } from "../../simulation/api/simulationUnderstandingApi";
import { formatNumber, prettyUnit } from "../../simulation/model/sceneModel";

type Props = Readonly<{
  title?: string;
  parameters: readonly SimulationParameter[];
  values: Record<string, number>;
  recomputing: boolean;
  error?: string | null;
  onChange: (name: string, value: number) => void;
  onReset: () => void;
}>;

function SandboxParameterItem({
  param,
  value,
  onChange,
}: Readonly<{
  param: SimulationParameter;
  value: number;
  onChange: (nextValue: number) => void;
}>) {
  const [draft, setDraft] = useState<string | null>(null);
  const [dragging, setDragging] = useState<number | null>(null);
  const [fieldError, setFieldError] = useState<string | null>(null);

  const safeVal = Number.isFinite(value) ? value : Number(param.value) || 0;
  const shown = dragging ?? safeVal;
  const baseMin = typeof param.min === "number" && Number.isFinite(param.min) ? param.min : 0;
  const baseMax = typeof param.max === "number" && Number.isFinite(param.max) ? param.max : Math.max(10, Math.abs(safeVal) * 2 || 10);
  const effectiveMin = baseMin >= 0 ? Math.max(0, Math.min(baseMin, shown)) : Math.min(baseMin, shown);
  const effectiveMax = Math.max(baseMax, shown);
  const stepVal =
    typeof param.step === "number" && Number.isFinite(param.step) && param.step > 0
      ? param.step
      : (effectiveMax - effectiveMin) / 100 || 0.1;

  const rawLabel = param.label || param.name;
  const label = rawLabel.charAt(0).toLocaleUpperCase("vi") + rawLabel.slice(1);
  const unit = prettyUnit(param.unit || "");
  const isTimeUnit = /^(s|ms|µs|us|ns|min|h|giờ|phút|giây|ngày|năm)$/i.test((param.unit || "").trim());

  const commitDraft = () => {
    if (draft === null) return;
    const trimmed = draft.trim();
    const numeric = trimmed ? Number(trimmed) : Number.NaN;
    if (!Number.isFinite(numeric)) {
      setFieldError("Hãy nhập một số hợp lệ (ví dụ 10 hoặc 2,5).");
      setDraft(null);
      return;
    }
    if (isTimeUnit && numeric <= 0) {
      setFieldError(`${label} phải lớn hơn 0${unit ? ` ${unit}` : ""}.`);
      setDraft(null);
      return;
    }
    if (baseMin >= 0 && numeric < 0) {
      setFieldError(`${label} không được âm (tối thiểu ${formatNumber(baseMin, 6)}${unit ? ` ${unit}` : ""}).`);
      setDraft(null);
      return;
    }
    setFieldError(null);
    setDraft(null);
    if (numeric !== safeVal) {
      onChange(numeric);
    }
  };

  const releaseSlider = () => {
    if (dragging !== null && dragging !== safeVal) {
      setFieldError(null);
      onChange(dragging);
    }
    setDragging(null);
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 6, fontSize: 13 }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
        <label htmlFor={`sandbox-param-${param.name}`} style={{ fontWeight: 600, color: "var(--gray-12)" }}>
          {label}
        </label>
        <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
          <DecimalInput
            id={`sandbox-param-${param.name}`}
            aria-label={`Nhập giá trị ${rawLabel}`}
            value={draft ?? String(shown)}
            onFocus={e => {
              setDraft(String(safeVal));
              e.currentTarget.select();
            }}
            onValueChange={setDraft}
            onBlur={commitDraft}
            onKeyDown={e => {
              if (e.key === "Enter") e.currentTarget.blur();
              if (e.key === "Escape") {
                setDraft(null);
                e.currentTarget.blur();
              }
            }}
            style={{
              width: 84,
              padding: "3px 7px",
              borderRadius: 6,
              border: fieldError ? "1px solid var(--red-9)" : "1px solid var(--gray-6)",
              background: "var(--color-surface)",
              color: "var(--gray-12)",
              fontSize: 13,
              fontVariantNumeric: "tabular-nums",
              textAlign: "right",
            }}
          />
          {unit && (
            <span style={{ fontSize: 12, color: "var(--gray-11)", minWidth: 22 }}>
              {unit}
            </span>
          )}
        </div>
      </div>
      {fieldError && (
        <Text size="1" color="red" role="alert">
          {fieldError}
        </Text>
      )}
      {effectiveMin < effectiveMax && (
        <>
          <input
            type="range"
            aria-label={`Kéo thanh trượt ${rawLabel}`}
            min={effectiveMin}
            max={effectiveMax}
            step={stepVal}
            value={shown}
            onChange={e => setDragging(Number(e.target.value))}
            onPointerUp={releaseSlider}
            onKeyUp={releaseSlider}
            onBlur={releaseSlider}
          />
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              fontSize: 11,
              color: "var(--gray-10)",
              fontVariantNumeric: "tabular-nums",
            }}
            aria-hidden="true"
          >
            <span>{formatNumber(effectiveMin, 6)}</span>
            <span>{formatNumber(effectiveMax, 6)}</span>
          </div>
        </>
      )}
    </div>
  );
}

export function SandboxParameterControls({
  title = "Điều chỉnh thông số",
  parameters,
  values,
  recomputing,
  error,
  onChange,
  onReset,
}: Props) {
  if (!parameters.length) return null;

  return (
    <Card size="2">
      <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 8, marginBottom: 10 }}>
        <div>
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <Heading as="h4" size="3">{title}</Heading>
            {recomputing && <Spinner size="1" />}
          </div>
          <Text size="1" color="gray">
            Kéo thanh trượt hoặc gõ số trực tiếp (không bị giới hạn biên, nhấn Enter để tính lại).
          </Text>
        </div>
        <Button type="button" variant="soft" color="gray" size="1" disabled={recomputing} onClick={onReset}>
          Đặt lại mặc định
        </Button>
      </div>
      {error && (
        <div className="reviewer-note reviewer-note-danger" role="alert" style={{ marginBottom: 10 }}>
          {error}
        </div>
      )}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))", gap: 14 }}>
        {parameters.map(param => (
          <SandboxParameterItem
            key={param.name}
            param={param}
            value={values[param.name] ?? Number(param.value)}
            onChange={nextVal => onChange(param.name, nextVal)}
          />
        ))}
      </div>
    </Card>
  );
}
