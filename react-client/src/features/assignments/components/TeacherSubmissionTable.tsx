import StudentProfileDialog from "./StudentProfileDialog";
import profileStyles from "./StudentAvatar.module.css";
import StudentAvatar from "./StudentAvatar";
import { useMemo, useRef, useState, type FormEvent } from "react";
import { Dialog, Tabs } from "radix-ui";
import type { AssignmentSubmission } from "../../../shared/types/physlive";
import type { SubmissionTableProps } from "../model/teacherSubmissionTypes";
import { formatDateTime, predictionDetails } from "../model/teacherSubmissionUtils";
import GradeHistory from "./GradeHistory";
import { useStudioPortal } from "./useStudioPortal";
import { apiMessage } from "../../../shared/lib/apiError";
import { NoticeToast } from "../../../shared/ui/NoticeToast";
import { answerVerdict, teacherTemplate, viNumber } from "../model/personalVersions";
import { prettyUnit, taskName } from "../../simulation/model/sceneModel";
import { DecimalInput } from "../../../shared/ui/DecimalInput";
import { gradeText } from "../../../shared/lib/decimal";

/** The student's own version and how close their number came, for an assignment with one version per student. */
function versionVerdict(submission: AssignmentSubmission | undefined, measurementTolerance: number | undefined) {
  const version = submission?.personal;
  if (!version) return null;
  const answer = predictionDetails(submission?.predictions).estimatedValue;
  let tolerance: { absolute?: number; percent?: number; nearPercent?: number; reference?: number } = { absolute: measurementTolerance };
  if (version.grading) tolerance = { percent: version.grading.tolerancePercent, nearPercent: version.grading.nearPercent, reference: version.grading.reference };
  else if (version.challenge) tolerance = { percent: version.challenge.tolerancePercent };
  const verdict = answerVerdict(answer, version.expected, tolerance);
  return { version, answer, verdict, code: "#" + String(version.code).padStart(2, "0") };
}

const capitalised = (text: string) => text.charAt(0).toLocaleUpperCase("vi") + text.slice(1);

const verdictMark = (verdict: NonNullable<ReturnType<typeof answerVerdict>>) => {
  if (verdict.allowed) return "✓";
  return verdict.near ? "≈" : "✗";
};

const verdictTone = (verdict: NonNullable<ReturnType<typeof answerVerdict>>) => {
  if (verdict.allowed) return "b-success";
  return verdict.near ? "b-warn" : "b-danger";
};

type MeasurementCriteria = { expectedValue?: number; tolerance?: number; unit?: string } | null | undefined;
type Investigation = { parameterKey: string; parameterLabel: string; outcomeSource?: string; outcomeLabel?: string } | null | undefined;

function gradingLabel(submission: AssignmentSubmission) {
  if (submission.gradingStatus === "MISSED_DEADLINE") return "Quá hạn · Không nộp";
  if (submission.gradingStatus === "RETURNED") return "Cần làm lại";
  if (!submission.completedAt) return "Đang làm";
  if (submission.gradingStatus === "TEACHER_CONFIRMED") return "Đã chấm";
  if (submission.gradingStatus === "AI_GRADED") return "Điểm tạm";
  return "Chờ chấm";
}

/** What the row's button does for this teacher: grade, change the grade, or only look. */
function actionLabel(canManage: boolean, completed: boolean, submission: AssignmentSubmission) {
  if (!canManage || !completed) return "Xem bài";
  return submission.gradingStatus === "TEACHER_CONFIRMED" ? "Sửa điểm" : "Chấm bài";
}

/** The simulation's own value for a measurement, kept as the teacher's reference (there is no automatic score). */
function referenceText(criteria: MeasurementCriteria) {
  if (typeof criteria?.expectedValue !== "number") return "";
  const unit = criteria.unit ? " " + prettyUnit(criteria.unit) : "";
  const tolerance = typeof criteria.tolerance === "number" ? " (sai số cho phép ±" + viNumber(criteria.tolerance, 6) + ")" : "";
  return `${viNumber(criteria.expectedValue, 6)}${unit}${tolerance}`;
}

/** The student's answer as the canvas table shows it: a reason when there is none, otherwise the answer cut to fit. */
function answerSummary(submission: AssignmentSubmission | undefined, missed: boolean, text: string) {
  if (missed) return "Không nộp trước hạn";
  if (!submission) return "Chưa bắt đầu";
  if (text.length > 90) return text.slice(0, 90) + "…";
  return text || "—";
}

/** Status dot colour of the classic table. */
function classicTone(submission: AssignmentSubmission | undefined, missed: boolean, completed: boolean) {
  if (!submission) return "waiting";
  if (missed) return "pending";
  if (!completed) return "progress";
  return submission.gradingStatus === "TEACHER_CONFIRMED" ? "submitted" : "pending";
}

/** The grade line the teacher sees when the submission cannot be graded here. */
function resultText(submission: AssignmentSubmission, maxScore: number) {
  if (!submission.completedAt) return "Học sinh chưa nộp bài nên chưa thể chấm điểm.";
  return submission.score == null ? "Chưa có điểm." : `Điểm: ${gradeText(submission.score)}/${gradeText(submission.maxScore ?? maxScore)}`;
}

const submittedLate = (submission: AssignmentSubmission | undefined, dueAt: string | undefined) =>
  Boolean(submission?.completedAt && dueAt && new Date(submission.completedAt).getTime() > new Date(dueAt).getTime());

type RowProps = Readonly<{
  studentId: number;
  studentName: string;
  submission?: AssignmentSubmission;
  dueAt?: string;
  hasProfile: boolean;
  canManage: boolean;
  maxScore: number;
  /** The measurement's absolute tolerance, for judging each student's own answer. */
  measurementTolerance?: number;
  /** The student's version number when each student has their own, shown before they start too. */
  versionCode?: number;
  avatarUrl?: string | null;
  onProfile: (studentId: number) => void;
  onOpen: (submission: AssignmentSubmission, view?: string) => void;
}>;

/** One student in the canvas (studio) table. */
function CanvasRow({ studentId, studentName, submission, dueAt, hasProfile, canManage, maxScore, measurementTolerance, versionCode, onProfile, onOpen }: RowProps) {
  const details = predictionDetails(submission?.predictions);
  const text = (details.conclusion || details.answer).replaceAll(/\s+/g, " ").trim();
  const completed = Boolean(submission?.completedAt);
  const missed = submission?.gradingStatus === "MISSED_DEADLINE";
  const late = submittedLate(submission, dueAt);
  const grade = canManage && completed && submission?.gradingStatus !== "TEACHER_CONFIRMED";
  const own = versionVerdict(submission, measurementTolerance);
  return <tr>
    <th scope="row" style={{ whiteSpace: "normal", minWidth: 140, lineHeight: 1.35 }}><button type="button" className="link" style={{ font: "inherit", fontWeight: 500, color: "var(--text)", background: "none", border: 0, padding: 0, textAlign: "left", cursor: hasProfile ? "pointer" : "default" }} disabled={!hasProfile} aria-label={"Xem hồ sơ " + studentName} onClick={() => onProfile(studentId)}>{studentName}</button>{(own || versionCode !== undefined) && <span className="badge" style={{ marginLeft: 6 }} title="Đề riêng của học sinh">{own?.code ?? "#" + String(versionCode).padStart(2, "0")}</span>}</th>
    <td className={text && !missed ? "" : "muted"} style={{ minWidth: 160, maxWidth: 260, whiteSpace: "normal", lineHeight: 1.45, paddingTop: 10, paddingBottom: 10 }}>{own?.verdict && completed && <span className={"badge " + verdictTone(own.verdict)} style={{ marginRight: 6 }} title={`${own.verdict.label} · đáp số ${viNumber(own.answer, 6)} · đáp án ${viNumber(own.version.expected, 6)} · lệch ${viNumber(own.verdict.relative, 3)}%\n${own.verdict.rule}`}>{verdictMark(own.verdict)} {viNumber(own.answer)}</span>}{answerSummary(submission, missed, text)}</td>
    <td className="muted" style={{ whiteSpace: "normal", minWidth: 92, lineHeight: 1.4 }}>{submission?.completedAt ? <>{formatDateTime(submission.completedAt)}{late && <><br /><span className="badge b-warn">Nộp muộn</span></>}</> : "—"}</td>
    <td><span className={"badge " + canvasTone(submission)}>{submission ? gradingLabel(submission) : "Chưa bắt đầu"}</span>{(completed || missed) && submission?.score != null && <b style={{ marginLeft: 8, fontWeight: 500 }}>{gradeText(submission.score)}/{gradeText(submission.maxScore ?? maxScore)}</b>}</td>
    <td className="num">{submission && !missed ? <span className="actions" style={{ justifyContent: "flex-end", gap: 6 }}>
      <button type="button" className={"btn btn-sm" + (grade ? " btn-primary" : "")} aria-haspopup="dialog" onClick={() => onOpen(submission)}>{actionLabel(canManage, completed, submission)}</button>
    </span> : <span className="muted">—</span>}</td>
  </tr>;
}

/** The student's answer in the classic table: a reason when there is none, otherwise its first lines. */
function ClassicAnswer({ submission, missed, label, preview }: Readonly<{ submission?: AssignmentSubmission; missed: boolean; label: string; preview: string }>) {
  if (missed) return "Không nộp trước hạn";
  if (!submission) return "Chưa bắt đầu";
  return <div className="lab-answer-preview"><small>{label}</small><p>{preview}</p></div>;
}

/** One student in the classic table. */
function ClassicRow({ studentId, studentName, submission, dueAt, hasProfile, canManage, maxScore, avatarUrl, onProfile, onOpen }: RowProps) {
  const details = predictionDetails(submission?.predictions);
  const text = (details.conclusion || details.answer).replaceAll(/\s+/g, " ").trim();
  const preview = text.length > 160 ? text.slice(0, 160) + "…" : text;
  const completed = Boolean(submission?.completedAt);
  const missed = submission?.gradingStatus === "MISSED_DEADLINE";
  const tone = classicTone(submission, missed, completed);
  return <tr>
    <td data-label="Học sinh"><button type="button" className={"lab-student-cell " + profileStyles.profileButton} disabled={!hasProfile} aria-label={"Xem hồ sơ " + studentName} onClick={()=>onProfile(studentId)}><StudentAvatar src={avatarUrl} /><span><strong title={studentName}>{studentName}</strong></span></button></td>
    <td data-label="Kết luận" className={submission ? "" : "lab-muted-cell"}><ClassicAnswer submission={submission} missed={missed} label={details.conclusion ? "Kết luận" : "Dự đoán"} preview={preview} /></td>
    <td data-label="Nộp lúc">{submission?.completedAt ? <><time dateTime={submission.completedAt}>{formatDateTime(submission.completedAt)}</time>{submittedLate(submission, dueAt) && <small className="lab-late-badge">Nộp muộn</small>}</> : "—"}</td>
    <td data-label="Trạng thái"><div className="lab-grade-status"><span className={`lab-status ${tone}`}><span className="lab-status-dot" aria-hidden="true" />{submission ? gradingLabel(submission) : "Chưa bắt đầu"}</span>{(completed || missed) && submission?.score != null && <strong>{gradeText(submission.score)}/{gradeText(submission.maxScore ?? maxScore)}</strong>}</div></td>
    <td data-label="Thao tác" className="lab-grade-action">{submission && !missed ? <div className="lab-row-actions">
      <button type="button" className="lab-grade-button" aria-haspopup="dialog" onClick={() => onOpen(submission)}>{actionLabel(canManage, completed, submission)}</button>
      <button type="button" className="lab-history-button" aria-label="Lịch sử điểm" aria-haspopup="dialog" onClick={() => onOpen(submission, "history")}>Lịch sử</button>
    </div> : <span className="lab-muted-cell">—</span>}</td>
  </tr>;
}

/** Everything the student handed in, as the grading dialog shows it. */
function SubmittedWork({ submission, details, reference, criteria, measurement, parameterInvestigation, freeExploration, investigation, measurementTolerance }: Readonly<{ submission: AssignmentSubmission; details: ReturnType<typeof predictionDetails>; reference: string; criteria: MeasurementCriteria; measurement: boolean; parameterInvestigation: boolean; freeExploration: boolean; investigation: Investigation; measurementTolerance?: number }>) {
  const own = versionVerdict(submission, measurementTolerance);
  const measured = details.estimatedValue;
  const expected = criteria?.expectedValue;
  const difference = typeof measured === "number" && typeof expected === "number" ? Math.abs(measured - expected) : undefined;
  const withinTolerance = difference !== undefined && typeof criteria?.tolerance === "number"
    ? difference <= criteria.tolerance + Number.EPSILON
    : undefined;
  const unit = criteria?.unit ? " " + prettyUnit(criteria.unit) : "";
  return <section className="grade-answer" aria-label="Nội dung bài làm đầy đủ">
    <span style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}><span className={"badge " + canvasTone(submission)}>{gradingLabel(submission)}</span>
      <small className="muted">{submission.completedAt ? "Nộp lúc " + formatDateTime(submission.completedAt) : "Học sinh chưa nộp bài"}</small></span>
    <dl className="grade-facts">
      {!measurement && !parameterInvestigation && !freeExploration && <div><dt>Dự đoán / câu trả lời ban đầu</dt><dd>{details.answer || "—"}</dd></div>}
      {own && <div><dt>Đề riêng {own.code}</dt><dd>{[...own.version.varied.map(range => `${capitalised(range.label)} = ${viNumber(own.version.values[range.name], 6)} ${prettyUnit(range.unit)}`.trim()),
        ...(own.version.challenge ? [`Bí ẩn: ${own.version.challenge.label.charAt(0).toLocaleLowerCase("vi") + own.version.challenge.label.slice(1)} = ${viNumber(own.version.challenge.value, 6)} ${prettyUnit(own.version.challenge.unit)}`.trim()] : [])].join(" · ")}</dd></div>}
      {details.estimatedValue !== undefined && <div><dt>{own?.version.challenge ? "Đáp số bí ẩn của học sinh" : "Kết quả học sinh đo"}</dt><dd>{viNumber(details.estimatedValue, 6)}{own ? "" : unit}</dd></div>}
      {own ? <div><dt>Đáp án của đề này (từ mô phỏng)</dt><dd>{viNumber(own.version.expected, 6)}{own.verdict && <span className={"badge " + verdictTone(own.verdict)} style={{ marginLeft: 8 }}>{own.verdict.label} · lệch {viNumber(own.verdict.relative, 3)}%</span>}{own.verdict && <small className="muted" style={{ display: "block", marginTop: 4 }}>{own.verdict.rule}</small>}</dd></div>
        : reference && <div><dt>Giá trị tham khảo từ mô phỏng</dt><dd>{reference}</dd></div>}
      {!own && measurement && difference !== undefined && <div><dt>Độ sai lệch</dt><dd>{viNumber(difference, 6)}{unit} {withinTolerance === true && <span className="badge b-success">Trong sai số cho phép</span>}{withinTolerance === false && <span className="badge b-danger">Vượt sai số cho phép</span>}</dd></div>}
      {!measurement && !parameterInvestigation && !freeExploration && <div><dt>Lập luận</dt><dd className={details.reasoning ? "" : "muted"}>{details.reasoning || "Chưa có lập luận."}</dd></div>}
      {parameterInvestigation && <div><dt>Tham số khảo sát</dt><dd>{investigation?.parameterLabel || "Tham số mô phỏng"}</dd></div>}
      {parameterInvestigation && <div><dt>Đại lượng quan sát</dt><dd>{investigation?.outcomeLabel ? taskName(investigation.outcomeLabel) : "Kết quả mô phỏng"}</dd></div>}
      {parameterInvestigation && details.investigationTrials.length > 0 && <div><dt>Kết quả các lần thử</dt><dd><div className="table-scroll"><table className="table"><thead><tr><th scope="col">Lần</th><th scope="col">{investigation?.parameterLabel || "Tham số"}</th><th scope="col">{investigation?.outcomeLabel ? taskName(investigation.outcomeLabel) : "Kết quả"}</th></tr></thead><tbody>{details.investigationTrials.map((trial, index) => <tr key={`${trial.parameterValue}-${index}`}><td>{index + 1}</td><td>{viNumber(trial.parameterValue, 6)} {prettyUnit(trial.parameterUnit ?? "")}</td><td>{viNumber(trial.outcomeValue, 6)} {prettyUnit(trial.outcomeUnit ?? "")}</td></tr>)}</tbody></table></div></dd></div>}
      {parameterInvestigation && details.investigationTrials.length === 0 && <div><dt>Kết quả các lần thử</dt><dd className="muted">Học sinh không ghi lần thử nào.</dd></div>}
      {freeExploration && details.explorationTrials.length > 0 && <div><dt>Nhật ký khám phá</dt><dd className="grade-exploration-trials">
        {details.explorationTrials.map((trial, index) => <details key={trial.settings.map(item => `${item.key}=${item.value}`).join("|")} className="grade-exploration-trial">
          <summary>
            <strong>Lần {index + 1}</strong>
            <span>{trial.settings.length} tham số · {trial.observations.length} kết quả</span>
          </summary>
          <div className="grade-exploration-detail">
            <section>
              <h4>Cấu hình tham số</h4>
              <dl>{trial.settings.map(item => <div key={item.key}><dt>{item.label}</dt><dd>{viNumber(item.value, 6)} {prettyUnit(item.unit ?? "")}</dd></div>)}</dl>
            </section>
            <section>
              <h4>Kết quả quan sát</h4>
              {trial.observations.length > 0
                ? <dl>{trial.observations.map(item => <div key={item.key}><dt>{item.label}</dt><dd>{viNumber(item.value, 6)} {prettyUnit(item.unit ?? "")}</dd></div>)}</dl>
                : <p className="muted">Không có đại lượng đọc được.</p>}
            </section>
          </div>
        </details>)}
      </dd></div>}
      {freeExploration && details.explorationTrials.length === 0 && <div><dt>Nhật ký khám phá</dt><dd className="muted">Học sinh không ghi lần thử nào.</dd></div>}
      <div><dt>Kết luận</dt><dd className={details.conclusion ? "" : "muted"}>{details.conclusion || "Chưa có kết luận."}</dd></div>
    </dl>
  </section>;
}

/** The grading form's buttons: save the grade, or hand the work back after a confirmation. */
function GradeActions({ confirming, busy, studentName, canReturn, onAsk, onCancel, onConfirm }: Readonly<{
  confirming: boolean; busy: boolean; studentName: string; canReturn: boolean; onAsk: () => void; onCancel: () => void; onConfirm: () => void;
}>) {
  if (confirming) return <fieldset className="grade-confirm" data-ui="group" aria-label="Xác nhận trả bài"><p>Trả bài cho {studentName} làm lại? Điểm và nhận xét trước đó được lưu trong lịch sử; học sinh sẽ cần nộp lại.</p>
    <span className="actions" style={{ gap: 8, justifyContent: "flex-end" }}><button type="button" className="btn btn-sm btn-ghost" disabled={busy} onClick={onCancel}>Hủy</button><button type="button" className="btn btn-sm btn-danger" disabled={busy} onClick={onConfirm}>Xác nhận trả bài</button></span></fieldset>;
  return <div className="actions" style={{ gap: 8, justifyContent: "space-between" }}>{canReturn ? <button type="button" className="btn btn-ghost" disabled={busy} onClick={onAsk}>Trả bài làm lại</button> : <span />}
    <button type="submit" className="btn btn-primary" disabled={busy}>{busy ? "Đang lưu…" : "Xác nhận điểm"}</button></div>;
}

/** The grade and comment, read-only, when this teacher cannot grade the submission. */
function GradeResult({ submission, maxScore }: Readonly<{ submission: AssignmentSubmission; maxScore: number }>) {
  return <section className="grade-form" aria-label="Kết quả chấm"><b style={{ fontWeight: 600 }}>Kết quả chấm</b>
    <p style={{ margin: 0 }}>{resultText(submission, maxScore)}</p>
    {submission.gradedByName && <small className="muted">Người chấm: {submission.gradedByName}</small>}<p className="prose" style={{ margin: 0 }}>{submission.feedback || "Chưa có nhận xét."}</p></section>;
}

/** Status badge tone of the design canvas. */
function canvasTone(submission?: AssignmentSubmission) {
  if (!submission) return "";
  if (submission.gradingStatus === "MISSED_DEADLINE") return "b-danger";
  if (!submission.completedAt) return "b-info";
  if (submission.gradingStatus === "TEACHER_CONFIRMED") return "b-success";
  return "b-warn";
}

export function TeacherSubmissionTable({ record, students, filter, query, onGrade, onReopen, canvas = false }: Readonly<SubmissionTableProps & { canvas?: boolean }>) {
  const [gradingId, setGradingId] = useState("");
  const [profileId, setProfileId] = useState<number | null>(null);
  const [tab, setTab] = useState("work");
  const [score, setScore] = useState("");
  const [feedback, setFeedback] = useState("");
  const [reason, setReason] = useState("");
  const [confirmReturn, setConfirmReturn] = useState(false);
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState("");
  const opener = useRef<HTMLElement | null>(null);
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  // a class can hold hundreds of students: the submissions come a page at a time, back to page 1 when the filter changes
  const [page, setPage] = useState(1);
  const [size, setSize] = useState(10);
  const [pagedFor, setPagedFor] = useState(filter + "|" + query);
  if (pagedFor !== filter + "|" + query) { setPagedFor(filter + "|" + query); setPage(1); }
  const portal = useStudioPortal(anchor);
  const maxScore = record.assignment.maxScore ?? 10;
  const canManage = record.assignment.canManage !== false;
  const activityType = typeof record.assignment.questions === "object" && record.assignment.questions
    ? record.assignment.questions.activityType ?? "PREDICT_OBSERVE_EXPLAIN"
    : "PREDICT_OBSERVE_EXPLAIN";
  const measurement = activityType === "MEASUREMENT";
  const parameterInvestigation = activityType === "PARAMETER_INVESTIGATION";
  const freeExploration = activityType === "FREE_EXPLORATION";
  const investigation = typeof record.assignment.questions === "object" && record.assignment.questions
    ? record.assignment.questions.investigation
    : undefined;
  const selected = record.submissions.find(item => item.id === gradingId);
  const selectedName = selected?.studentName?.trim() || (selected && students.get(selected.studentId)?.fullName?.trim()) || "Học sinh";
  // a measurement keeps the simulation's own value as the teacher's reference (no automatic score)
  const criteria = record.assignment.gradingCriteria as MeasurementCriteria;
  const reference = referenceText(criteria);
  const selectedDetails = predictionDetails(selected?.predictions);
  const tolerance = (record.assignment.gradingCriteria as { tolerance?: number } | null | undefined)?.tolerance;
  const measurementTolerance = typeof tolerance === "number" ? tolerance : undefined;
  const template = teacherTemplate(record.assignment.personal);

  const rows = useMemo(() => {
    const normalizedQuery = query.trim().toLocaleLowerCase("vi-VN");
    const submissionsByStudent = new Map(record.submissions.map(submission => [submission.studentId, submission]));
    return record.assignment.studentIds.map(studentId => {
      const submission = submissionsByStudent.get(studentId);
      const studentName = submission?.studentName?.trim() || students.get(studentId)?.fullName?.trim() || `Học sinh #${studentId}`;
      return { studentId, studentName, submission };
    }).filter(({ submission, studentName }) => (filter === "all" || (filter === "submitted" ? Boolean(submission?.completedAt) : !submission?.completedAt))
      && (!normalizedQuery || studentName.toLocaleLowerCase("vi-VN").includes(normalizedQuery)));
  }, [filter, query, record, students]);

  const openGrading = (submission: AssignmentSubmission, view = "work") => {
    opener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setGradingId(submission.id); setTab(view);
    setScore(submission.score == null ? "" : String(submission.score)); setFeedback(submission.feedback ?? "");
    setReason(""); setConfirmReturn(false); setNotice(""); setActionError("");
  };

  const submitGrade = async (event: FormEvent) => {
    event.preventDefault();
    if (!selected || busy) return;
    const numericScore = Number(score);
    if (!score.trim() || !Number.isFinite(numericScore) || numericScore < 0 || numericScore > maxScore) {
      setActionError(`Điểm phải nằm trong khoảng 0 đến ${gradeText(maxScore)}.`); return;
    }
    setBusy(true); setActionError("");
    try {
      // An empty edit must not silently erase an existing teacher comment when only the score changes.
      const nextFeedback = feedback.trim() || selected.feedback?.trim() || "";
      await onGrade(selected.id, numericScore, nextFeedback, reason.trim() || undefined);
      setGradingId(""); setNotice("Đã lưu điểm và nhận xét. Thay đổi đã được ghi vào lịch sử.");
    } catch (error) { setActionError(apiMessage(error, "Chưa lưu được điểm. Vui lòng thử lại.")); }
    finally { setBusy(false); }
  };

  const reopen = async () => {
    if (!selected || busy) return;
    if (selected.gradingStatus === "TEACHER_CONFIRMED" && !reason.trim()) { setActionError("Vui lòng nhập lý do trả lại bài đã xác nhận điểm."); return; }
    setBusy(true); setActionError("");
    try {
      await onReopen(selected.id, reason.trim() || undefined);
      setGradingId(""); setConfirmReturn(false); setNotice(`Đã trả bài cho ${selectedName} làm lại. Điểm trước đó được giữ trong lịch sử.`);
    } catch (error) { setActionError(apiMessage(error, "Chưa thể trả bài cho học sinh làm lại.")); }
    finally { setBusy(false); }
  };

  const rowShared = {
    dueAt: record.assignment.dueAt, hasProfile: Boolean(record.assignment.classId), canManage, maxScore, measurementTolerance,
    onProfile: setProfileId, onOpen: openGrading,
  };
  const pages = Math.max(1, Math.ceil(rows.length / size));
  const current = Math.min(page, pages);

  if (record.assignment.studentIds.length === 0) return <div style={{ padding: 20, display: "flex", flexDirection: "column", gap: 4 }}><b style={{ fontWeight: 500 }}>Chưa có học sinh trong bài giao này</b><span className="muted">Thêm học sinh ở khu giao bài để bắt đầu theo dõi.</span></div>;

  return <>
    <NoticeToast message={notice} onDismiss={() => setNotice("")} />
    {profileId != null && record.assignment.classId && <StudentProfileDialog classId={record.assignment.classId} userId={profileId} onClose={()=>setProfileId(null)} />}
    {canvas ? <><div className="table-scroll"><table className="table">
      <thead><tr><th scope="col">Học sinh</th><th scope="col">Kết luận / bài làm</th><th scope="col">Nộp lúc</th><th scope="col">Trạng thái</th><th scope="col"><span className="sr">Thao tác</span></th></tr></thead>
      <tbody>{rows.slice((current - 1) * size, current * size).map(({ studentId, studentName, submission }) =>
        <CanvasRow key={studentId} studentId={studentId} studentName={studentName} submission={submission} versionCode={template?.students[String(studentId)]?.code} {...rowShared} />)}{rows.length === 0 && <tr><td colSpan={5} className="muted">Không có học sinh phù hợp với bộ lọc hiện tại.</td></tr>}</tbody>
    </table></div>
      {rows.length > 0 && <div className="pager"><span aria-live="polite">Hiển thị {(current - 1) * size + 1}–{Math.min(current * size, rows.length)} / {rows.length} học sinh</span>
        <span className="actions" style={{ gap: 8, alignItems: "center" }}><label className="pager-size">Số dòng <select className="input" style={{ width: 72 }} aria-label="Số học sinh mỗi trang" value={size} onChange={event => { setSize(Number(event.target.value)); setPage(1); }}>{[10, 25, 50].map(value => <option key={value} value={value}>{value}</option>)}</select></label>
          <button type="button" className="btn btn-sm" disabled={current <= 1} onClick={() => setPage(current - 1)}>Trước</button><span>Trang {current} / {pages}</span><button type="button" className="btn btn-sm" disabled={current >= pages} onClick={() => setPage(current + 1)}>Sau</button></span></div>}</> : <div className="modern-table-wrapper lab-submission-table-wrapper">
      <table className="modern-table lab-submission-table">
        <colgroup><col style={{ width: "22%" }} /><col style={{ width: "28%" }} /><col style={{ width: "18%" }} /><col style={{ width: "17%" }} /><col style={{ width: "15%" }} /></colgroup>
        <thead><tr><th scope="col">Học sinh</th><th scope="col">Kết luận / bài làm</th><th scope="col">Nộp lúc</th><th scope="col">Trạng thái</th><th scope="col">Thao tác</th></tr></thead>
        <tbody>{rows.map(({ studentId, studentName, submission }) =>
          <ClassicRow key={studentId} studentId={studentId} studentName={studentName} submission={submission}
            avatarUrl={submission?.studentAvatarUrl || students.get(studentId)?.avatarUrl} {...rowShared} />)}{rows.length === 0 && <tr><td colSpan={5} className="lab-muted-cell">Không có học sinh phù hợp với bộ lọc hiện tại.</td></tr>}</tbody>
      </table>
    </div>}
    <span ref={setAnchor} hidden />
    <Dialog.Root open={!!selected} onOpenChange={open => { if (!open && !busy) setGradingId(""); }}>
      <Dialog.Portal container={portal.isConnected ? portal : undefined}>
        <Dialog.Overlay className="scrim is-fixed" />
        <Dialog.Content className="dialog is-fixed grade-dialog" aria-describedby={undefined} onEscapeKeyDown={event => { if (busy) event.preventDefault(); }} onPointerDownOutside={event => event.preventDefault()}
          onCloseAutoFocus={event => { if (opener.current?.isConnected) { event.preventDefault(); opener.current.focus({ preventScroll: true }); } }}>
          <div className="card-h" style={{ alignItems: "flex-start" }}><div style={{ minWidth: 0 }}><Dialog.Title className="h2">Bài làm của {selectedName}</Dialog.Title>
            <p className="muted clamp-1" style={{ margin: "2px 0 0", fontSize: 13 }} title={record.assignment.title}>{record.assignment.title}</p></div>
            <Dialog.Close className="btn btn-sm btn-ghost" disabled={busy} aria-label="Đóng chi tiết bài làm"><svg className="icon" aria-hidden="true"><use href="#i-x" /></svg></Dialog.Close></div>
          <Tabs.Root value={tab} onValueChange={value => { if (!busy) setTab(value); }} className="grade-tabs">
            <Tabs.List className="tabs" aria-label="Nội dung bài nộp" style={{ padding: "0 20px" }}><Tabs.Trigger value="work">Bài làm & chấm điểm</Tabs.Trigger><Tabs.Trigger value="history">Lịch sử điểm</Tabs.Trigger></Tabs.List>
            <Tabs.Content value="work" className="card-b dialog-scroll grade-work-panel">
              {selected && <div className="grade-grid">
                <SubmittedWork submission={selected} details={selectedDetails} reference={reference} criteria={criteria} measurement={measurement} parameterInvestigation={parameterInvestigation} freeExploration={freeExploration} investigation={investigation} measurementTolerance={measurementTolerance} />
                {canManage && selected.completedAt ? <form className="grade-form" onSubmit={event => void submitGrade(event)}>
                  <div><b style={{ fontWeight: 600 }}>Chấm điểm</b><small className="muted" style={{ display: "block" }}>Thang điểm tối đa: {gradeText(maxScore)}</small></div>
                  <label className="field"><span>Điểm</span><DecimalInput className="input" min={0} max={maxScore} required disabled={busy} value={score} onValueChange={setScore} placeholder="Ví dụ 8,5" /></label>
                  <label className="field"><span>Nhận xét</span><textarea className="input" rows={4} maxLength={4000} disabled={busy} value={feedback} onChange={event => setFeedback(event.target.value)} placeholder="Nhận xét về bài làm của học sinh…" /></label>
                  <label className="field"><span>{selected.gradingStatus === "TEACHER_CONFIRMED" ? "Lý do thay đổi điểm / trả bài (bắt buộc)" : "Lý do / ghi chú (không bắt buộc)"}</span>
                    <textarea className="input" rows={2} maxLength={2000} disabled={busy} required={selected.gradingStatus === "TEACHER_CONFIRMED"} value={reason} onChange={event => setReason(event.target.value)} placeholder="Nêu lý do để lưu trong lịch sử…" /></label>
                  {actionError && <p className="badge b-danger" role="alert" style={{ margin: 0, whiteSpace: "normal" }}>{actionError}</p>}
                  <GradeActions confirming={confirmReturn} busy={busy} studentName={selectedName} canReturn={record.assignment.status === "ACTIVE"}
                    onAsk={() => setConfirmReturn(true)} onCancel={() => setConfirmReturn(false)} onConfirm={() => void reopen()} />
                </form> : <GradeResult submission={selected} maxScore={maxScore} />}
              </div>}
            </Tabs.Content>
            <Tabs.Content value="history" className="card-b dialog-scroll">{selected && <GradeHistory key={selected.id} assignmentId={record.assignment.id} submissionId={selected.id} canvas />}</Tabs.Content>
          </Tabs.Root>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  </>;
}
