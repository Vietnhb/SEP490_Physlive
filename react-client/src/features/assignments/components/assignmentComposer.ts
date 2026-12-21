import type { FormEvent } from "react";
import type { AssignmentActivityType, AssignmentQuestions, LibraryItem, PersonalizationRequest, Simulation, StudentOption, TeacherClassOption } from "../../../shared/types/physlive";
import { sceneParameters } from "../model/personalVersions";
import { simulationEnd } from "../model/measurableSeries";
export { measurableSeries, simulationEnd } from "../model/measurableSeries";

export type TeacherAssignmentFormProps = {
  workspaceLayout: boolean;
  saved: LibraryItem[];
  selectedLibrary: LibraryItem | undefined;
  libraryItemId: string;
  title: string;
  description: string;
  prompt: string;
  activityType: AssignmentActivityType;
  simulation: Simulation | null;
  simulationOptionsLoading: boolean;
  simulationOptionsError: boolean;
  targetSeriesSource: string;
  sampleTime: string;
  measurementTolerance: string;
  investigationParameter: string;
  investigationOutcome: string;
  maxScore: string;
  dueAt: string;
  allowLateSubmission: boolean;
  onAllowLateSubmissionChange: (value: boolean) => void;
  students: StudentOption[];
  classes: TeacherClassOption[];
  selectedClassId: string;
  selectedStudents: number[];
  submitting: boolean;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
  onLibraryChange: (id: string) => void;
  onTitleChange: (value: string) => void;
  onPromptChange: (value: string) => void;
  onActivityTypeChange: (value: AssignmentActivityType) => void;
  onTargetSeriesSourceChange: (value: string) => void;
  onSampleTimeChange: (value: string) => void;
  onMeasurementToleranceChange: (value: string) => void;
  onInvestigationParameterChange: (value: string) => void;
  onInvestigationOutcomeChange: (value: string) => void;
  onMaxScoreChange: (value: string) => void;
  onDueAtChange: (value: string) => void;
  onDescriptionChange: (value: string) => void;
  onToggleStudent: (id: number) => void;
  onSelectAll: () => void;
  onClassChange: (id: string) => void;
  /** "Mỗi học sinh một đề" (the canvas composer only); null when everyone gets the same numbers. */
  personalization?: PersonalizationRequest | null;
  onPersonalizationChange?: (value: PersonalizationRequest | null) => void;
  /** The task as it would be sent, for checking the per-student answers before sending. */
  questions?: AssignmentQuestions;
};

/** The sliders a teacher can choose from: the sliders of a saved scene, else the controls an older run lists. */
export function parameterControls(simulation: Simulation | null) {
  const sliders = sceneParameters(simulation);
  if (sliders.length) return sliders.map(parameter => ({ key: parameter.name, label: parameter.label, unit: parameter.unit }));
  return (simulation?.visualization?.controls ?? []).map(control => ({ key: control.key, label: control.label, unit: control.unit ?? "" }));
}

export const ACTIVITIES: { value: AssignmentActivityType; label: string; help: string; icon: "bulb" | "chart" | "sliders" | "play"; prompt: string }[] = [
  { value: "PREDICT_OBSERVE_EXPLAIN", label: "Dự đoán – giải thích", help: "Học sinh dự đoán trước, rồi mở mô phỏng để đối chiếu.", icon: "bulb", prompt: "Câu hỏi dự đoán" },
  { value: "MEASUREMENT", label: "Đo đại lượng", help: "Học sinh đọc một đại lượng tại thời điểm thầy cô chọn.", icon: "chart", prompt: "Yêu cầu đo và giải thích" },
  { value: "PARAMETER_INVESTIGATION", label: "Khảo sát tham số", help: "Học sinh thay đổi một tham số và tìm quy luật.", icon: "sliders", prompt: "Câu hỏi khảo sát" },
  { value: "FREE_EXPLORATION", label: "Khám phá tự do", help: "Mô phỏng mở ngay, học sinh tự quan sát và kết luận.", icon: "play", prompt: "Nhiệm vụ khám phá" },
];
export const STEPS = ["Nội dung bài", "Lớp & hạn nộp", "Xem lại & giao"];

/** Value for a datetime-local `min`, in the viewer's own time zone. */
export function localDateTime(time: number) {
  const date = new Date(time - new Date(time).getTimezoneOffset() * 60000);
  return date.toISOString().slice(0, 16);
}
/** What each step still needs; shared by the Radix form and the canvas composer so both block on the same rules. */
export function assignmentChecks(p: Pick<TeacherAssignmentFormProps, "selectedLibrary" | "simulation" | "title" | "prompt" | "maxScore" | "activityType" | "targetSeriesSource" | "sampleTime" | "measurementTolerance" | "investigationParameter" | "investigationOutcome" | "dueAt" | "selectedClassId" | "selectedStudents">, now: number) {
  let typeConfigValid: boolean;
  // a time past the end of the run has nothing to read; the server would only say so after the last step
  if (p.activityType === "MEASUREMENT") typeConfigValid = Boolean(p.targetSeriesSource && p.sampleTime.trim() && Number(p.sampleTime) >= 0 && Number(p.sampleTime) <= simulationEnd(p.simulation) && p.measurementTolerance.trim() && Number.isFinite(Number(p.measurementTolerance)) && Number(p.measurementTolerance) >= 0);
  else if (p.activityType === "PARAMETER_INVESTIGATION") typeConfigValid = Boolean(p.investigationParameter && p.investigationOutcome);
  else typeConfigValid = true;
  const contentValid = Boolean(p.selectedLibrary && p.simulation && p.title.trim() && p.title.trim().length <= 160 && p.prompt.trim()) && Number(p.maxScore) >= 0.001 && Number(p.maxScore) <= 99999.999 && Number.isFinite(Number(p.maxScore)) && typeConfigValid;
  const dueInPast = Boolean(p.dueAt) && new Date(p.dueAt).getTime() <= now;
  const recipientsValid = Boolean(p.selectedClassId) && p.selectedStudents.length > 0 && !dueInPast;
  return { typeConfigValid, contentValid, dueInPast, recipientsValid };
}
