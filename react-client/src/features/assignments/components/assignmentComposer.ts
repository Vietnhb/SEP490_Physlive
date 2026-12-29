import type { FormEvent } from "react";
import type { Assignment, AssignmentActivityType, AssignmentQuestions, LibraryItem, PersonalizationRequest, Simulation, StudentOption, TeacherClassOption } from "../../../shared/types/physlive";
import { sceneParameters, teacherTemplate } from "../model/personalVersions";
import { endQuantity, measurableSeries, simulationEnd } from "../model/measurableSeries";
export { measurableSeries, simulationEnd } from "../model/measurableSeries";

/** What a measurement or an investigation is about, as typed. */
export type ActivitySettings = {
  targetSeriesSource: string; sampleTime: string; measurementTolerance: string; investigationParameter: string; investigationOutcome: string;
};

export type TeacherAssignmentFormProps = {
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
  settings: ActivitySettings;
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
  onCancel: () => void;
  onLibraryChange: (id: string) => void;
  onTitleChange: (value: string) => void;
  onPromptChange: (value: string) => void;
  onActivityTypeChange: (value: AssignmentActivityType) => void;
  onSettingsChange: (change: Partial<ActivitySettings>) => void;
  onMaxScoreChange: (value: string) => void;
  onDueAtChange: (value: string) => void;
  onDescriptionChange: (value: string) => void;
  onToggleStudent: (id: number) => void;
  onSelectAll: () => void;
  onClassChange: (id: string) => void;
  /** "Mỗi học sinh một đề"; null when everyone gets the same numbers. */
  personalization: PersonalizationRequest | null;
  onPersonalizationChange: (value: PersonalizationRequest | null) => void;
  /** The task as it would be sent, for checking the per-student answers before sending. */
  questions: AssignmentQuestions;
};

/** The settings stored with an assignment's task. */
export function settingsOf(questions: AssignmentQuestions | null): Partial<ActivitySettings> {
  const { measurement, investigation } = questions ?? {};
  return {
    ...(measurement && { targetSeriesSource: measurement.seriesSource, sampleTime: String(measurement.sampleTime), measurementTolerance: String(measurement.tolerance) }),
    ...(investigation && { investigationParameter: investigation.parameterKey, investigationOutcome: investigation.outcomeSource ?? "" }),
  };
}

/**
 * Settings that fit a simulation: the wanted ones where it has them. Otherwise the first quantity half way through the
 * motion, because at its last instant many answers are zero, and the first slider.
 */
export function settingsFor(simulation: Simulation, wanted: Partial<ActivitySettings> | undefined, tolerance: string): ActivitySettings {
  const series = measurableSeries(simulation), controls = parameterControls(simulation), end = simulationEnd(simulation);
  const known = (source: string | undefined) => series.some(item => item.source === source);
  const time = wanted?.sampleTime?.trim() ? wanted.sampleTime : undefined;
  return {
    targetSeriesSource: known(wanted?.targetSeriesSource) ? wanted!.targetSeriesSource! : series[0]?.source ?? "",
    sampleTime: time !== undefined && Number(time) <= end ? time : String(Number((end / 2).toPrecision(2))),
    measurementTolerance: wanted?.measurementTolerance || tolerance,
    investigationParameter: controls.some(item => item.key === wanted?.investigationParameter) ? wanted!.investigationParameter! : controls[0]?.key ?? Object.keys(simulation.parameters ?? {})[0] ?? "",
    investigationOutcome: known(wanted?.investigationOutcome) ? wanted!.investigationOutcome! : endQuantity(simulation),
  };
}

/** The task as it is sent: the question and what the chosen activity is about. */
export function activityQuestions(prompt: string, activityType: AssignmentActivityType, settings: ActivitySettings, simulation: Simulation | null): AssignmentQuestions {
  const series = measurableSeries(simulation);
  const measured = series.find(item => item.source === settings.targetSeriesSource);
  const watched = series.find(item => item.source === settings.investigationOutcome);
  const varied = parameterControls(simulation).find(item => item.key === settings.investigationParameter);
  return {
    prompt: prompt.trim(),
    activityType,
    measurement: activityType === "MEASUREMENT" ? { seriesSource: settings.targetSeriesSource, seriesLabel: measured?.label ?? settings.targetSeriesSource, unit: measured?.unit ?? "", sampleTime: Number(settings.sampleTime), tolerance: Number(settings.measurementTolerance) } : undefined,
    investigation: activityType === "PARAMETER_INVESTIGATION" ? { parameterKey: settings.investigationParameter, parameterLabel: varied?.label ?? settings.investigationParameter, outcomeSource: settings.investigationOutcome || undefined, outcomeLabel: watched?.label } : undefined,
  };
}

/** The per-student versions of an assignment, ready to be given again with a copy of it. */
export function copiedPersonalization(personal: Assignment["personal"]): PersonalizationRequest | null {
  const template = teacherTemplate(personal);
  if (!template) return null;
  const range = ({ min, max, step }: { min: number; max: number; step: number }) => ({ min, max, step });
  return {
    varied: template.varied.map(item => ({ name: item.name, ...range(item) })),
    challenge: template.challenge && range(template.challenge),
    grading: { tolerancePercent: template.grading?.tolerancePercent, nearPercent: template.grading?.nearPercent },
    students: Object.fromEntries(Object.entries(template.students).map(([id, entry]) => [id, { values: entry.values, challenge: entry.challenge }])),
  };
}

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
/** A deadline lies within a year: a later one is a slip of typing, and the server refuses it. */
export const latestDueAt = (now: number) => localDateTime(now + 365 * 86_400_000);

export function localDateTime(time: number) {
  const date = new Date(time - new Date(time).getTimezoneOffset() * 60000);
  return date.toISOString().slice(0, 16);
}
/** Whether the chosen activity has what it needs; a time past the end of the run has nothing to read. */
export function activityReady(activityType: AssignmentActivityType, settings: ActivitySettings, simulation: Simulation | null) {
  const { targetSeriesSource, sampleTime, measurementTolerance, investigationParameter, investigationOutcome } = settings;
  if (activityType === "MEASUREMENT") return Boolean(targetSeriesSource && sampleTime.trim() && Number(sampleTime) >= 0 && Number(sampleTime) <= simulationEnd(simulation)
    && measurementTolerance.trim() && Number.isFinite(Number(measurementTolerance)) && Number(measurementTolerance) >= 0);
  if (activityType === "PARAMETER_INVESTIGATION") return Boolean(investigationParameter && investigationOutcome);
  return true;
}

export const scoreValid = (maxScore: string) => Boolean(maxScore.trim()) && Number(maxScore) >= 0.001 && Number(maxScore) <= 99999.999;

/** What each step still needs. */
export function assignmentChecks(p: Pick<TeacherAssignmentFormProps, "selectedLibrary" | "simulation" | "title" | "prompt" | "maxScore" | "activityType" | "settings" | "dueAt" | "selectedClassId" | "selectedStudents">, now: number) {
  const typeConfigValid = activityReady(p.activityType, p.settings, p.simulation);
  const contentValid = Boolean(p.selectedLibrary && p.simulation && p.title.trim() && p.title.trim().length <= 160 && p.prompt.trim()) && scoreValid(p.maxScore) && typeConfigValid;
  const dueInPast = Boolean(p.dueAt) && new Date(p.dueAt).getTime() <= now;
  const recipientsValid = Boolean(p.selectedClassId) && p.selectedStudents.length > 0 && !dueInPast;
  return { typeConfigValid, contentValid, dueInPast, recipientsValid };
}
