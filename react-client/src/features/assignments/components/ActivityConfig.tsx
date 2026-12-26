import type { AssignmentActivityType, Simulation } from "../../../shared/types/physlive";
import { DecimalInput } from "../../../shared/ui/DecimalInput";
import { viNumber } from "../model/personalVersions";
import { StudioIcon } from "./StudioIcon";
import { measurableSeries, parameterControls, simulationEnd, type ActivitySettings } from "./assignmentComposer";

/** What a measurement or an investigation is about, chosen from what the simulation can show; nothing for the other activities. */
export default function ActivityConfig({ activityType, simulation, loading, settings, onChange }: Readonly<{
  activityType: AssignmentActivityType;
  simulation: Simulation | null;
  loading: boolean;
  settings: ActivitySettings;
  onChange: (change: Partial<ActivitySettings>) => void;
}>) {
  const series = measurableSeries(simulation);
  const controls = parameterControls(simulation);
  const end = simulationEnd(simulation);
  const problem = (text: string) => <span className="err" role="alert"><StudioIcon name="alert" />{text}</span>;

  if (activityType === "MEASUREMENT") return <div className="composer-config">
    <p className="eyebrow">Phép đo</p>
    <div className="form-row">
      <label className="field"><span>Đại lượng cần đo</span>
        <select id="measurement-series" className="input" value={settings.targetSeriesSource} disabled={series.length === 0} onChange={event => onChange({ targetSeriesSource: event.target.value })}>
          <option value="">Chọn đại lượng</option>{series.map(item => <option key={item.source} value={item.source}>{item.label}{item.unit ? ` (${item.unit})` : ""}</option>)}</select></label>
      <label className="field"><span>Tại thời điểm (giây)</span>
        <DecimalInput id="measurement-time" className="input" min={0} max={end} value={settings.sampleTime} onValueChange={value => onChange({ sampleTime: value })}
          aria-invalid={settings.sampleTime.trim() !== "" && !(Number(settings.sampleTime) >= 0 && Number(settings.sampleTime) <= end)} />
        {simulation && <span className="hint">Từ 0 đến {viNumber(end, 6)} s</span>}</label>
      <label className="field"><span>Sai số chấp nhận</span>
        <DecimalInput id="measurement-tolerance" className="input" min={0} value={settings.measurementTolerance} onValueChange={value => onChange({ measurementTolerance: value })} />
        <span className="hint">Cùng đơn vị với đại lượng đo.</span></label>
    </div>
    {series.length === 0 && !loading && problem("Mô phỏng này không có đại lượng nào để đo. Hãy chọn hình thức khác.")}
    <span className="hint">Giá trị đúng được lấy từ chính mô phỏng và hiện bên cạnh khi thầy cô chấm; học sinh không nhìn thấy.</span>
  </div>;

  if (activityType === "PARAMETER_INVESTIGATION") return <div className="composer-config">
    <p className="eyebrow">Khảo sát</p>
    <div className="form-row">
      <label className="field"><span>Tham số học sinh thay đổi</span>
        <select id="investigation-parameter" className="input" value={settings.investigationParameter} disabled={controls.length === 0} onChange={event => onChange({ investigationParameter: event.target.value })}>
          <option value="">Chọn tham số</option>{controls.map(item => <option key={item.key} value={item.key}>{item.label}{item.unit ? ` (${item.unit})` : ""}</option>)}</select></label>
      <label className="field"><span>Đại lượng cần quan sát</span>
        <select id="investigation-outcome" className="input" value={settings.investigationOutcome} disabled={series.length === 0} onChange={event => onChange({ investigationOutcome: event.target.value })}>
          <option value="">Chọn đại lượng</option>{series.map(item => <option key={item.source} value={item.source}>{item.label}</option>)}</select></label>
    </div>
    {controls.length === 0 && !loading && problem("Mô phỏng này không có tham số nào để thay đổi. Hãy chọn hình thức khác.")}
    {series.length === 0 && !loading && problem("Mô phỏng này không có đại lượng nào để quan sát. Hãy chọn mô phỏng hoặc hình thức khác.")}
    <span className="hint">Học sinh được thử nhiều giá trị trong giới hạn của mô phỏng rồi giải thích quy luật.</span>
  </div>;

  return null;
}
