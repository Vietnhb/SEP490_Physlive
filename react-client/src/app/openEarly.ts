/**
 * The code of the page at this address, asked for as the app starts. Without it a page arrives in three steps (the app, then
 * its area, then the page), each behind a placeholder; the routes themselves stay in AppRoutes.
 */
const AREAS: readonly [prefix: string, load: () => Promise<unknown>][] = [
  ["/school", () => import("../features/school/layout/SchoolLayout")],
  ["/manager", () => import("../features/management/layout/AdminLayout")],
  ["/admin", () => import("../features/account/pages/AdminArea")],
  ["/reviewer", () => import("../features/reviewer/pages/ReviewerConsole")],
  ["/student", () => import("../features/assignments/pages/StudentAssignments")],
  ["/teacher", () => import("../features/assignments/pages/TeacherArea")],
  ["/lab", () => import("../features/assignments/pages/TeacherArea")],
  ["/workspace", () => import("../features/assignments/pages/TeacherArea")],
  ["/assignments/workspace", () => import("../features/assignments/pages/TeacherArea")],
];

const PAGES: Readonly<Record<string, () => Promise<unknown>>> = {
  "/school": () => import("../features/school/pages/SchoolDashboard"),
  "/school/users": () => import("../features/account/components/UsersView"),
  "/school/classes": () => import("../features/school/components/SchoolClasses"),
  "/school/import": () => import("../features/school/pages/SchoolImportPage"),
  "/school/appeals": () => import("../features/support/pages/SupportInbox"),
  "/school/reports": () => import("../features/school/pages/SchoolReports"),
  "/school/billing": () => import("../features/billing/pages/SchoolBilling"),
  "/manager": () => import("../features/management/pages/OverviewView"),
  "/manager/users": () => import("../features/account/components/UsersView"),
  "/manager/schools": () => import("../features/school/pages/SchoolsView"),
  "/manager/plans": () => import("../features/billing/pages/PlansView"),
  "/manager/support": () => import("../features/support/pages/SupportInbox"),
  "/manager/customer-usage": () => import("../features/management/pages/CustomerUsageReport"),
  "/manager/emails": () => import("../features/management/pages/CustomerEmailInbox"),
  "/manager/payments": () => import("../features/billing/pages/AdminPayments"),
  "/manager/curriculum": () => import("../features/curriculum/pages/CurriculumView"),
  "/manager/validation": () => import("../features/management/pages/ValidationView"),
  "/admin/users": () => import("../features/account/pages/AdminDirectory"),
  "/admin/quick-examples": () => import("../features/account/pages/AdminQuickExamples"),
  "/teacher": () => import("../features/assignments/pages/TeacherDashboard"),
  "/lab/classes": () => import("../features/assignments/pages/TeacherClassesPage"),
  "/lab/library": () => import("../features/library/pages/TeacherLibrary"),
  "/lab/community": () => import("../features/library/pages/TeacherCommunity"),
  "/lab/department": () => import("../features/school/pages/TeacherDepartment"),
  "/workspace": () => import("../features/simulation/pages/SimulationWorkspace"),
  "/assignments/workspace": () => import("../features/assignments/pages/AssignmentWorkspace"),
  "/profile": () => import("../features/account/pages/ProfilePage"),
  "/support": () => import("../features/support/pages/MySupport"),
};

/** Only a head start: a file that fails here is asked for again, and reported, by the route that needs it. */
export function openEarly(pathname: string) {
  const area = AREAS.find(([prefix]) => pathname === prefix || pathname.startsWith(prefix + "/"));
  for (const load of [area?.[1], PAGES[pathname]]) load?.().catch(() => undefined);
}
