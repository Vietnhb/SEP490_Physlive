import { useEffect, useMemo, useState } from "react";
import type { AssignmentQuestions, PersonalizationRequest, PersonalTemplate, StudentOption } from "../../../shared/types/physlive";
import { previewPersonalization } from "../api/assignmentApi";
import { apiMessage } from "../../../shared/lib/apiError";
import { StudioIcon } from "./StudioIcon";
import { clean, defaultRange, drawVersions, gradingProblem, mysteryWindow, sharedVersions, viNumber, type BoundedParameter } from "../model/personalVersions";
import { PersonalIcon } from "./PersonalIcon";

type Props = Readonly<{
  libraryItemId: string;
  activity: "MEASUREMENT" | "PARAMETER_INVESTIGATION";
  parameters: BoundedParameter[];
  focusKey: string;
  outcomeLabel: string;
  answerUnit: string;
  questions: AssignmentQuestions;
  students: StudentOption[];
  value: PersonalizationRequest | null;
  onChange: (value: PersonalizationRequest | null) => void;
}>;

const MAX_VARIED = 3;

/**
 * A percentage typed the Vietnamese way or the English way: "2,5" and "2.5" are both two and a half (a number field
 * would silently drop the comma and read 25). What cannot be read stays as typed and counts as not entered.
 */
function PercentInput({ label, value, onChange }: Readonly<{ label: string; value: number | undefined; onChange: (value: number | undefined) => void }>) {
  const [text, setText] = useState(value === undefined ? "" : String(value).replace(".", ","));
  const read = (raw: string) => {
    const cleaned = raw.trim().replace(",", ".");
    if (!/^\d+(\.\d+)?$/.test(cleaned)) return undefined;
    return Number(cleaned);
  };
  return <input className="input" type="text" inputMode="decimal" autoComplete="off" aria-label={label} value={text}
    aria-invalid={text.trim() !== "" && read(text) === undefined}
    onChange={event => { setText(event.target.value); onChange(read(event.target.value)); }} />;
}

/**
 * "Mỗi học sinh một đề" in the composer: the teacher picks which parameters change from student to student and
 * their ranges, draws a version for everyone, can change any number by hand, and solves every answer on the server
 * before sending. An investigation also hides a mystery value of the parameter under study for each student.
 */
export default function PersonalVersionsEditor({ libraryItemId, activity, parameters, focusKey, outcomeLabel, answerUnit, questions, students, value, onChange }: Props) {
  const investigation = activity === "PARAMETER_INVESTIGATION";
  const focus = parameters.find(parameter => parameter.name === focusKey);
  const choosable = parameters.filter(parameter => parameter.name !== focusKey);
  const studentIds = useMemo(() => students.map(student => student.id).sort((a, b) => a - b), [students]);
  const [answers, setAnswers] = useState<{ key: string; template: PersonalTemplate } | null>(null);
  const [checking, setChecking] = useState(false);
  const [error, setError] = useState("");
  const draftKey = JSON.stringify(value);
  const solved = answers?.key === draftKey ? answers.template : null;

  // students joining or leaving the assignment get or lose their version; the others keep theirs
  useEffect(() => {
    if (!value) return;
    const ids = new Set(studentIds.map(String));
    const current = Object.keys(value.students);
    if (current.length === ids.size && current.every(id => ids.has(id))) return;
    const kept = Object.fromEntries(Object.entries(value.students).filter(([id]) => ids.has(id)));
    onChange({ ...value, students: drawVersions(studentIds, value, focus?.start, kept) });
  }, [studentIds, value, onChange, focus?.start]);

  const enable = () => {
    const first = choosable[0];
    const draft: PersonalizationRequest = {
      varied: investigation || !first ? [] : [{ name: first.name, ...defaultRange(first, 1.5, studentIds.length) }],
      challenge: investigation && focus ? defaultRange(focus, 2.5, studentIds.length) : undefined,
      grading: {},
      students: {},
    };
    onChange({ ...draft, students: drawVersions(studentIds, draft, focus?.start) });
  };

  if (!value) return <div className="composer-config personal-off">
    <p className="eyebrow">Mỗi học sinh một đề</p>
    <div className="personal-pitch">
      <span className="personal-dice" aria-hidden="true"><PersonalIcon name="dice" size={30} /></span>
      <span><b>Chống chép đáp số, mỗi em một bộ số riêng</b>
        <small>{investigation
          ? "Mỗi em khảo sát với bối cảnh khác nhau và nhận một “giá trị bí ẩn” bị khoá trong mô phỏng — phải tìm ra quy luật mới đoán được kết quả."
          : "Mỗi em nhận thông số khác nhau, mô phỏng chạy đúng số của em và đáp án được tính sẵn cho từng em."}</small></span>
      <button type="button" className="btn btn-sm btn-primary" disabled={students.length === 0 || (investigation ? !focus : choosable.length === 0)} onClick={enable}>Bật đề riêng</button>
    </div>
    {students.length === 0 && <span className="hint">Chọn học sinh nhận bài trước.</span>}
    {!investigation && choosable.length === 0 && <span className="hint">Mô phỏng này không có thanh trượt thông số nên chưa tạo được đề riêng.</span>}
    {investigation && !focus && <span className="hint">Chọn tham số khảo sát ở bước 1 trước (mô phỏng cần có thanh trượt).</span>}
  </div>;

  const update = (next: PersonalizationRequest) => { setError(""); onChange(next); };
  const setGrading = (field: "tolerancePercent" | "nearPercent", number: number | undefined) =>
    update({ ...value, grading: { ...value.grading, [field]: number } });
  const gradingError = gradingProblem(value.grading);
  const redrawAll = (draft = value) => update({ ...draft, students: drawVersions(studentIds, draft, focus?.start) });
  const toggleVaried = (parameter: BoundedParameter) => {
    const on = value.varied.some(item => item.name === parameter.name);
    const varied = on ? value.varied.filter(item => item.name !== parameter.name) : [...value.varied, { name: parameter.name, ...defaultRange(parameter, 1.5, studentIds.length) }];
    redrawAll({ ...value, varied });
  };
  const setRange = (name: string, field: "min" | "max" | "step", raw: string) => {
    const number = Number(raw);
    if (!raw.trim() || !Number.isFinite(number)) return;
    if (name === focusKey && value.challenge) update({ ...value, challenge: { ...value.challenge, [field]: number } });
    else update({ ...value, varied: value.varied.map(item => item.name === name ? { ...item, [field]: number } : item) });
  };
  /** Applies a hand-typed value; false (and the reason shown) when it cannot be used. */
  const setCell = (studentId: number, name: string | null, raw: string) => {
    const number = Number(raw);
    if (!raw.trim() || !Number.isFinite(number)) return false;
    const parameter = name === null ? focus : parameters.find(item => item.name === name);
    if (parameter && (number < parameter.min || number > parameter.max)) {
      setError(`“${parameter.label}” = ${viNumber(number)} nằm ngoài giới hạn của mô phỏng (${viNumber(parameter.min)}–${viNumber(parameter.max)}); giữ giá trị cũ.`);
      return false;
    }
    if (name === null && focus && Math.abs(number - focus.start) < mysteryWindow(value.challenge ?? focus)) {
      setError(`Giá trị bí ẩn ${viNumber(number)} quá gần giá trị ban đầu của mô phỏng (${viNumber(focus.start)}), học sinh sẽ thấy ngay đáp án; giữ giá trị cũ.`);
      return false;
    }
    const entry = value.students[String(studentId)];
    update({ ...value, students: { ...value.students, [studentId]: name === null ? { ...entry, challenge: number } : { ...entry, values: { ...entry.values, [name]: number } } } });
    return true;
  };
  const reroll = (studentId: number) => {
    const others = Object.fromEntries(Object.entries(value.students).filter(([id]) => id !== String(studentId)));
    update({ ...value, students: drawVersions(studentIds, value, focus?.start, others) });
  };
  const check = async () => {
    setChecking(true); setError("");
    try {
      const template = await previewPersonalization({ libraryItemId, questions, studentIds, personalization: value });
      setAnswers({ key: draftKey, template });
    } catch (cause) { setError(apiMessage(cause, "Chưa tính được đáp án cho các đề. Hãy kiểm tra lại khoảng giá trị.")); }
    finally { setChecking(false); }
  };

  let checkLabel = solved ? "✓ Đã tính đáp án" : "Tính & kiểm tra đáp án";
  if (checking) checkLabel = `Đang giải ${studentIds.length} đề…`;
  const byName = new Map(parameters.map(parameter => [parameter.name, parameter]));
  const repeats = sharedVersions(value.students);
  const solvedAnswers = solved ? Object.values(solved.students).map(entry => entry.expected).filter((item): item is number => typeof item === "number") : [];
  const lowest = solvedAnswers.length ? Math.min(...solvedAnswers) : undefined;
  const highest = solvedAnswers.length ? Math.max(...solvedAnswers) : undefined;
  const nameOf = (id: number) => students.find(student => student.id === id)?.fullName ?? "Học sinh #" + id;
  const rangeRow = (parameter: BoundedParameter, range: { min: number; max: number; step: number }, mystery = false) =>
    <div key={parameter.name} className={"personal-range" + (mystery ? " is-mystery" : "")}>
      <b>{mystery && <><PersonalIcon name="mystery" size={18} />Giá trị bí ẩn · </>}{parameter.label}{parameter.unit ? ` (${parameter.unit})` : ""}</b>
      <label>Từ<input className="input" type="number" step="any" min={parameter.min} max={parameter.max} defaultValue={range.min} onBlur={event => setRange(parameter.name, "min", event.target.value)} /></label>
      <label>đến<input className="input" type="number" step="any" min={parameter.min} max={parameter.max} defaultValue={range.max} onBlur={event => setRange(parameter.name, "max", event.target.value)} /></label>
      <label>bước<input className="input" type="number" step="any" min={0} defaultValue={range.step} onBlur={event => setRange(parameter.name, "step", event.target.value)} /></label>
      <small className="hint">Giới hạn mô phỏng {viNumber(parameter.min)}–{viNumber(parameter.max)}{mystery ? ` · vùng khoá ±${viNumber(mysteryWindow(range), 3)} quanh giá trị bí ẩn` : ""}</small>
    </div>;

  return <div className="composer-config personal-on">
    <div className="personal-head">
      <p className="eyebrow">Mỗi học sinh một đề · {studentIds.length} đề</p>
      <button type="button" className="btn btn-sm btn-ghost" onClick={() => onChange(null)}>Tắt đề riêng</button>
    </div>

    {investigation && !questions.investigation?.outcomeSource && <span className="err" role="alert"><StudioIcon name="alert" />Đề riêng cần “Đại lượng cần quan sát” ở bước 1 để biết em phải đoán đại lượng nào.</span>}
    {investigation && focus && value.challenge && <>
      <p className="hint" style={{ margin: 0 }}>Mỗi em được giao một giá trị bí ẩn của <b>{focus.label}</b>. Mô phỏng khoá vùng quanh giá trị đó; em phải dùng các lần thử khác để suy ra <b>{outcomeLabel || "đại lượng quan sát"}</b> tại giá trị bí ẩn.</p>
      {rangeRow(focus, value.challenge, true)}
    </>}

    <fieldset className="personal-grading">
      <legend>Chấm đáp số <span className="hint">thầy cô tự đặt</span></legend>
      <label>Đúng khi lệch không quá<span><PercentInput label="Sai số chấp nhận (%)" value={value.grading?.tolerancePercent} onChange={number => setGrading("tolerancePercent", number)} /> %</span></label>
      <label>Gần đúng khi lệch không quá<span><PercentInput label="Mức gần đúng (%)" value={value.grading?.nearPercent} onChange={number => setGrading("nearPercent", number)} /> %</span></label>
      <small className="hint">Lệch tính theo đáp án riêng của từng em. “Gần đúng” chỉ là gợi ý để thầy cô xem lại khi chấm, không tự cho điểm; đặt bằng sai số chấp nhận nếu không cần mức này.{investigation ? " Học sinh thấy sai số chấp nhận trên phiếu đề." : ""}</small>
      {gradingError && <span className="err" role="alert"><StudioIcon name="alert" />{gradingError}</span>}
    </fieldset>

    <div className="field">
      <span>{investigation ? "Bối cảnh khác nhau cho từng em (không bắt buộc)" : "Thông số đổi theo từng em"} <span className="hint">tối đa {MAX_VARIED}</span></span>
      <div className="personal-chips">{choosable.map(parameter => {
        const on = value.varied.some(item => item.name === parameter.name);
        return <button key={parameter.name} type="button" className={"chip" + (on ? " on" : "")} aria-pressed={on} disabled={!on && value.varied.length >= MAX_VARIED} onClick={() => toggleVaried(parameter)}>
          {on ? "✓ " : "+ "}{parameter.label}{parameter.unit ? ` (${parameter.unit})` : ""}</button>;
      })}</div>
    </div>
    {value.varied.map(range => { const parameter = byName.get(range.name); return parameter ? rangeRow(parameter, range) : null; })}

    <div className="personal-actions">
      <button type="button" className="btn btn-sm" onClick={() => redrawAll()}><PersonalIcon name="dice" size={18} />Bốc thăm lại cả lớp</button>
      <button type="button" className="btn btn-sm btn-primary" disabled={checking || Boolean(gradingError) || (!investigation && value.varied.length === 0)} onClick={() => void check()}>
        {checkLabel}</button>
      <span className="hint personal-stats" aria-live="polite">{repeats > 0 ? `${repeats} em đang trùng đề — bấm nút xúc xắc ở dòng đó để đổi.` : "Không em nào trùng đề."}
        {solved && lowest !== undefined && ` Đáp án từ ${viNumber(lowest)} đến ${viNumber(highest)}${answerUnit ? " " + answerUnit : ""}.`}</span>
    </div>
    {error && <span className="err" role="alert"><StudioIcon name="alert" />{error}</span>}

    <div className="table-scroll personal-table">
      <table className="table">
        <thead><tr><th scope="col">Đề</th><th scope="col">Học sinh</th>
          {value.varied.map(range => <th key={range.name} scope="col">{byName.get(range.name)?.label}{byName.get(range.name)?.unit ? ` (${byName.get(range.name)?.unit})` : ""}</th>)}
          {investigation && focus && <th scope="col"><PersonalIcon name="mystery" size={16} /> {focus.label}{focus.unit ? ` (${focus.unit})` : ""}</th>}
          <th scope="col">Đáp án{answerUnit ? ` (${answerUnit})` : ""}</th><th scope="col"><span className="sr">Bốc lại</span></th></tr></thead>
        <tbody>{studentIds.map((id, index) => {
          const entry = value.students[String(id)];
          if (!entry) return null;
          const expected = solved?.students[String(id)]?.expected;
          return <tr key={id}>
            <td className="num"><span className="personal-code">#{String(index + 1).padStart(2, "0")}</span></td>
            <th scope="row" style={{ fontWeight: 500 }}>{nameOf(id)}</th>
            {value.varied.map(range => <td key={range.name}><input className="input personal-cell" type="number" step="any" aria-label={`${byName.get(range.name)?.label} của ${nameOf(id)}`}
              key={String(entry.values[range.name])} defaultValue={clean(entry.values[range.name])} onBlur={event => { if (!setCell(id, range.name, event.target.value)) event.target.value = String(clean(entry.values[range.name])); }} /></td>)}
            {investigation && focus && <td><input className="input personal-cell is-mystery" type="number" step="any" aria-label={`Giá trị bí ẩn của ${nameOf(id)}`}
              key={String(entry.challenge)} defaultValue={entry.challenge} onBlur={event => { if (!setCell(id, null, event.target.value)) event.target.value = String(entry.challenge); }} /></td>}
            <td className="num">{solved ? <b>{viNumber(expected)}</b> : <span className="muted">—</span>}</td>
            <td><button type="button" className="btn btn-sm btn-ghost" aria-label={`Bốc lại đề cho ${nameOf(id)}`} title="Bốc lại đề này" onClick={() => reroll(id)}><PersonalIcon name="dice" size={18} /></button></td>
          </tr>;
        })}</tbody>
      </table>
    </div>
    <span className="hint">Học sinh chỉ thấy số của mình, không thấy đáp án. Đáp án được giải lại trên máy chủ khi giao bài và hiện bên cạnh khi thầy cô chấm.</span>
  </div>;
}
