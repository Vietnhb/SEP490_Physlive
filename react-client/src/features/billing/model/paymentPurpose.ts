/**
 * What a payment did to the school's plan, for people reading the history.
 * The backend stores RENEWAL for every full-year purchase, including a school's first plan and
 * a switch to another plan after the old one ran out, so the label comes from the plan change.
 */
export function paymentPurposeLabel(payment: Readonly<{ purpose: string; planCode: string; previousPlanCode?: string | null; byOperator?: boolean }>): string {
  if (payment.byOperator) return "PhysLive cấp";
  if (payment.purpose === "REGISTRATION" || payment.purpose === "NEW") return "Đăng ký mới";
  if (payment.purpose === "UPGRADE") return "Nâng gói";
  if (payment.purpose !== "RENEWAL") return payment.purpose;
  // undefined: a backend that does not send the previous plan yet, so keep the plain label.
  if (payment.previousPlanCode === undefined) return "Gia hạn";
  if (payment.previousPlanCode === null || payment.previousPlanCode === "") return "Kích hoạt gói";
  return payment.previousPlanCode === payment.planCode ? "Gia hạn" : "Đổi gói";
}
