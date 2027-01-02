import type { SimulationValidation } from "../api/simulationUnderstandingApi";

/** One reading of a run's verification status for every place that shows it. */
type VerificationTone = "ok" | "partial" | "info" | "warn" | "pending";
type VerificationReading = { tone: VerificationTone; badge: string; sentence: string };

const READINGS: Record<string, VerificationReading> = {
  VERIFIED_BY_LAWS: { tone: "ok", badge: "Đã đối chiếu định luật", sentence: "Mọi đại lượng đã được đối chiếu với định luật của chương trình" },
  VERIFIED_PARTLY: { tone: "partial", badge: "Đã đối chiếu một phần", sentence: "Các định luật áp dụng được đều thoả; còn đại lượng chưa có định luật đối chiếu" },
  ILLUSTRATIVE: { tone: "info", badge: "Minh hoạ", sentence: "Minh hoạ định tính — chương trình không có định luật nào để đối chiếu" },
  FLAGGED: { tone: "warn", badge: "Cần kiểm tra lại", sentence: "Cần kiểm tra lại" },
  PENDING: { tone: "pending", badge: "Đang tính lại…", sentence: "Đang tính lại và kiểm tra…" },
  PAUSED: { tone: "pending", badge: "Đã dừng", sentence: "Đã dừng" },
  /* runs saved before models were written per description */
  VERIFIED_ANALYTICAL: { tone: "ok", badge: "Dữ liệu vật lý đã xác minh", sentence: "Đã xác minh bằng số + công thức chuẩn" },
  VERIFIED_NUMERICAL: { tone: "ok", badge: "Dữ liệu vật lý đã xác minh", sentence: "Đã xác minh bằng tính toán số" },
  VISUAL_ONLY_UNVERIFIED: { tone: "info", badge: "Minh hoạ", sentence: "Chỉ minh họa — chưa xác minh vật lý" },
  UNSUPPORTED: { tone: "warn", badge: "Chưa mô phỏng được", sentence: "Chưa mô phỏng chính xác được tình huống này" },
  UNVERIFIED: { tone: "warn", badge: "Chưa xác minh vật lý", sentence: "Chưa kiểm chứng độc lập" },
};

export const readVerification = (status: string | undefined | null): VerificationReading =>
  (status && READINGS[status]) || { tone: "pending", badge: "Đang sẵn sàng", sentence: "Đang sẵn sàng" };

/** Where the laws come from: the national physics programme (Chương trình GDPT 2018, issued with Thông tư 32/2018/TT-BGDĐT). */
export const CURRICULUM_SOURCE = {
  label: "Chương trình GDPT 2018 môn Vật lí — Thông tư 32/2018/TT-BGDĐT (Bộ GD&ĐT)",
  url: "https://tulieuvankien.dangcongsan.vn/he-thong-van-ban/van-ban-quy-pham-phap-luat/thong-tu-so-322018tt-bgddt-ngay-26122018-cua-bo-giao-duc-va-dao-tao-ban-hanh-chuong-trinh-giao-duc-pho-thong-5083",
};

type Check = NonNullable<SimulationValidation["lawChecks"]>[number];
const WORST_FIRST = ["FAILED", "AMBIGUOUS"] as const;

/** One law checked for several objects or axes is one entry: every place it was tested, its verdict and the worst gap among them. */
export function lawResults(checks: readonly Check[]) {
  const groups = checks.reduce((map, check) => map.set(check.title, [...(map.get(check.title) ?? []), check]), new Map<string, Check[]>());
  return [...groups].map(([title, group]) => ({ title, group,
    status: WORST_FIRST.find(status => group.some(check => check.status === status)) ?? "PASSED" as const,
    gap: group.some(check => check.relativeDeviation != null) ? Math.max(...group.map(check => check.relativeDeviation ?? 0)) : undefined }));
}
export const LAW_VERDICT = { PASSED: "Thoả", FAILED: "Không thoả", AMBIGUOUS: "Chưa xác định" } as const;
export const gapText = (value: number) => value * 100 < 0.01 ? "< 0,01%" : `${(value * 100).toLocaleString("vi-VN", { maximumFractionDigits: 2 })}%`;
