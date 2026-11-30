export function formatDate(value: string | undefined) {
  if (!value) return "Chưa đặt hạn";
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? "Chưa đặt hạn"
    : date.toLocaleDateString("vi-VN");
}

export function formatDateTime(value: string) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "—" : date.toLocaleString("vi-VN");
}

export function predictionDetails(predictions: unknown) {
  if (typeof predictions === "string")
    return { answer: predictions, reasoning: "", conclusion: "", estimatedValue: undefined as number | undefined };
  if (predictions === null || typeof predictions !== "object")
    return { answer: "Chưa có câu trả lời", reasoning: "", conclusion: "", estimatedValue: undefined as number | undefined };
  const value = predictions as Record<string, unknown>;
  return {
    answer: typeof value.answerText === "string" && value.answerText.trim() ? value.answerText : "Chưa có câu trả lời",
    reasoning: typeof value.reasoning === "string" ? value.reasoning : "",
    conclusion: typeof value.conclusion === "string" ? value.conclusion : "",
    estimatedValue: typeof value.estimatedValue === "number" ? value.estimatedValue : undefined,
  };
}

export function initials(name: string, studentId: number) {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return `HS${studentId}`.slice(0, 3).toUpperCase();
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  const [last] = parts.slice(-1);
  return `${parts[0][0]}${last[0]}`.toUpperCase();
}