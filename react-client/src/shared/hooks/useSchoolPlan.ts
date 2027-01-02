import { isAccountSuspended } from "../auth/permissions";
import { useSessionStore } from "../auth/sessionStore";
import { useResource } from "./operationsData";

type Plan = { canPerformWriteOperations: boolean; showRenewalBanner: boolean; daysUntilExpiry: number; startsOn?: string | null };

/** The plan of the account's school, for those it concerns: the school itself and its teachers. */
export function useSchoolPlan() {
  const user = useSessionStore(state => state.user);
  const concerned = Boolean(user?.schoolId) && user?.role !== "STUDENT" && !isAccountSuspended(user);
  return useResource<Plan>("/user/me/license", concerned).data;
}

/** The day the plan begins while it is still to come: until then everyone of the school, students too, only looks. */
export function usePlanStartsOn() {
  const known = useSessionStore(state => state.user?.planStartsOn);
  const plan = useSchoolPlan();
  const day = plan ? plan.startsOn : known;
  // the page may have been open since before that day
  return day && day > new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Ho_Chi_Minh" }) ? day : null;
}

/** Without a plan in force teachers cannot make simulations with AI, and the school changes nothing until it renews. */
export const usePlanEnded = () => useSchoolPlan()?.canPerformWriteOperations === false;
