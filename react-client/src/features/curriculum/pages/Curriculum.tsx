import { useResource } from "../../../shared/hooks/operationsData";
import type { Curriculum as CurriculumTree } from "../../../shared/types/physlive";
import { ShimmerRows } from "../../../shared/ui/Shimmer";
import { topicLabel } from "../../../shared/lib/topicLabel";

type Topic = CurriculumTree["topics"][number];
type Module = Topic["modules"][number];

function Curriculum() {
  const resource = useResource<CurriculumTree>("/curriculum");
  const tree = resource.data ?? null;
  const topics = tree?.topics ?? [];

  return (
    <main className="main curriculum-page">
      <div className="hero">
        <div>
          <h1>Chương trình học</h1>
        </div>
      </div>
      {resource.error && <p role="alert">{resource.error} <button onClick={() => void resource.refresh()}>Thử lại</button></p>}
      {resource.loading && <ShimmerRows rows={8} rowHeight={72} label="Đang tải chương trình học…" />}
      {tree !== null && topics.length === 0 && (
        <section className="card">
          <p className="muted">Chưa có nội dung chương trình học. Quản lý hệ thống có thể tạo trong trang Quản trị chương trình học.</p>
        </section>
      )}
      {topics.map(topic => <CurriculumTopic key={topic.id} topic={topic} />)}
    </main>
  );
}

function CurriculumTopic({ topic }: Readonly<{ topic: Topic }>) {
  return (
    <section className="curriculum-topic" aria-labelledby={`topic-${topic.id}`}>
      <h2 id={`topic-${topic.id}`}>
        {topicLabel(topic.name)}
      </h2>
      <div className="curriculum-modules">
        {topic.modules.map(module => (
          <CurriculumModule key={module.id} module={module} />
        ))}
      </div>
    </section>
  );
}

function CurriculumModule({ module }: Readonly<{ module: Module }>) {
  return (
    <article className="card curriculum-module">
      <h3>
        {module.name}
      </h3>
      {module.levels.map(level => {
        return (
          <div className="curriculum-level" key={level.id}>
            <span style={{ fontWeight: 600 }}>
              {level.name}
            </span>
            {level.lessons.length ? (
              <ul>
                {level.lessons.map(lesson => {
                  return (
                    <li key={lesson.id}>
                      {lesson.name}
                    </li>
                  );
                })}
              </ul>
            ) : (
              <p className="muted">Chưa có bài học chi tiết.</p>
            )}
          </div>
        );
      })}
    </article>
  );
}

export default Curriculum;
