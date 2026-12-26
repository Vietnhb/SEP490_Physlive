import FallbackHeading from "../../../shared/layout/FallbackHeading";
import { lazy, Suspense } from "react";
import { PageLoading } from "../../../shared/ui/Shimmer";
import { Link } from "react-router-dom";
import LearningHeader from "../../../shared/layout/LearningHeader";
import "../../simulation/styles/learning.css";

const Assignments = lazy(() => import("./Assignments"));

/** Giving work: the composer inside the teacher shell, or what to do for someone who cannot teach. */
export default function AssignmentWorkspace({ embedded = false }: Readonly<{ embedded?: boolean }>) {
  if (embedded) return <Suspense fallback={<PageLoading />}><FallbackHeading title="Giao bài mới" /><Assignments /></Suspense>;
  return (
    <div className="learning-app">
      <LearningHeader />
      <FallbackHeading title="Giao bài" />
      <main className="learn-empty">
        <h1>Giao bài cho học sinh</h1>
        <p>Đăng nhập bằng tài khoản giáo viên để tạo bài giao.</p>
        <Link to="/login">Đăng nhập</Link>
      </main>
    </div>
  );
}
