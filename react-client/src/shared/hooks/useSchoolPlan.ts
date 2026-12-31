import { isAccountSuspended } from "../auth/permissions";
import { useSessionStore } from "../auth/sessionStore";
import { useResource } from "./operationsData";

type Plan = { upcomingStart?: string | null; canPerformWriteOperations: boolean; showRenewalBanner: boolean; daysUntilExpiry: number };

/** The plan of the account's school, for those it concerns: the school itself and its teachers. */
export function useSchoolPlan() {
  const user = useSessionStore(state => state.user);
  const concerned = Boolean(user?.schoolId) && user?.role !== "STUDENT" && !isAccountSuspended(user);
  return useResource<Plan>("/user/me/license", concerned).data;
}

/** Without a plan in force teachers cannot make simulations with AI, and the school changes nothing until it renews. */
export const usePlanEnded = () => useSchoolPlan()?.canPerformWriteOperations === false;
