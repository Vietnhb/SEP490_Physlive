import type { AssignmentActivityType } from "../../../shared/types/physlive";

/** How a student sees each kind of assignment named. */
export const activityLabels: Record<AssignmentActivityType, string> = {
  PREDICT_OBSERVE_EXPLAIN: "Dự đoán – giải thích",
  MEASUREMENT: "Đo đại lượng",
  PARAMETER_INVESTIGATION: "Khảo sát tham số",
  FREE_EXPLORATION: "Khám phá tự do",
};
