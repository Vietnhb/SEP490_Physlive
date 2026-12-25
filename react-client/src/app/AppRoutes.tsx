import { lazy, Suspense, useLayoutEffect, useRef, type ReactElement } from "react";
import { Navigate, Route, Routes, useLocation, useNavigationType } from "react-router-dom";
import { useSessionStore } from "../shared/auth/sessionStore";
import type { User } from "../shared/auth/types";
import { isStudentRole, ROLE_NAMES, LEARNING_MANAGER_ROLES, CONTENT_REVIEW_ROLES, APPLICATION_ROLES } from "../shared/auth/roles";
import { canTeach, canUseSupport, isAccountSuspended, isDepartmentHead, userHome } from "../shared/auth/permissions";
import RequireAccess from "./RequireAccess";
import NotFoundPage from "./NotFoundPage";
import AccountSuspendedBanner from "../features/account/components/AccountSuspendedBanner";
import RouteLoading from "./RouteLoading";
import { inAndroidApp } from "../shared/lib/appShell";
import { getToken } from "../shared/lib/token";
import { landingPath } from "../features/auth/model/landing";

const AdminDirectory = lazy(() => import("../features/account/pages/AdminDirectory"));
const MySupport = lazy(() => import("../features/support/pages/MySupport"));
const Admin = lazy(() => import("../features/management/pages/OverviewView").then(module => ({ default: module.OverviewView })));
const SupportInbox = lazy(() => import("../features/support/pages/SupportInbox"));
const AdminLayout = lazy(() => import("../features/management/layout/AdminLayout"));
const ManagedSchoolAccounts = lazy(() => import("../features/school/pages/ManagedSchoolAccounts"));
const UserAccounts = lazy(() => import("../features/account/components/UsersView").then(module => ({ default: module.UsersView })));
const AdminSchools = lazy(() => import("../features/school/pages/SchoolsView").then(module => ({ default: module.SchoolsView })));
const AdminPlans = lazy(() => import("../features/billing/pages/PlansView").then(module => ({ default: module.PlansView })));
const AdminCurriculum = lazy(() => import("../features/curriculum/pages/CurriculumView").then(module => ({ default: module.CurriculumView })));
const AdminValidation = lazy(() => import("../features/management/pages/ValidationView").then(module => ({ default: module.ValidationView })));
const AdminPayments = lazy(() => import("../features/billing/pages/AdminPayments"));
const Home = lazy(() => import("../features/public/pages/Home"));
const CommunityLibrary = lazy(() => import("../features/library/pages/CommunityLibrary"));
const Login = lazy(() => import("../features/auth/pages/Login"));
const GoogleCallback = lazy(() => import("../features/auth/pages/GoogleCallback"));
const ForcedPasswordChange = lazy(() => import("../features/auth/pages/ForcedPasswordChange"));
const reviewerModule = () => import("../features/reviewer/pages/ReviewerConsole");
const Reviewer = lazy(reviewerModule);
const ReviewerHome = lazy(() => reviewerModule().then(module => ({ default: module.ReviewerHomePage })));
const ReviewerModeration = lazy(() => reviewerModule().then(module => ({ default: module.ReviewerModerationPage })));
const ReviewerTopics = lazy(() => reviewerModule().then(module => ({ default: module.ReviewerTopicsPage })));
const ReviewerComplaints = lazy(() => reviewerModule().then(module => ({ default: module.ReviewerComplaintsPage })));
const ReviewerGaps = lazy(() => reviewerModule().then(module => ({ default: module.ReviewerGapsPage })));
const ReviewerAiUsage = lazy(() => reviewerModule().then(module => ({ default: module.ReviewerAiUsagePage })));
const ReviewerSandboxLibrary = lazy(() => reviewerModule().then(module => ({ default: module.ReviewerSandboxLibraryPage })));
const adminAreaModule = () => import("../features/account/pages/AdminArea");
const AdminQuickExamples = lazy(() => import("../features/account/pages/AdminQuickExamples"));
const AdminArea = lazy(adminAreaModule);
const AdminOverview = lazy(() => adminAreaModule().then(module => ({ default: module.AdminOverviewPage })));
const Signup = lazy(() => import("../features/auth/pages/Signup"));
const SchoolPaymentResult = lazy(() => import("../features/billing/pages/SchoolPaymentResult"));
const SchoolBilling = lazy(() => import("../features/billing/pages/SchoolBilling"));
const SchoolClasses = lazy(() => import("../features/school/components/SchoolClasses"));
const DepartmentClassPage = lazy(() => import("../features/school/pages/DepartmentClassPage"));
const SchoolClassDetailPage = lazy(() => import("../features/school/pages/SchoolClassDetailPage"));
const SchoolImportPage = lazy(() => import("../features/school/pages/SchoolImportPage"));
const SchoolReports = lazy(() => import("../features/school/pages/SchoolReports"));
const SchoolLayout = lazy(() => import("../features/school/layout/SchoolLayout"));
const SchoolDashboard = lazy(() => import("../features/school/pages/SchoolDashboard"));
const Curriculum = lazy(() => import("../features/curriculum/pages/Curriculum"));
const Workspace = lazy(() => import("../features/simulation/pages/SimulationWorkspace"));
const AssignmentWorkspace = lazy(() => import("../features/assignments/pages/AssignmentWorkspace"));
const teacherAreaModule = () => import("../features/assignments/pages/TeacherArea");
const TeacherArea = lazy(teacherAreaModule);
const TeacherThemed = lazy(() => teacherAreaModule().then(module => ({ default: module.TeacherThemed })));
const TeacherComplaints = lazy(() => teacherAreaModule().then(module => ({ default: module.TeacherComplaintsPage })));
const CustomerEmailInbox = lazy(() => import("../features/management/pages/CustomerEmailInbox"));
const CustomerUsageReport = lazy(() => import("../features/management/pages/CustomerUsageReport"));
const TeacherDashboard = lazy(() => import("../features/assignments/pages/TeacherDashboard"));
const TeacherLibrary = lazy(() => import("../features/library/pages/TeacherLibrary"));
const TeacherCommunity = lazy(() => import("../features/library/pages/TeacherCommunity"));
const TeacherDepartment = lazy(() => import("../features/school/pages/TeacherDepartment"));
const TeacherClassReport = lazy(() => import("../features/assignments/pages/TeacherClassReport"));
const TeacherClasses = lazy(() => import("../features/assignments/pages/TeacherClassesPage"));
const TeacherAssignmentsRedirect = lazy(() => import("../features/assignments/pages/TeacherAssignmentsRedirect"));
const studentModule = () => import("../features/assignments/pages/StudentAssignments");
const StudentArea = lazy(studentModule);
const StudentHome = lazy(() => studentModule().then(module => ({ default: module.StudentHomePage })));
const StudentTasks = lazy(() => studentModule().then(module => ({ default: module.StudentAssignmentsPage })));
const StudentCommunity = lazy(() => studentModule().then(module => ({ default: module.StudentCommunityPage })));
const ProfilePage = lazy(() => import("../features/account/pages/ProfilePage"));
const SiteInfo = lazy(() => import("../features/public/pages/SiteInfo"));


/** A school whose plan is unpaid may only pay, ask for support, or see the payment result. */
function billingOnly(user: User | null, pathname: string) {
  return user?.role === ROLE_NAMES.SCHOOL
    && user.billingRequired === true
    && pathname !== "/school/billing"
    && pathname !== "/support"
    && pathname !== "/signup/payment-result";
}

/** Where a signed-in account has to go before it may open this path, or null when it may stay. */
function forcedPath(user: User | null, pathname: string, search: string): string | null {
  const suspended = isAccountSuspended(user);
  if (suspended && pathname !== "/support") return "/support";
  if (!suspended && user?.mustChangePassword && pathname !== "/change-password") return "/change-password";
  if (!user?.mustChangePassword && pathname === "/change-password" && user) return userHome(user);
  if (user && pathname === "/support" && !canUseSupport(user)) return userHome(user);
  const inAdmin = pathname === "/admin" || pathname.startsWith("/admin/");
  if (user?.role === ROLE_NAMES.MANAGER && inAdmin) return `${pathname.replace(/^\/admin/, '/manager')}${search}`;
  if (user?.role === ROLE_NAMES.ADMIN && !inAdmin && !["/", "/profile", "/change-password"].includes(pathname)) return "/admin";
  if (billingOnly(user, pathname) && !user?.mustChangePassword) return "/school/billing";
  return null;
}

/**
 * A page opened from a link starts at its top: the window keeps its place between routes, so a link followed from the end
 * of a long page opened the next one at its end. Back and Forward keep the place the browser remembers.
 */
function useOpenAtTop(pathname: string, hash: string) {
  const type = useNavigationType();
  const shown = useRef(pathname);
  useLayoutEffect(() => {
    if (shown.current === pathname) return;
    shown.current = pathname;
    if (type !== "POP" && !hash) globalThis.scrollTo(0, 0);
  }, [pathname, hash, type]);
}

export default function AppRoutes({ authReady }: Readonly<{ authReady: boolean }>) {
  const { pathname, search, hash } = useLocation();
  useOpenAtTop(pathname, hash);
  const user = useSessionStore(state => state.user);
  // A STAFF account that is only a department head has no teaching workspace.
  const teachingElement = (element: ReactElement) =>
    user?.role === ROLE_NAMES.STAFF && !canTeach(user) ? <Navigate to={userHome(user)} replace /> : element;
  const workspaceElement = (element: ReactElement) =>
    <RequireAccess ready={authReady} roles={LEARNING_MANAGER_ROLES}>{teachingElement(element)}</RequireAccess>;
  const roleElement = (roles: readonly string[], element: ReactElement) => {
    return <RequireAccess ready={authReady} roles={roles}>{element}</RequireAccess>;
  };
  const assignmentsElement =
    roleElement([ROLE_NAMES.STAFF, ROLE_NAMES.STUDENT],
      isStudentRole(user?.role) ? <Navigate to="/student/assignments" replace /> : teachingElement(<Navigate to={`/assignments/workspace${search}`} replace />));

  const redirect = authReady ? forcedPath(user, pathname, search) : null;
  const headsDepartment = isDepartmentHead(user) && Boolean(user?.schoolId);
  if (redirect) return <Navigate to={redirect} replace />;

  // Only teachers own a library; a student's counterpart is the work assigned to them. Other roles create no
  // simulations, so the path takes them to their own home.
  const libraryPath = () => {
    if (user?.role === ROLE_NAMES.STAFF && canTeach(user)) return "/lab/library";
    if (isStudentRole(user?.role)) return "/student/assignments";
    return userHome(user);
  };
  const pickElement = () => {
    if (authReady) {
      if (user) return <Navigate to={userHome(user)} replace />;
      if (inAndroidApp()) return <Navigate to="/login" replace />;
      return <Home />;
    }
    return <RouteLoading />;
  };
  /** Someone already signed in (Back to this page, an old Google return address) goes to their own home, not to the form. */
  const loginElement = () => {
    if (user) return <Navigate to={landingPath(user)} replace />;
    return !authReady && getToken() ? <RouteLoading /> : <Login />;
  };
  return <Suspense fallback={<RouteLoading />}>
        <AccountSuspendedBanner />
        <Routes>
          {/* Home is the guest landing page; signed-in accounts go to their own area. */}
          {/* the marketing page is for visitors of the website; the app opens on sign-in */}
          <Route path="/" element={pickElement()} />
          <Route path="/change-password" element={<RequireAccess ready={authReady}><ForcedPasswordChange /></RequireAccess>} />
          <Route path="/department" element={roleElement([ROLE_NAMES.STAFF],
            headsDepartment ? <TeacherArea /> : <Navigate to="/assignments" replace />)}>
            <Route index element={canTeach(user) ? <Navigate to="/lab/department" replace /> : <TeacherDepartment />} />
            <Route path="classes/:classId" element={canTeach(user) ? <Navigate to="/lab/department" replace /> : <DepartmentClassPage />} />
          </Route>
          <Route path="/player" element={<Navigate to={`/workspace${search}`} replace />} />
          <Route path="/teacher" element={roleElement([ROLE_NAMES.STAFF], teachingElement(<TeacherArea />))}>
            <Route index element={<TeacherDashboard />} />
          </Route>
          <Route path="/workspace" element={workspaceElement(canTeach(user) ? <TeacherArea mini><Workspace embedded /></TeacherArea> : <Workspace />)} />
          <Route
            path="/assignments/workspace"
            element={workspaceElement(canTeach(user) ? <TeacherArea><AssignmentWorkspace embedded /></TeacherArea> : <AssignmentWorkspace />)}
          />
          <Route
            path="/models"
            element={
              <Navigate
                to={`/assignments/workspace${search}`}
                replace
              />
            }
          />
          <Route path="/lab" element={workspaceElement(<TeacherArea />)}>
            <Route index element={<TeacherAssignmentsRedirect />} />
            <Route path="reports" element={<TeacherClassReport />} />
            <Route path="classes" element={<TeacherClasses />} />
            <Route path="classes/:classId" element={<TeacherClasses />} />
            <Route path="complaints" element={<TeacherThemed><TeacherComplaints /></TeacherThemed>} />
            <Route path="library" element={<TeacherLibrary />} />
            <Route path="community" element={<TeacherThemed><TeacherCommunity /></TeacherThemed>} />
            <Route path="department" element={headsDepartment ? <TeacherDepartment /> : <Navigate to="/lab" replace />} />
            <Route path="department/classes/:classId" element={headsDepartment ? <DepartmentClassPage /> : <Navigate to="/lab" replace />} />
            <Route path="*" element={<NotFoundPage home="/lab" />} />
          </Route>
          {/* Teachers use the library inside their management area, next to submissions and complaints. */}
          <Route path="/library" element={<RequireAccess ready={authReady} roles={APPLICATION_ROLES}><Navigate to={libraryPath()} replace /></RequireAccess>} />
          <Route path="/community" element={authReady ? <CommunityLibrary /> : <RouteLoading />} />
          <Route path="/assignments" element={assignmentsElement} />
          <Route path="/school" element={roleElement([ROLE_NAMES.SCHOOL], user?.schoolId ? <SchoolLayout /> : <Navigate to="/" replace />)}>
            <Route index element={<SchoolDashboard />} />
            <Route path="users" element={user?.schoolId ? <UserAccounts key={user.schoolId} schoolId={user.schoolId} /> : <Navigate to="/" replace />} />
            <Route path="classes" element={<SchoolClasses />} />
            <Route path="classes/:classId" element={<SchoolClassDetailPage />} />
            <Route path="class-management" element={<Navigate to="/school/classes" replace />} />
            <Route path="import" element={<SchoolImportPage />} />
            <Route path="appeals" element={<SupportInbox schoolOnly />} />
            <Route path="reports" element={<SchoolReports />} />
            <Route path="billing" element={<SchoolBilling />} />
            <Route path="*" element={<NotFoundPage home="/school" />} />
          </Route>
          <Route path="/admin" element={roleElement([ROLE_NAMES.ADMIN], <AdminArea />)}>
            <Route index element={<AdminOverview />} />
            <Route path="users" element={<AdminDirectory />} />
            <Route path="quick-examples" element={<AdminQuickExamples />} />
            <Route path="appeals" element={<Navigate to="/admin/users" replace />} />
            <Route path="*" element={<NotFoundPage home="/admin" />} />
          </Route>
          <Route path="/student" element={roleElement([ROLE_NAMES.STUDENT], <StudentArea />)}>
            <Route index element={<StudentHome />} />
            <Route path="assignments" element={<StudentTasks />} />
            <Route path="community" element={<StudentCommunity />} />
            <Route path="*" element={<NotFoundPage home="/student" />} />
          </Route>
          <Route path="/manager" element={roleElement([ROLE_NAMES.MANAGER], <AdminLayout />)}>
            <Route index element={<Admin />} />
            <Route path="users" element={<UserAccounts />} />
            <Route path="support" element={<SupportInbox />} />
            <Route path="customer-usage" element={<CustomerUsageReport />} />
            <Route path="emails" element={<CustomerEmailInbox />} />
            <Route path="feedback" element={<Navigate to="/manager/support?kind=FEEDBACK" replace />} />
            <Route path="messages" element={<Navigate to="/manager/support?kind=MESSAGE" replace />} />
            <Route path="appeals" element={<Navigate to="/manager/support?kind=ACCOUNT" replace />} />
            <Route path="schools" element={<AdminSchools />} />
            <Route path="schools/:schoolId/users" element={<ManagedSchoolAccounts />} />
            <Route path="plans" element={<AdminPlans />} />
            <Route path="payments" element={<AdminPayments />} />
            <Route path="curriculum" element={<AdminCurriculum />} />
            <Route path="validation" element={<AdminValidation />} />
            <Route path="*" element={<NotFoundPage home="/manager" />} />
          </Route>
          <Route path="/reviewer" element={roleElement(CONTENT_REVIEW_ROLES, <Reviewer />)}>
            <Route index element={<ReviewerHome />} />
            <Route path="moderation" element={<ReviewerModeration />} />
            <Route path="topics/:section?" element={<ReviewerTopics />} />
            <Route path="gaps" element={<ReviewerGaps />} />
            <Route path="sandbox-simulations" element={<ReviewerSandboxLibrary />} />
            <Route path="ai-usage" element={<ReviewerAiUsage />} />
            <Route path="history" element={<Navigate to="/reviewer/topics?mode=history" replace />} />
            <Route path="complaints" element={<ReviewerComplaints />} />
            <Route path="*" element={<NotFoundPage home="/reviewer" />} />
          </Route>
          <Route path="/curriculum" element={<RequireAccess ready={authReady} roles={APPLICATION_ROLES}><Curriculum /></RequireAccess>} />
          <Route path="/profile" element={<RequireAccess ready={authReady}><ProfilePage /></RequireAccess>} />
          <Route path="/support" element={<RequireAccess ready={authReady} roles={APPLICATION_ROLES}><MySupport /></RequireAccess>} />
          <Route path="/about" element={<SiteInfo kind="about" />} />
          <Route path="/terms" element={<SiteInfo kind="terms" />} />
          <Route path="/login" element={loginElement()} />
          <Route path="/auth/google" element={<GoogleCallback />} />
          <Route path="/signup" element={<Signup />} />
          <Route path="/signup/payment-result" element={<SchoolPaymentResult />} />
          <Route path="*" element={authReady ? <NotFoundPage home={userHome(user)} /> : <RouteLoading />} />
        </Routes>

  </Suspense>;
}
