/** What a teacher can say is wrong with a simulation; the reason chosen is the complaint's subject. */
export const COMPLAINT_REASONS = [
  "Kết quả tính toán sai",
  "Chuyển động hoặc hình minh họa không đúng với đề bài",
  "Hiểu sai đề bài",
  "Thiếu hoặc sai đại lượng, đơn vị",
  "Vấn đề khác",
] as const;

/** How many complaints were sent for each reason, the most frequent first; a subject outside the list counts as the last one. */
export function countByReason(subjects: readonly string[]) {
  const other = COMPLAINT_REASONS[COMPLAINT_REASONS.length - 1];
  const counts = new Map<string, number>(COMPLAINT_REASONS.map(reason => [reason, 0]));
  for (const subject of subjects) {
    const reason = counts.has(subject) ? subject : other;
    counts.set(reason, counts.get(reason)! + 1);
  }
  return [...counts].map(([reason, count]) => ({ reason, count })).sort((a, b) => b.count - a.count);
}
