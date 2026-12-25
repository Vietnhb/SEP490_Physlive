import { PageLoading } from "../../../shared/ui/Shimmer";
import { Navigate, useSearchParams } from "react-router-dom";
import { useResource } from "../../../shared/hooks/operationsData";
import type { Assignment } from "../../../shared/types/physlive";

/**
 * The old "Bài tập đã giao" address. Assignments now live in their class (tab "Bài tập & chấm bài"),
 * so a link to one assignment opens its class on it, and the bare address opens the class list.
 */
export default function TeacherAssignmentsRedirect() {
  const [params] = useSearchParams();
  const wanted = params.get("assignment");
  const work = useResource<Assignment[]>("/assignments/mine/teacher", Boolean(wanted));
  if (!wanted) return <Navigate replace to="/lab/classes" />;
  if (work.loading) return <PageLoading />;
  const assignment = work.data?.find(item => item.id === wanted);
  return <Navigate replace to={assignment?.classId ? `/lab/classes/${assignment.classId}?tab=assignments&assignment=${encodeURIComponent(assignment.id)}` : "/lab/classes"} />;
}
