import { useState } from "react";
import { useResource } from "../../../shared/hooks/operationsData";
import type { Curriculum as CurriculumTree } from "../../../shared/types/physlive";
import { ErrorNotice } from "../../../shared/ui/ManagementUI";
import PageArt from "../../../shared/ui/PageArt";
import { ShimmerBlock } from "../../../shared/ui/Shimmer";
import { topicLabel } from "../../../shared/lib/topicLabel";
import s from "./Curriculum.module.css";

/** The topics of one grade, each with its chapters and their lessons. */
function topicsOf(tree: CurriculumTree, grade: string) {
  return tree.topics.map(topic => ({
    id: topic.id, name: topicLabel(topic.name),
    chapters: topic.modules.flatMap(module => module.levels.filter(level => level.name === grade).map(level => ({ id: level.id, name: module.name, lessons: level.lessons }))),
  })).filter(topic => topic.chapters.length);
}

export default function Curriculum() {
  const resource = useResource<CurriculumTree>("/curriculum");
  const tree = resource.data;
  const grades = [...new Set((tree?.topics ?? []).flatMap(topic => topic.modules.flatMap(module => module.levels.map(level => level.name))))]
    .sort((a, b) => a.localeCompare(b, "vi", { numeric: true }));
  const [picked, setPicked] = useState("");
  const grade = picked || grades[0] || "";
  const topics = tree ? topicsOf(tree, grade) : [];

  const renderTopics = () => {
    if (resource.error) return <ErrorNotice error={resource.error} onRetry={() => void resource.refresh()} />;
    if (!tree) return <div className={s.topics}>{[260, 320, 220, 280].map(height => <ShimmerBlock key={height} height={height} label="Đang tải chương trình học…" />)}</div>;
    if (!topics.length) return <p className={s.empty}>Chưa có nội dung chương trình học.</p>;
    return <div className={s.topics}>{topics.map(topic => <section key={topic.id} className={s.topic} aria-labelledby={`topic-${topic.id}`}>
      <h2 id={`topic-${topic.id}`}>{topic.name}</h2>
      {topic.chapters.map(chapter => <div key={chapter.id} className={s.chapter}>
        <h3>{chapter.name}</h3>
        {chapter.lessons.length > 0 && <ul>{chapter.lessons.map(lesson => <li key={lesson.id}>{lesson.name}</li>)}</ul>}
      </div>)}
    </section>)}</div>;
  };

  return <main className={"main " + s.page}>
    <header className={s.heading}><h1>Chương trình Vật lý THPT</h1><PageArt name="curriculum" /></header>
    {grades.length > 1 && <fieldset className={s.grades} data-ui="group" aria-label="Khối lớp">{grades.map(item =>
      <button key={item} type="button" aria-pressed={item === grade} onClick={() => setPicked(item)}>{item}</button>)}</fieldset>}
    {renderTopics()}
  </main>;
}
