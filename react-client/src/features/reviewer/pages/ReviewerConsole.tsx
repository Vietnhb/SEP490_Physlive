import { lazy, Suspense } from "react";
import { Navigate, Outlet, useNavigate, useOutletContext, useParams, useSearchParams } from "react-router-dom";
import { Card, Heading, Text } from "@radix-ui/themes";
import { useResource } from "../../../shared/hooks/operationsData";
import { useSessionStore } from "../../../shared/auth/sessionStore";
import AppSidebarLayout, { type SidebarGroup } from "../../../shared/layout/AppSidebar";
import { reviewerAccess, type ReviewerAccess, type ReviewerView } from "../model/reviewerAccess";
import { ReviewerIcon } from "../components/ReviewerKit";
import { ReviewerOverview } from "../components/ReviewerOverview";
const ContentModeration = lazy(() => import("../components/ContentModeration").then(module => ({ default: module.ContentModeration })));
const TopicsWorkspace = lazy(() => import("../components/TopicsWorkspace").then(module => ({ default: module.TopicsWorkspace })));
const LawGapsDesk = lazy(() => import("../components/LawGapsDesk").then(module => ({ default: module.LawGapsDesk })));
const ComplaintsDesk = lazy(() => import("../components/ComplaintsDesk").then(module => ({ default: module.ComplaintsDesk })));
const ReviewerAiUsageDesk = lazy(() => import("../components/ReviewerAiUsageDesk").then(module => ({ default: module.ReviewerAiUsageDesk })));
const ReviewerSandboxLibraryDesk = lazy(() => import("../components/ReviewerSandboxLibraryDesk").then(module => ({ default: module.ReviewerSandboxLibraryDesk })));
import "../styles/reviewer.css";
import "../../support/styles/complaints.css";

/** Older links used ?view= / ?tab=; send them to the matching route. */
const LEGACY: Record<string, string> = { overview: "", moderation: "moderation", library: "moderation", topics: "topics", schemas: "topics", modules: "topics", benchmarks: "", gaps: "gaps" };
const pathOf = (view: ReviewerView) =>
  view === "overview" ? "/reviewer" : `/reviewer/${view}`;

type ReviewerContext = { access: ReviewerAccess };
const useReviewer = () => useOutletContext<ReviewerContext>();

/** REVIEWER area (also open to MANAGER). The sidebar shows only what the account was granted. */
export default function ReviewerLayout() {
  const user = useSessionStore(state => state.user);
  const [params] = useSearchParams();
  const access = reviewerAccess(user);
  const pendingResource = useResource<{ PENDING?: number }>("/reviewer/library/counts", access.canReview);
  const pending = pendingResource.data?.PENDING ?? 0;
  const canHandleComplaints = !access.isManager && (access.canEdit || access.canReview);
  const complaintsResource = useResource<{ open?: number; read?: number }>("/support/complaints/counts", canHandleComplaints);
  const openComplaints = (complaintsResource.data?.open ?? 0) + (complaintsResource.data?.read ?? 0);
  const gapsResource = useResource<{ OPEN?: number }>("/reviewer/law-gaps/counts", access.canEdit);
  const openGaps = gapsResource.data?.OPEN ?? 0;

  const legacy = params.get("view") ?? params.get("tab");
  if (legacy !== null && legacy in LEGACY) return <Navigate to={LEGACY[legacy] ? `/reviewer/${LEGACY[legacy]}` : "/reviewer"} replace />;

  const groups: SidebarGroup[] = [{ items: [{ to: "/reviewer", label: "Việc cần làm", icon: "grid", end: true }] }];
  if (access.canReview) groups.push({ label: "Kiểm duyệt nội dung", items: [{ to: "/reviewer/moderation", label: "Mô phỏng chờ duyệt", icon: "shield", badge: pending }] });
  if (canHandleComplaints) groups.push({ label: "Hỗ trợ giáo viên", items: [{ to: "/reviewer/complaints", label: "Khiếu nại mô phỏng", icon: "message", badge: openComplaints }] });
  if (access.canEdit) groups.push({ label: "Biên soạn dữ liệu chuẩn", items: [
    { to: "/reviewer/topics", label: "Chủ đề vật lý", icon: "atom" },
    { to: "/reviewer/gaps", label: "Định luật cần rà soát", icon: "chart", badge: openGaps },
    { to: "/reviewer/sandbox-simulations", label: "Mô phỏng thử nghiệm", icon: "shield" },
    { to: "/reviewer/ai-usage", label: "Token AI nội bộ", icon: "chart" },
  ] });
  if (access.isManager) groups.push({ label: "Vận hành", items: [{ to: "/manager", label: "Về trang vận hành", icon: "back" }] });

  return <AppSidebarLayout id="reviewer" subtitle="Kiểm duyệt" home="/reviewer" groups={groups} contentClassName="reviewer-academic reviewer-page" accountPlacement="topbar">
    {access.canEdit || access.canReview
      ? <Outlet context={{ access } satisfies ReviewerContext} />
      : <div className="reviewer-blocked"><Card size="4"><span className="reviewer-empty-icon"><ReviewerIcon name="lock" size={28} /></span>
          <Heading as="h1" size="5" mt="3">Tài khoản chưa được cấp quyền</Heading>
          <Text as="p" color="gray" mt="2">Tài khoản kiểm duyệt cần ít nhất một quyền: <strong>kiểm duyệt nội dung</strong> hoặc <strong>biên soạn dữ liệu chuẩn</strong>. Hãy liên hệ bộ phận vận hành để được cấp quyền.</Text>
        </Card></div>}
  </AppSidebarLayout>;
}

export function ReviewerHomePage() {
  const { access } = useReviewer();
  const navigate = useNavigate();
  const name = useSessionStore(state => state.user?.fullName);
  return <ReviewerOverview access={access} name={name} onOpen={view => navigate(pathOf(view))} />;
}

export function ReviewerModerationPage() {
  const { access } = useReviewer();
  return access.canReview ? <Suspense fallback={<p aria-live="polite" aria-atomic="true">Đang tải…</p>}><ContentModeration /></Suspense> : <Navigate to="/reviewer" replace />;
}

export function ReviewerTopicsPage() {
  const { access } = useReviewer();
  const { section } = useParams();
  if (!access.canEdit) return <Navigate to="/reviewer" replace />;
  if (section) return <Navigate to="/reviewer/topics" replace />;
  return <Suspense fallback={<p aria-live="polite" aria-atomic="true">Đang tải…</p>}><TopicsWorkspace /></Suspense>;
}

export function ReviewerComplaintsPage() {
  const { access } = useReviewer();
  if (access.isManager) return <Navigate to="/manager/support?kind=COMPLAINT" replace />;
  return access.canEdit || access.canReview ? <Suspense fallback={<p aria-live="polite" aria-atomic="true">Đang tải…</p>}><ComplaintsDesk canEdit={access.canEdit} /></Suspense> : <Navigate to="/reviewer" replace />;
}

export function ReviewerGapsPage() {
  const { access } = useReviewer();
  return access.canEdit ? <Suspense fallback={<p aria-live="polite" aria-atomic="true">Đang tải…</p>}><LawGapsDesk /></Suspense> : <Navigate to="/reviewer" replace />;
}

export function ReviewerAiUsagePage() {
  const { access } = useReviewer();
  return access.canEdit || access.isManager ? <Suspense fallback={<p aria-live="polite" aria-atomic="true">Đang tải…</p>}><ReviewerAiUsageDesk /></Suspense> : <Navigate to="/reviewer" replace />;
}

export function ReviewerSandboxLibraryPage() {
  const { access } = useReviewer();
  return access.canEdit ? <Suspense fallback={<p aria-live="polite" aria-atomic="true">Đang tải…</p>}><ReviewerSandboxLibraryDesk /></Suspense> : <Navigate to="/reviewer" replace />;
}
