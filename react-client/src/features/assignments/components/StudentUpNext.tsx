import LoadFailed from "../../../shared/ui/LoadFailed";
import { ShimmerBlock } from "../../../shared/ui/Shimmer";
import { Button } from "@radix-ui/themes";
import type { Assignment } from "../../../shared/types/physlive";
import { PhysicsPoster } from "../../library/components/PhysicsPoster";
import { AssignmentCover } from "./AssignmentCover";
import LearningIcon from "../../../shared/ui/LearningIcon";
import { useAssignmentClock } from "../../../shared/hooks/useAssignmentClock";
import { activityLabels } from "../model/activityLabels";
import { activityOf, assignmentKind, dueDistance, dueMoment } from "../model/assignmentPresentation";
import { compareStudentWork, studentAssignmentState } from "../model/studentAssignmentState";
import { physicsField } from "../../library/model/physicsTopic";
import s from "./StudentHome.module.css";

type Props = {
  assignments: Assignment[];
  loading: boolean;
  error: string;
  onRefresh: () => void;
  onSelect: (item: Assignment) => void;
  onAll: () => void;
  onExplore: () => void;
};

const FOLLOWING = 3;

/** The one assignment to open now, then the next few; the full list lives on its own page. */
export function StudentUpNext({ assignments, loading, error, onRefresh, onSelect, onAll, onExplore }: Readonly<Props>) {
  const now = useAssignmentClock();
  if (loading) return <div className={s.heroWaiting}><ShimmerBlock height="100%" label="Đang tải bài tập…" /></div>;
  if (error) return <LoadFailed parts={[{ data: undefined, error, refreshing: loading, refresh: onRefresh }]} />;
  const open = assignments.filter(item => studentAssignmentState(item, now).actionable).sort((a, b) => compareStudentWork(a, b, now));
  const [first, ...rest] = open;
  if (!first) return <section className={s.hero} data-field="general" aria-label="Bài cần làm">
    <div className={s.heroText}>
      <h2>{assignments.length ? "Bạn không còn bài nào cần làm" : "Chưa có bài tập được giao"}</h2>
      <p className={s.heroMeta}>{assignments.length ? "Xem lại kết quả, hoặc mở thử một hiện tượng mới trong kho cộng đồng." : "Bài giáo viên giao sẽ hiện ở đây. Trong lúc chờ, hãy mở thử kho cộng đồng."}</p>
      <div className={s.heroActions}><Button size="3" className={s.heroButton} onClick={onExplore}>Mở kho cộng đồng<LearningIcon name="arrow" /></Button>
        {assignments.length > 0 && <Button size="3" className={s.heroSecond} onClick={onAll}>Xem bài đã làm</Button>}</div>
    </div>
    <div className={s.heroPoster}><PhysicsPoster kind="general" tone="solid" animated /></div>
  </section>;
  const state = studentAssignmentState(first, now);
  return <>
    <section className={s.hero} data-field={physicsField(assignmentKind(first))} aria-label="Bài cần làm tiếp theo">
      <div className={s.heroText}>
        <p className={s.heroStatus}><strong>{state.label}</strong>{state.key !== "late" && <span>{dueDistance(first.dueAt, now)}</span>}</p>
        <h2 title={first.title}>{first.title}</h2>
        <p className={s.heroMeta}>{[first.className, activityLabels[activityOf(first)], first.dueAt && `Hạn ${dueMoment(first.dueAt)}`].filter(Boolean).join(" · ")}</p>
        <div className={s.heroActions}><Button size="3" className={s.heroButton} onClick={() => onSelect(first)} aria-label={`${state.action}: ${first.title}`}>{state.action}<LearningIcon name="arrow" /></Button></div>
      </div>
      <div className={s.heroPoster}><AssignmentCover item={first} tone="solid" animated /></div>
    </section>
    {rest.length > 0 && <section className={s.following} aria-labelledby="student-following-title">
      <div className={s.sectionHead}><h2 id="student-following-title">Tiếp theo</h2>{rest.length > FOLLOWING && <Button variant="ghost" onClick={onAll}>Còn {rest.length - FOLLOWING} bài nữa<LearningIcon name="arrow" /></Button>}</div>
      <ul>{rest.slice(0, FOLLOWING).map(item => <li key={item.id}><button type="button" className={s.nextCard} onClick={() => onSelect(item)}>
        <span className={s.nextPoster}><AssignmentCover item={item} /></span>
        <span className={s.nextText}><strong title={item.title}>{item.title}</strong><small>{studentAssignmentState(item, now).label} · {dueDistance(item.dueAt, now)}</small></span>
      </button></li>)}</ul>
    </section>}
  </>;
}
