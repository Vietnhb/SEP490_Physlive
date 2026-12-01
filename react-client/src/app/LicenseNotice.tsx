import { useResource } from "../shared/hooks/operationsData";
import { useState } from "react";
import { type LicenseStatus } from "../features/account/api/userApi";
import { useSessionStore } from "../shared/auth/sessionStore";
import { isAccountSuspended } from "../shared/auth/permissions";

export default function LicenseNotice() {
  const user = useSessionStore(state => state.user);
  const suspended = isAccountSuspended(user);
  const { data: license } = useResource<LicenseStatus>("/user/me/license", Boolean(user?.schoolId) && !suspended);
  const [dismissedLicenseNoticeKey, setDismissedLicenseNoticeKey] = useState("");
  const effectiveLicense = user?.schoolId && !suspended ? license : null;
  let licenseNoticeKey = "";
  if (effectiveLicense) {
    const state = effectiveLicense.canPerformWriteOperations ? "renewal:" + effectiveLicense.daysUntilExpiry : "inactive";
    licenseNoticeKey = `${user?.id}:${user?.schoolId}:${state}`;
  }

  return <>      {user?.schoolId && effectiveLicense && (!effectiveLicense.canPerformWriteOperations || effectiveLicense.showRenewalBanner) && licenseNoticeKey !== dismissedLicenseNoticeKey &&
        <div aria-live="polite" aria-atomic="true" className="license-notice">
          <p>
            {effectiveLicense.canPerformWriteOperations
              ? `License của trường còn ${effectiveLicense.daysUntilExpiry} ngày.`
              : "Trường chưa có license hiệu lực. Bạn có thể xem dữ liệu, vui lòng liên hệ quản lý trường để gia hạn."}
          </p>
          <button
            type="button"
            aria-label="Đóng thông báo license"
            title="Đóng thông báo"
            onClick={() => setDismissedLicenseNoticeKey(licenseNoticeKey)}
          >
            <svg aria-hidden="true" viewBox="0 0 16 16" focusable="false">
              <path d="M3.5 3.5l9 9m0-9-9 9" />
            </svg>
          </button>
        </div>}
</>;
}
