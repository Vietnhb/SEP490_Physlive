import { ShimmerBlock, ShimmerText } from "../../../shared/ui/Shimmer";
import { StudentRecentResults } from "../components/StudentRecentResults";
import { StudentLearningResults } from "../components/StudentLearningInsights";
import { lazy, Suspense, useEffect, type ReactNode } from "react";
import { Outlet, useLocation, useNavigate, useOutletContext, useSearchParams } from "react-router-dom";
import { AssignmentList } from "../components/StudentAssignmentList";
import { StudentClassOverview } from "../components/StudentClassOverview";
import { StudentJourney } from "../components/StudentJourney";
import { StudentUpNext } from "../components/StudentUpNext";
import { NoticeToast } from "../../../shared/ui/NoticeToast";
import { usePageBreadcrumb } from "../../../shared/layout/PageBreadcrumbContext";
const workbench = () => import("../components/StudentAssignmentWorkbench");
const AssignmentWorkbench = lazy(() => workbench().then(module => ({ default: module.AssignmentWorkbench })));
const ResourceDiscovery = lazy(() => import("../../library/components/ResourceDiscovery").then(module => ({ default: module.ResourceDiscovery })));
import { useAssignmentPractice } from "../hooks/useAssignmentPractice";
import { useStudentResources } from "../hooks/useStudentResources";
import { useSessionStore } from "../../../shared/auth/sessionStore";
import type { Assignment } from "../../../shared/types/physlive";
import type { User } from "../../../shared/auth/types";
import AppSidebarLayout, { type SidebarGroup } from "../../../shared/layout/AppSidebar";
import "./student-workspace.css";

type StudentContext = {
  user: User | null;
  practice: ReturnType<typeof useAssignmentPractice>;
  resources: ReturnType<typeof useStudentResources>;
};
const useStudent = () => useOutletContext<StudentContext>();

/** One data load for the whole student area; pages read it through the outlet context. */
function StudentArea({ user }: Readonly<{ user: User | null }>) {
  const practice = useAssignmentPractice(user?.id);
  const { pathname } = useLocation();
  const waiting = practice.pending > 0;
  useEffect(() => {
    if (!waiting) return;
    // the player is fetched while the list is read, so an assignment opens without waiting for it
    const later = globalThis.setTimeout(() => { workbench().catch(cause => { console.warn("The workbench will be fetched when it is opened", cause); }); }, 1000);
    return () => globalThis.clearTimeout(later);
  }, [waiting]);
  const resources = useStudentResources(user?.id, pathname === "/student/community");
  const groups: SidebarGroup[] = [
    { items: [{ to: "/student", label: "Tổng quan", icon: "grid", end: true }] },
    { label: "Học tập", items: [
      { to: "/student/assignments", label: "Bài tập", title: "Bài tập được giao", icon: "book", badge: practice.pending },
      { to: "/student/community", label: "Kho cộng đồng", icon: "atom" },
    ] },
  ];
  return <AppSidebarLayout subtitle="Học tập" home="/student" groups={groups} contentClassName="student-area">
    <Outlet context={{ user, practice, resources } satisfies StudentContext} />
  </AppSidebarLayout>;
}

export default function StudentLayout() {
  const user = useSessionStore(state => state.user);
  return <StudentArea key={user?.id ?? "guest"} user={user} />;
}

function StudentPage({ layout, children }: Readonly<{ layout: "assigned" | "library"; children: ReactNode }>) {
  return <div className={`main student-main student-workspace student-layout-${layout}`}><div className="modern-container">{children}</div></div>;
}

export function StudentHomePage() {
  const { user, practice, resources } = useStudent();
  const navigate = useNavigate();
  const open = (assignment: Assignment) => { void navigate(`/student/assignments?bai=${encodeURIComponent(assignment.id)}`); };
  const all = () => { void navigate("/student/assignments"); };
  const explore = () => { void navigate("/student/community"); };
  const status = () => {
    if (practice.list.loading) return <ShimmerText width="16em" label="Đang tải bài tập của bạn…" />;
    if (practice.list.error) return "Chưa tải được bài tập.";
    return practice.pending ? `Hôm nay bạn có ${practice.pending} bài cần làm.` : "Hôm nay bạn không có bài nào cần làm.";
  };
  return <StudentPage layout="assigned">
    <StudentClassOverview
      studentName={user?.fullName || "bạn"}
      classes={resources.classes}
      loading={resources.classesLoading}
      classesError={resources.classesError}
      status={status()}
      onRetryClasses={() => void resources.loadClasses()}
      onExplore={explore}
      upNext={<StudentUpNext {...practice.list} onSelect={open} onAll={all} onExplore={explore} />}
      journey={<StudentJourney {...practice.list} onAll={all} />}
      results={<StudentRecentResults {...practice.list} onSelect={open} />}
      scores={<StudentLearningResults {...practice.list} onSelect={open} />}
    />
  </StudentPage>;
}

/**
 * The open assignment lives in the address (?bai=<id>): a reload keeps it open, the browser's back button
 * returns to the list and a link to one assignment can be shared or bookmarked.
 */
export function StudentAssignmentsPage() {
  const { practice } = useStudent();
  const [params, setParams] = useSearchParams();
  const wanted = params.get("bai");
  const openId = practice.workbench?.assignment.id ?? null;
  const { assignments, close, list } = practice;
  const select = list.onSelect;
  useEffect(() => {
    if (wanted === openId) { return; }
    if (!wanted) { if (openId) { close(); } return; }
    const item = assignments.find(assignment => assignment.id === wanted);
    if (item) select(item);
  }, [wanted, openId, assignments, close, select]);
  // work already open stays open when the teacher closes it; a link to work no longer given leads to the list
  const missing = Boolean(wanted && wanted !== openId && !list.loading && !list.error && !assignments.some(assignment => assignment.id === wanted));
  const gone = Boolean((useLocation().state as { gone?: boolean } | null)?.gone);
  useEffect(() => { if (missing) setParams({}, { replace: true, state: { gone: true } }); }, [missing, setParams]);
  const workbench = practice.workbench?.assignment.id === wanted
    ? { ...practice.workbench, onBack: () => setParams({}) } : null;
  // the open assignment's title becomes the last breadcrumb, after "Bài tập được giao"
  const setBreadcrumb = usePageBreadcrumb();
  const openTitle = workbench?.assignment.title;
  useEffect(() => { setBreadcrumb(openTitle); }, [openTitle, setBreadcrumb]);
  useEffect(() => () => setBreadcrumb(), [setBreadcrumb]);
  const opening = <ShimmerBlock height={480} label="Đang mở bài tập…" />;
  const renderWorkbench = () => {
    if (workbench) return <Suspense fallback={opening}><AssignmentWorkbench {...workbench} /></Suspense>;
    if (wanted && !missing && !list.error) return opening;
    return <AssignmentList {...list} onSelect={assignment => setParams({ bai: assignment.id })} />;
  };
  return <StudentPage layout="assigned">
    <NoticeToast message={gone ? "Bài này đã đóng hoặc không còn được giao cho bạn." : ""} tone="error" duration={7000} onDismiss={() => setParams(params, { replace: true })} />
    {renderWorkbench()}
  </StudentPage>;
}

export function StudentCommunityPage() {
  const { practice, resources } = useStudent();
  return <StudentPage layout="library"><ResourceDiscovery {...resources.discovery} studentDesign vectors={practice.vectors} /></StudentPage>;
}
