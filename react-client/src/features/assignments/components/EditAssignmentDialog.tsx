import { useMemo, useState, type FormEvent } from "react";
import { Dialog } from "radix-ui";
import type { Assignment, AssignmentActivityType, AssignmentQuestions, LibraryItem, StudentOption } from "../../../shared/types/physlive";
import { useResource } from "../../../shared/hooks/operationsData";
import { apiMessage } from "../../../shared/lib/apiError";
import { updateAssignment } from "../api/assignmentApi";
import { ACTIVITIES, localDateTime } from "./assignmentComposer";
import { questionPrompt } from "../model/teacherAssignmentUtils";
import { useStudioPortal } from "./useStudioPortal";

type Props = {
  assignment: Assignment;
  students: StudentOption[];
  onClose: () => void;
  onSaved: (updated: Assignment) => void;
  onDuplicate: (assignment: Assignment) => void;
};

function toLocalInput(iso?: string): string {
  if (!iso) return "";
  const ms = new Date(iso).getTime();
  return Number.isFinite(ms) ? localDateTime(ms) : "";
}

export default function EditAssignmentDialog({ assignment, students, onClose, onSaved, onDuplicate }: Readonly<Props>) {
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const portal = useStudioPortal(anchor);
  const locked = Boolean(assignment.hasStudentActivity);
  const qObj: AssignmentQuestions = typeof assignment.questions === "object" && assignment.questions !== null
    ? assignment.questions
    : { prompt: questionPrompt(assignment.questions) };

  const [libraryItemId, setLibraryItemId] = useState(assignment.libraryItemId);
  const [title, setTitle] = useState(assignment.title);
  const [prompt, setPrompt] = useState(qObj.prompt ?? questionPrompt(assignment.questions));
  const [activityType, setActivityType] = useState<AssignmentActivityType>(qObj.activityType ?? "PREDICT_OBSERVE_EXPLAIN");
  const [minimumTrials, setMinimumTrials] = useState(String(qObj.minimumTrials ?? (qObj.activityType === "PARAMETER_INVESTIGATION" ? 2 : 0)));
  const [maxScore, setMaxScore] = useState(String(assignment.maxScore ?? 10));
  const [dueAt, setDueAt] = useState(toLocalInput(assignment.dueAt));
  const [allowLate, setAllowLate] = useState(assignment.allowLateSubmission !== false);
  const [description, setDescription] = useState(assignment.description ?? "");
  const [selectedIds, setSelectedIds] = useState<number[]>(() => [...assignment.studentIds]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const libraryResource = useResource<LibraryItem[]>("/library/mine");
  const simulations = useMemo(() => {
    const valid = (libraryResource.data ?? []).filter(item => item.validationStatus === "PASSED" || item.validationStatus === "FLAGGED");
    if (assignment.libraryItemId && !valid.some(item => item.id === assignment.libraryItemId)) {
      return [{ id: assignment.libraryItemId, title: assignment.libraryItemTitle || "Mô phỏng hiện tại" } as LibraryItem, ...valid];
    }
    return valid;
  }, [libraryResource.data, assignment.libraryItemId, assignment.libraryItemTitle]);

  const originalSet = new Set(assignment.studentIds);

  const toggleStudent = (id: number) => {
    if (locked && originalSet.has(id)) return;
    setSelectedIds(prev => prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]);
  };

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (busy) return;
    setError("");
    if (!locked) {
      if (!title.trim()) { setError("Vui lòng nhập tiêu đề bài tập."); return; }
      if (!prompt.trim()) { setError("Vui lòng nhập yêu cầu cho học sinh."); return; }
      const scoreNum = Number(maxScore);
      if (!Number.isFinite(scoreNum) || scoreNum <= 0) { setError("Thang điểm phải lớn hơn 0."); return; }
    }
    if (selectedIds.length === 0) { setError("Chọn ít nhất một học sinh nhận bài."); return; }

    const dueIso = dueAt ? new Date(dueAt).toISOString() : null;
    if (dueIso && dueIso !== (assignment.dueAt ?? null) && new Date(dueIso).getTime() <= Date.now()) {
      setError("Hạn nộp mới phải ở tương lai.");
      return;
    }

    setBusy(true);
    try {
      const payload = locked
        ? {
            description: description.trim() || null,
            dueAt: dueIso,
            allowLateSubmission: allowLate,
            studentIds: selectedIds,
          }
        : {
            libraryItemId: libraryItemId || assignment.libraryItemId,
            title: title.trim(),
            description: description.trim() || null,
            questions: {
              ...qObj,
              prompt: prompt.trim(),
              activityType,
              minimumTrials: activityType === "PARAMETER_INVESTIGATION" || activityType === "FREE_EXPLORATION" ? Number(minimumTrials) : undefined,
            },
            maxScore: Number(maxScore) || 10,
            dueAt: dueIso,
            allowLateSubmission: allowLate,
            studentIds: selectedIds,
          };
      const updated = await updateAssignment(assignment.id, payload);
      onSaved(updated);
      onClose();
    } catch (e) {
      setError(apiMessage(e, "Không thể cập nhật bài tập."));
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <span ref={setAnchor} hidden />
      <Dialog.Root open={Boolean(anchor)} onOpenChange={open => { if (!open && !busy) onClose(); }}>
        <Dialog.Portal container={portal}>
          <Dialog.Overlay className="scrim is-fixed" />
        <Dialog.Content className="dialog is-fixed" style={{ width: "min(620px, calc(100% - 32px))" }}>
          <form onSubmit={e => void handleSubmit(e)} style={{ display: "contents" }}>
            <div className="card-h">
              <div>
                <Dialog.Title className="h2">Sửa bài tập</Dialog.Title>
                <Dialog.Description className="muted" style={{ fontSize: 13, marginTop: 2 }}>
                  {assignment.className ? `Lớp ${assignment.className}` : "Bài tập đã giao"}
                </Dialog.Description>
              </div>
              <button type="button" className="btn btn-sm btn-ghost" disabled={busy} onClick={() => { onClose(); onDuplicate(assignment); }}>
                Tạo bản sao để sửa đề
              </button>
            </div>
            <div className="card-b dialog-scroll form" style={{ gap: 12 }}>
              <div
                style={{
                  padding: "10px 14px",
                  borderRadius: 10,
                  fontSize: 13,
                  lineHeight: 1.5,
                  fontWeight: 500,
                  background: locked ? "var(--warn-soft, #fff7e6)" : "var(--success-soft, #ecfdf5)",
                  color: locked ? "var(--warn, #9a6700)" : "var(--success, #166534)",
                  border: `1px solid ${locked ? "rgba(180, 120, 0, 0.25)" : "rgba(22, 101, 52, 0.2)"}`,
                }}
              >
                {locked
                  ? "Đã có học sinh bắt đầu/nộp bài: đề bài, mô phỏng, hình thức hoạt động và thang điểm đã được khóa để đảm bảo công bằng. Khi gia hạn hoặc cho phép nộp trễ, điểm bài đã nộp được giữ nguyên; học sinh bị 0 do quá hạn sẽ được mở lại để làm bài. Bạn cũng có thể bổ sung lời dặn, thêm học sinh mới hoặc tạo bản sao để sửa đề."
                  : "Chưa có học sinh nào bắt đầu làm bài: bạn có thể chỉnh sửa toàn bộ nội dung bài tập."}
              </div>

              {error && (
                <p
                  role="alert"
                  style={{
                    margin: 0,
                    padding: "10px 14px",
                    borderRadius: 10,
                    fontSize: 13,
                    lineHeight: 1.5,
                    fontWeight: 500,
                    background: "var(--danger-soft, #fef2f2)",
                    color: "var(--danger, #b91c1c)",
                    border: "1px solid rgba(185, 28, 28, 0.2)",
                  }}
                >
                  {error}
                </p>
              )}

              <label className="field">
                <span>Mô phỏng dùng cho bài</span>
                <select className="input" value={libraryItemId} disabled={busy || locked || libraryResource.loading} onChange={e => setLibraryItemId(e.target.value)}>
                  {simulations.length === 0 && <option value={assignment.libraryItemId}>{assignment.libraryItemTitle || "Đang tải danh sách mô phỏng…"}</option>}
                  {simulations.map(sim => <option key={sim.id} value={sim.id}>{sim.title}</option>)}
                </select>
              </label>

              <label className="field">
                <span>Tiêu đề bài tập</span>
                <input className="input" maxLength={160} value={title} disabled={busy || locked} onChange={e => setTitle(e.target.value)} />
              </label>

              <label className="field">
                <span>Hình thức hoạt động</span>
                <select className="input" value={activityType} disabled={busy || locked} onChange={e => { const value = e.target.value as AssignmentActivityType; setActivityType(value); setMinimumTrials(value === "PARAMETER_INVESTIGATION" ? "2" : value === "FREE_EXPLORATION" ? "1" : "0"); }}>
                  {ACTIVITIES.map(act => <option key={act.value} value={act.value}>{act.label}</option>)}
                </select>
              </label>

              {(activityType === "PARAMETER_INVESTIGATION" || activityType === "FREE_EXPLORATION") && <label className="field">
                <span>Số cấu hình thử nghiệm tối thiểu</span>
                <select className="input" value={minimumTrials} disabled={busy || locked} onChange={event => setMinimumTrials(event.target.value)}>
                  <option value="0">Không bắt buộc</option>
                  {Array.from({ length: 10 }, (_, index) => index + 1).map(value => <option key={value} value={value}>{value} lần</option>)}
                </select>
              </label>}

              <label className="field">
                <span>Yêu cầu / câu hỏi cho học sinh</span>
                <textarea className="input" rows={3} value={prompt} disabled={busy || locked} onChange={e => setPrompt(e.target.value)} style={{ height: "auto", padding: "8px 10px" }} />
              </label>

              <div className="form-row">
                <label className="field">
                  <span>Thang điểm</span>
                  <input className="input" type="number" min="1" step="0.5" value={maxScore} disabled={busy || locked} onChange={e => setMaxScore(e.target.value)} />
                </label>
                <label className="field">
                  <span>Hạn nộp (bỏ trống = không giới hạn)</span>
                  <input className="input" type="datetime-local" value={dueAt} disabled={busy} onChange={e => setDueAt(e.target.value)} />
                </label>
              </div>

              <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13.5, cursor: "pointer" }}>
                <input type="checkbox" checked={allowLate} disabled={busy} onChange={e => setAllowLate(e.target.checked)} />
                <span>Cho phép nộp trễ (nếu tắt, quá hạn chưa nộp sẽ tính 0 điểm)</span>
              </label>

              <label className="field">
                <span>Lời dặn thêm</span>
                <input className="input" value={description} disabled={busy} placeholder="Không bắt buộc" onChange={e => setDescription(e.target.value)} />
              </label>

              {students.length > 0 && (
                <div className="field">
                  <span>Học sinh nhận bài ({selectedIds.length}/{students.length}){locked ? " · chỉ có thể thêm học sinh mới" : ""}</span>
                  <div style={{ maxHeight: 160, overflowY: "auto", border: "1px solid var(--border)", borderRadius: 10, padding: "6px 10px", display: "grid", gap: 6 }}>
                    {students.map(s => {
                      const checked = selectedIds.includes(s.id);
                      const studentLocked = locked && originalSet.has(s.id);
                      return (
                        <label key={s.id} style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13, opacity: studentLocked ? 0.7 : 1 }}>
                          <input type="checkbox" checked={checked} disabled={busy || studentLocked} onChange={() => toggleStudent(s.id)} />
                          <span>{s.fullName}</span>
                        </label>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
            <div className="card-h" style={{ borderTop: "1px solid var(--border)", borderBottom: 0, justifyContent: "flex-end", gap: 8 }}>
              <Dialog.Close type="button" className="btn btn-ghost" disabled={busy}>Hủy</Dialog.Close>
              <button type="submit" className="btn btn-primary" disabled={busy}>{busy ? "Đang lưu…" : "Lưu thay đổi"}</button>
            </div>
          </form>
        </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    </>
  );
}
