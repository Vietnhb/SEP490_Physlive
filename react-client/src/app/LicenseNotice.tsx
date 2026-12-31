import { useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { ROLE_NAMES } from "../shared/auth/roles";
import { useSessionStore } from "../shared/auth/sessionStore";
import { useSchoolPlan } from "../shared/hooks/useSchoolPlan";

/** Tells the school and its teachers that the plan has ended (for as long as it has) or soon will (until closed). */
export default function LicenseNotice() {
  const user = useSessionStore(state => state.user);
  const { pathname } = useLocation();
  const plan = useSchoolPlan();
  const [dismissed, setDismissed] = useState("");
  // the billing page says all this itself
  if (!user || !plan || pathname === "/school/billing") return null;
  const school = user.role === ROLE_NAMES.SCHOOL;
  if (plan.upcomingStart) return <div role="status" className="license-notice">
    <p>Gói của trường sẽ tự kích hoạt ngày {plan.upcomingStart.split("-").reverse().join("/")}. Không cần thanh toán thêm.</p>
  </div>;
  const renew = school && <Link to="/school/billing">Gia hạn gói</Link>;
  if (!plan.canPerformWriteOperations) return <div role="status" className="license-notice">
    <p>{school
      ? "Gói của trường đã hết hiệu lực nên hiện chỉ xem được, chưa thêm hoặc sửa được."
      : "Gói của trường đã hết hiệu lực nên chưa tạo được mô phỏng bằng AI. Các chức năng khác vẫn dùng bình thường."} {renew}</p>
  </div>;
  const key = `${user.id}:${user.schoolId}:${plan.daysUntilExpiry}`;
  if (!plan.showRenewalBanner || dismissed === key) return null;
  return <div aria-live="polite" aria-atomic="true" className="license-notice">
    <p>Gói của trường còn {plan.daysUntilExpiry} ngày. {renew}</p>
    <button type="button" aria-label="Đóng thông báo gói" title="Đóng thông báo" onClick={() => setDismissed(key)}>
      <svg aria-hidden="true" viewBox="0 0 16 16" focusable="false"><path d="M3.5 3.5l9 9m0-9-9 9" /></svg>
    </button>
  </div>;
}
