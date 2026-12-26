import { ShimmerRows } from "../../../shared/ui/Shimmer";
import type { ReactNode } from "react";
import { Button, Text } from "@radix-ui/themes";
import { motion, useReducedMotion } from "motion/react";
import type { StudentClassSummary } from "../../school/api/schoolApi";
import { PhysicsPoster } from "../../library/components/PhysicsPoster";
import LearningIcon from "../../../shared/ui/LearningIcon";
import s from "./StudentHome.module.css";

type Props = {
  studentName: string;
  classes: StudentClassSummary[];
  loading: boolean;
  classesError: string;
  /** One sentence on where the student stands today. */
  status: ReactNode;
  onRetryClasses: () => void;
  onExplore: () => void;
  /** The assignment to open now, large, and the ones after it. */
  upNext: ReactNode;
  journey: ReactNode;
  results: ReactNode;
  scores: ReactNode;
};

/** Vietnamese names end with the given name, the one people are called by. */
const givenName = (fullName: string) => fullName.trim().split(/\s+/).at(-1) || "bạn";

export function StudentClassOverview({ studentName, classes, loading, classesError, status, onRetryClasses, onExplore, upNext, journey, results, scores }: Readonly<Props>) {
  const reducedMotion = useReducedMotion();
  const renderClasses = () => {
    if (loading) return <div className={s.waiting}><ShimmerRows rows={1} thumb={{ width: 52, height: 52 }} label="Đang tải thông tin lớp…" /></div>;
    if (classesError) return <p role="alert" style={{ margin: 0, color: "var(--ink-2)", fontSize: 14.5 }}>Chưa tải được lớp của bạn. <Button variant="ghost" onClick={onRetryClasses}>Thử lại</Button></p>;
    if (classes.length === 0) return <p className={s.quiet}>Bạn chưa được xếp vào lớp học.</p>;
    return <ul className={s.classList}>{classes.map(item => <li key={item.id}>
      <span className={s.classBadge} aria-hidden="true">{item.gradeLevel}</span>
      <div>
        <h3>{item.name}</h3>
        <p>{[item.subject, `${item.classmateCount} bạn cùng lớp`, item.schoolYear].filter(Boolean).join(" · ")}</p>
        <p>{item.teachers.length ? <>Giáo viên: <strong>{item.teachers.map(teacher => teacher.fullName).join(", ")}</strong></> : "Chưa phân công giáo viên"}</p>
      </div>
    </li>)}</ul>;
  };
  return <motion.div className={s.home} initial={reducedMotion ? false : { opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: .25 }}>
    <header className={s.greeting}><h1>Chào {givenName(studentName)}</h1><p>{status}</p></header>
    {upNext}
    {journey}
    <div className={s.columns}>
      <div className={s.column}>{results}</div>
      <div className={s.column}>
        {scores}
        <section className={s.panel} aria-labelledby="student-classes-title">
          <h2 id="student-classes-title">Lớp của tôi</h2>
          {renderClasses()}
        </section>
        <button type="button" className={s.explore} onClick={onExplore}>
          <span className={s.explorePoster}><PhysicsPoster kind="wave" tone="solid" /></span>
          <span className={s.exploreText}><strong>Kho cộng đồng</strong><Text as="span" size="2">Mở thử những hiện tượng ngoài bài tập được giao.</Text></span>
          <LearningIcon name="arrow" />
        </button>
      </div>
    </div>
  </motion.div>;
}
