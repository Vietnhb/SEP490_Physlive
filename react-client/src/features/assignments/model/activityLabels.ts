import type { AssignmentActivityType } from "../../../shared/types/physlive";

/** How a student sees each kind of assignment named. */
export const activityLabels: Record<AssignmentActivityType, string> = {
  PREDICT_OBSERVE_EXPLAIN: "Dự đoán · Quan sát · Giải thích",
  MEASUREMENT: "Đo lường",
  PARAMETER_INVESTIGATION: "Khảo sát thông số",
  FREE_EXPLORATION: "Khám phá mô phỏng",
};
