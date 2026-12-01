/*
 * Curriculum ID Generation Logic (Chuẩn hóa & Sinh mã chương trình học)
 * Quy tắc phân cấp:
 * - Root: K
 * - Môn / Học phần: K01, K02, ...
 * - Khối lớp: K01-10, K01-11, K01-12
 * - Bài học chi tiết: K01-10-01, K01-10-02
 */

/**
 * Định dạng mã Môn / Học phần (K01, K02, ...)
 */
export function formatTopicCode(index: number): string {
  const num = Math.max(1, Math.floor(index));
  return `K${String(num).padStart(2, "0")}`;
}

/**
 * Rút trích số khối lớp từ chuỗi (ví dụ: "Lớp 10" -> "10", "Khối 11" -> "11", 12 -> "12")
 */
export function extractGradeNumber(input: string | number): string {
  if (typeof input === "number") {
    return String(input).padStart(2, "0");
  }
  const match = /\b(10|11|12|[1-9])\b/.exec(input);
  if (match) {
    return match[1].padStart(2, "0");
  }
  const numMatch = /\d+/.exec(input);
  if (numMatch) {
    return numMatch[0].padStart(2, "0");
  }
  return "10";
}

/**
 * Định dạng mã Khối lớp (K01-10, K01-11, ...)
 */
export function formatGradeCode(topicCode: string, gradeInput: string | number): string {
  const normalizedTopic = topicCode.toUpperCase().startsWith("K") ? topicCode.toUpperCase() : `K${topicCode}`;
  const gradeNum = extractGradeNumber(gradeInput);
  return `${normalizedTopic}-${gradeNum}`;
}

/**
 * Định dạng mã Bài học chi tiết (K01-10-01, K01-10-02, ...)
 */
export function formatLessonCode(gradeCode: string, lessonIndex: number): string {
  const normalizedGrade = gradeCode.toUpperCase();
  const lessonNum = String(Math.max(1, Math.floor(lessonIndex))).padStart(2, "0");
  return `${normalizedGrade}-${lessonNum}`;
}
