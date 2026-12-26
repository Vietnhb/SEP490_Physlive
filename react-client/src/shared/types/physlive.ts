
type EventCondition =
  | { type: "contact"; entities: string[]; quantity?: string; operator?: ">=" | "<=" | ">" | "<" | "=="; value?: number }
  | { type: "collision"; entities: string[]; firstQuantity?: string; secondQuantity?: string };

type EndCondition =
  | { type: "time_limit"; duration: number }
  | { type: "threshold"; quantity: string; operator: ">=" | "<=" | ">" | "<" | "=="; value: number; maxTime?: number }
  | { type: "event"; event: EventCondition; maxTime?: number }
  | { type: "cycle_count"; quantity: string; count: number; maxTime?: number }
  | { type: "manual"; maxTime?: number };

type ResolvedEnd = {
  time: number;
  reason: "time_limit" | "threshold" | "event" | "cycle_count" | "manual" | "max_time" | "unknown";
  conditionReached: boolean;
};

type VisualizationControl = { key: string; label: string; symbol: string; unit: string; min: number; max: number; step: number };

type VisualizationSeries = { key: string; source: string; label: string; symbol: string; unit: string; color: string };

type VisualizationActor = {
  id: string;
  effects?: string[];
  x: string;
  y?: string;
  vx?: string;
  vy?: string;
  ax?: string;
  ay?: string;
  label?: string;
  lane?: number;
};

type VisualizationPresentation = {
  theme?: string;
  environment?: string;
  /** Frontend layout capability; absent means the renderer chooses dataPlane. */
  layout?: "dataPlane" | "lanes" | "horizontalTrack" | "projectileRange" | "collisionTrack" | "springBench" | "circuitBoard" | "world";
  actors?: VisualizationActor[];
  /** Exact backend-selected SVG IDs for apparatus. */
  props?: string[];
  /** Renderer capability ids; never inferred from physics text on the client. */
  effects?: string[];
  /** Optional defaults for the versioned scalar-field wave view. */
  wave?: {
    fieldId?: string;
    probeX?: VisualizationBinding;
    displayExaggeration?: number;
  };
  /** Optional AI-generated scene graph. Legacy scene/actors remain supported. */
  sceneGraph?: {
    nodes: VisualizationNode[];
  };
};

type VisualizationExpressionOperator = "add" | "subtract" | "multiply" | "divide" | "min" | "max" | "abs" | "negate" | "sin" | "cos" | "clamp";

type VisualizationBinding = number | string | {
  source: "constant" | "series" | "entity" | "quantity";
  key?: string;
  entityId?: string;
  path?: string;
  value?: number;
} | {
  source: "expression";
  operator: VisualizationExpressionOperator;
  args: VisualizationBinding[];
};

type VisualizationNode = {
  id: string;
  type: string;
  layer?: "static" | "trajectory" | "dynamic";
  transform?: Record<string, VisualizationBinding>;
  style?: Record<string, string | number | boolean>;
  properties?: Record<string, unknown>;
  children?: VisualizationNode[];
};

type ScalarFieldAxis = {
  /** `key`/`coordinates` are the wire-format names; id/values remain aliases. */
  key?: string;
  id?: string;
  coordinates?: number[];
  values?: number[];
  unit: string;
  label?: string;
  symbol?: string;
};

type ScalarFieldSamples = {
  encoding?: "time-major";
  values: number[] | number[][];
  /** Required for flattened values when its shape cannot be inferred. */
  shape?: number[];
};

type ScalarFieldDefinition = {
  id: string;
  version: number | string;
  type: "scalarField";
  physicalDimension: 1 | 2;
  axes: ScalarFieldAxis[];
  shape: number[];
  time: number[];
  /** Row-major field samples: values[timeIndex][spaceIndex]. */
  values: number[] | number[][];
  valueUnit: string;
  timeUnit: string;
  sampling?: { spaceStep?: number; timeStep?: number };
  interpolation?: "linear";
  boundary?: string | { kind?: string; description?: string };
  /** Legacy transport aliases accepted by the frontend normalizer. */
  value?: { unit: string; label?: string; symbol?: string };
  samples?: ScalarFieldSamples;
};

type ScalarFieldCollection = ScalarFieldDefinition[] | Record<string, ScalarFieldDefinition>;

type EntitySpec = Record<string, unknown>;

type QuantitySpec = Record<string, unknown>;

type ChartSpec = Record<string, unknown>;

type SimulationSpec = {
  /** Legacy field; new specs should use endCondition. */
  duration?: number;
  endCondition?: EndCondition;
  entities: EntitySpec[];
  quantities: QuantitySpec[];
  bindings: VisualizationBinding[];
  visuals: VisualizationNode[];
  controls?: VisualizationControl[];
  charts?: ChartSpec[];
};

type VisualizationDefinition = {
  scene: string;
  controls: VisualizationControl[];
  series: VisualizationSeries[];
  presentation?: VisualizationPresentation;
  spec?: SimulationSpec;
};

type Validation = { passed: boolean; tolerance: number; checkpoints: { time: number; maxRelativeError: number; passed: boolean }[] };

export type Simulation = { simulationId: string; runId: string; specificationId: string; schemaId: string; valid: boolean; ready: boolean; time: number[]; positions: Record<string, number[]>; velocities: Record<string, number[]>; accelerations: Record<string, number[]>; values: Record<string, number[]>; /** Standalone scalar outputs stay separate from sampled `values` series. */ scalarOutputs?: Record<string, number>; /** Versioned spatial data; legacy clients may send either an array or an object-map. */ scalarFields?: ScalarFieldCollection; parameters: Record<string, number>; visualization: VisualizationDefinition; validation: Validation; endCondition?: EndCondition; resolvedEnd?: ResolvedEnd; spec?: SimulationSpec; result?: unknown; elapsedMilliseconds: number };

export type Curriculum = { topics: { id: string; name: import("./localization").LocalizedName; slug: string; enabled: boolean; modules: { id: string; name: string; slug: string; levels: { id: string; name: string; lessons: { id: string; name: string; slug: string }[] }[] }[] }[] };

export type LibraryFolder = { id: string; name: string; itemCount: number; createdAt: string; updatedAt: string };

export type LibraryItem = { id: string; simulationId: string; folderId?: string; lessonId: string; specificationId: string; title: string; topic?: string; validationStatus: string; visibility: "PERSONAL" | "SHARED" | "PUBLIC"; createdAt: string; moderationStatus?: "PENDING" | "APPROVED" | "REJECTED" | "FEATURED" | "REMOVED"; moderationComment?: string | null; schoolShared?: boolean; schoolModerationStatus?: "PENDING" | "APPROVED" | "REJECTED" | "REMOVED" | null; schoolModerationComment?: string | null; sharedById?: number | null; sharedByName?: string | null; schoolId?: string | null; schoolName?: string | null; clonedFromId?: string | null; originAuthorName?: string | null; originSchoolName?: string | null };

export type StudentOption = { id: number; fullName: string; email?: string; avatarUrl?: string | null };

export type TeacherClassOption = { id: string; name: string; gradeLevel: number; schoolYear: string; subject?: string | null; students: StudentOption[] };

export type AssignmentActivityType = "PREDICT_OBSERVE_EXPLAIN" | "MEASUREMENT" | "PARAMETER_INVESTIGATION" | "FREE_EXPLORATION";

export type AssignmentQuestions = { prompt: string; activityType?: AssignmentActivityType; measurement?: { seriesSource: string; seriesLabel: string; unit: string; sampleTime: number; tolerance: number }; investigation?: { parameterKey: string; parameterLabel: string; outcomeSource?: string; outcomeLabel?: string } };
export type InvestigationTrial = { parameterValue: number; parameterLabel: string; parameterUnit?: string; outcomeValue: number; outcomeLabel: string; outcomeUnit?: string };
export type ExplorationTrialValue = { key: string; label: string; value: number; unit?: string };
export type ExplorationTrial = { settings: ExplorationTrialValue[]; observations: ExplorationTrialValue[] };

export type Assignment = { canManage?: boolean; returnReason?: string | null; assignedById?: number; assignedByName?: string; id: string; libraryItemId: string; libraryItemTitle?: string | null; classId?: string | null; className?: string | null; classGradeLevel?: number | null; specificationId: string; title: string; description?: string; questions: AssignmentQuestions | string; studentIds: number[]; status: string; assignedAt: string; dueAt?: string; allowLateSubmission?: boolean; hasStudentActivity?: boolean; predictionSubmitted?: boolean; submissionCompleted?: boolean; completedAt?: string | null; predictions?: { answerText?: string; reasoning?: string; estimatedValue?: number; conclusion?: string; investigationTrials?: InvestigationTrial[]; explorationTrials?: ExplorationTrial[] } | null; gradingCriteria?: unknown; maxScore?: number; score?: number | null; feedback?: string | null; gradingStatus?: "PENDING" | "AI_GRADED" | "TEACHER_CONFIRMED" | "RETURNED" | "MISSED_DEADLINE" | null; retryAllowed?: boolean; personal?: PersonalVersion | PersonalTemplate | null };

/** "Mỗi học sinh một đề": one parameter the teacher varies per student, within the simulation's own bounds. */
export type PersonalRange = { name: string; label: string; unit: string; min: number; max: number; step: number };
/** The mystery value of an investigation: the student works out the outcome there without running it. */
export type PersonalChallenge = PersonalRange & { outcome: string; outcomeLabel?: string; tolerancePercent: number; window: number; value?: number };
/** The two percentages the teacher set for a personal answer: right within the tolerance, "almost" within the near band. */
export type PersonalGrading = { tolerancePercent: number; nearPercent?: number; reference?: number };
/** One student's version: what the student sees (no answer), or what the teacher grades with (with `expected`). */
export type PersonalVersion = { code: number; varied: PersonalRange[]; values: Record<string, number>; challenge?: PersonalChallenge; expected?: number; grading?: PersonalGrading };
/** Every version of an assignment, as its teacher sees them. */
export type PersonalTemplate = { varied: PersonalRange[]; challenge?: PersonalChallenge; grading?: PersonalGrading; students: Record<string, { code: number; values: Record<string, number>; challenge?: number; expected?: number }> };
/** What the composer sends: the ranges and each student's values. */
export type PersonalizationRequest = {
  varied: { name: string; min: number; max: number; step: number }[];
  challenge?: { min: number; max: number; step: number };
  /** Entered by the teacher; nothing is assumed. */
  grading: { tolerancePercent?: number; nearPercent?: number };
  students: Record<string, { values: Record<string, number>; challenge?: number }>;
};

export type CreateAssignment = { libraryItemId: string; classId?: string; title: string; description?: string; questions: AssignmentQuestions; studentIds: number[]; dueAt?: string; allowLateSubmission?: boolean; gradingCriteria?: { expectedValue?: number; tolerance?: number; seriesSource?: string; sampleTime?: number; unit?: string }; maxScore?: number; personalization?: PersonalizationRequest };

export type UpdateAssignment = { libraryItemId?: string; title?: string; description?: string | null; questions?: AssignmentQuestions; studentIds?: number[]; dueAt?: string | null; allowLateSubmission?: boolean; maxScore?: number; /** {} gives everyone the same numbers again; left out, the versions stay */ personalization?: Record<string, never> };

export type AssignmentSubmission = { id: string; assignmentId: string; studentId: number; studentName: string; studentAvatarUrl?: string | null; predictions: unknown; submittedAt: string; completedAt?: string | null; score?: number | null; maxScore?: number | null; feedback?: string | null; gradingStatus?: "PENDING" | "AI_GRADED" | "TEACHER_CONFIRMED" | "RETURNED" | "MISSED_DEADLINE"; gradedAt?: string | null; gradedById?: number | null; gradedByName?: string | null; retryAllowed?: boolean; personal?: PersonalVersion | null };
