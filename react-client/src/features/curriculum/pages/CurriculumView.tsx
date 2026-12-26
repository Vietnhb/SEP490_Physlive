import { failedLoads } from "../../../shared/hooks/failedLoad";
import LoadFailed from "../../../shared/ui/LoadFailed";
import PageArt from "../../../shared/ui/PageArt";
import Figures from "../../../shared/ui/Figures";
import { ShimmerBars, ShimmerRows } from "../../../shared/ui/Shimmer";
import { Fragment, useState } from "react";
import { useResource } from "../../../shared/hooks/operationsData";
import { Button, Select, TextField } from "@radix-ui/themes";
import { ChevronDownIcon, ChevronRightIcon, MagnifyingGlassIcon } from "@radix-ui/react-icons";
import { type CurriculumTree, type CurriculumTopic, type CurriculumModule } from "../api/curriculumApi";
import { topicLabel } from "../../../shared/lib/topicLabel";
import type { LocalizedName } from "../../../shared/types/localization";
import { extractGradeNumber, formatTopicCode, formatGradeCode, formatLessonCode } from "../model/curriculumCodeGenerator";
import { ErrorNotice } from "../../../shared/ui/ManagementUI";
import { compareCodeUnits } from "../../../shared/lib/compareText";
import RefreshButton from "../../../shared/ui/RefreshButton";
import s from "./CurriculumView.module.css";

const normalize = (value: string) =>
  value.toLocaleLowerCase("vi").normalize("NFD").replaceAll(/[\u0300-\u036f]/g, "").replaceAll("đ", "d");

const matches = (query: string, ...values: (string | LocalizedName)[]) =>
  normalize(values.flatMap(value => (typeof value === "string" ? [value] : Object.values(value))).join(" ")).includes(query);

function CheckCircleIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="12" cy="12" r="9" />
      <path d="m8.4 12.4 2.5 2.5 4.9-5.3" />
    </svg>
  );
}

function gradeRangeLabel(gradeNumbers: string[]): string {
  const nums = [...new Set(gradeNumbers.map(Number).filter(n => Number.isFinite(n) && n > 0))].sort((a, b) => a - b);
  if (nums.length === 0) return "";
  if (nums.length === 1) return `Lớp ${nums[0]}`;
  return `Lớp ${nums[0]}–${nums.at(-1)}`;
}

function filterLevels(module: CurriculumModule, topic: CurriculumTopic, code: string, search: string, grade: string) {
  return module.levels
    .filter(level => grade === "ALL" || extractGradeNumber(level.name) === grade)
    .map(level => {
      const gradeCode = formatGradeCode(code, level.name);
      const parentMatch = matches(search, topic.name, code, module.name, level.name, gradeCode);
      const lessons = level.lessons
        .map((lesson, index) => ({ ...lesson, code: formatLessonCode(gradeCode, index + 1) }))
        .filter(lesson => parentMatch || matches(search, lesson.name, lesson.code));
      return { ...level, code: gradeCode, lessons };
    })
    .filter(level => !search || level.lessons.length > 0 || matches(search, topic.name, code, module.name, level.name, level.code));
}

/** The lessons of an open module, level by level; the level is named only when the module spans several. */
function ModuleLessons({ levels }: Readonly<{ levels: ReturnType<typeof filterLevels> }>) {
  return <>{levels.flatMap(level =>
    level.lessons.map(lesson => (
      <li key={lesson.id} className={`${s.row} ${s.depth2}`}>
        <span className={s.rowStatic}>
          <span className={s.rowText}>
            <span className={`${s.rowTitle} ${s.weightLesson}`}>{lesson.name}</span>
            <span className={s.rowMeta}>
              <span className={s.mono}>{lesson.code}</span>
              {levels.length > 1 ? ` · ${level.name}` : ""}
            </span>
          </span>
        </span>

        <span className={`${s.statusBadge} ${lesson.active ? s.statusActive : s.statusHidden}`}>
          {lesson.active ? <CheckCircleIcon /> : <span className={s.statusDot} aria-hidden="true" />}
          {lesson.active ? "Áp dụng" : "Đã ẩn"}
        </span>
      </li>
    )),
  )}</>;
}

function topicStats(topic: CurriculumTopic) {
  let lessons = 0;
  let activeLessons = 0;
  const grades: string[] = [];
  for (const mod of topic.modules) {
    for (const lvl of mod.levels) {
      grades.push(extractGradeNumber(lvl.name));
      for (const lesson of lvl.lessons) {
        lessons += 1;
        if (topic.enabled && mod.active && lvl.active && lesson.active) {
          activeLessons += 1;
        }
      }
    }
  }
  return { lessons, activeLessons, grades };
}

export function CurriculumView() {
  const [query, setQuery] = useState("");
  const [grade, setGrade] = useState("ALL");
  const [openTopics, setOpenTopics] = useState<Record<string, boolean>>({});
  const [openModules, setOpenModules] = useState<Record<string, boolean>>({});

  const curriculumResource = useResource<CurriculumTree>("/admin/curriculum", true);
  const tree = curriculumResource.data ?? null;
  const known = tree !== null;
  const loading = curriculumResource.loading && !known;
  const error = curriculumResource.error || "";
  const load = () => curriculumResource.refresh();

  const search = normalize(query.trim());
  const filtering = Boolean(search) || grade !== "ALL";
  const topics = (tree?.topics ?? []).map((topic, index) => ({
    topic,
    code: formatTopicCode(index + 1),
    stats: topicStats(topic),
  }));

  const grades = [
    ...new Set(topics.flatMap(({ stats }) => stats.grades).filter(Boolean)),
  ].sort(compareCodeUnits);

  const visibleTopics = topics.filter(({ topic, code }) =>
    topic.modules.some(
      module =>
        filterLevels(module, topic, code, search, grade).length > 0
        || (grade === "ALL" && matches(search, topic.name, code, module.name)),
    ) || (grade === "ALL" && matches(search, topic.name, code)),
  );

  // KPI calculations
  const totalTopics = topics.length;
  const hiddenTopics = topics.filter(({ topic }) => !topic.enabled).length;
  const totalModules = topics.reduce((sum, item) => sum + item.topic.modules.length, 0);
  const totalLessons = topics.reduce((sum, item) => sum + item.stats.lessons, 0);
  const activeLessons = topics.reduce((sum, item) => sum + item.stats.activeLessons, 0);

  // Right insight card: active coverage by topic
  const coverageRows = topics
    .map(({ topic, stats }) => ({
      id: topic.id,
      label: topicLabel(topic.name),
      pct: stats.lessons > 0 ? Math.round((stats.activeLessons / stats.lessons) * 100) : 0,
    }))
    .sort((a, b) => b.pct - a.pct);

  const isTopicOpen = (id: string, index: number) => {
    if (filtering) return true;
    return openTopics[id] ?? index === 0;
  };

  const isModuleOpen = (id: string, topicIndex: number, modIndex: number) => {
    if (filtering) return true;
    return openModules[id] ?? (topicIndex === 0 && modIndex === 0);
  };

  const toggleTopicOpen = (id: string, current: boolean) =>
    setOpenTopics(prev => ({ ...prev, [id]: !current }));

  const toggleModuleOpen = (id: string, current: boolean) =>
    setOpenModules(prev => ({ ...prev, [id]: !current }));

  const renderTopic = ({ topic, code, stats }: (typeof visibleTopics)[number], topicIndex: number) => {
    const topicOpen = isTopicOpen(topic.id, topicIndex);
    const topicGrades = gradeRangeLabel(stats.grades);
    const visibleModules = topic.modules
      .map(module => ({
        module,
        levels: filterLevels(module, topic, code, search, grade),
      }))
      .filter(
        ({ module, levels }) =>
          levels.length > 0
          || (grade === "ALL" && (!search || matches(search, topic.name, code, module.name))),
      );

    return (
      <Fragment key={topic.id}>
        <li className={s.row}>
          <button
            type="button"
            className={s.rowTrigger}
            aria-expanded={topicOpen}
            onClick={() => toggleTopicOpen(topic.id, topicOpen)}
          >
            {topicOpen ? <ChevronDownIcon className={s.caret} /> : <ChevronRightIcon className={s.caret} />}
            <span className={s.rowText}>
              <span className={`${s.rowTitle} ${s.weightTopic}`}>{topicLabel(topic.name)}</span>
              <span className={s.rowMeta}>
                <span className={s.mono}>{code}</span>
                {topicGrades ? ` · ${topicGrades}` : ""}
                {` · ${topic.modules.length} chương`}
              </span>
            </span>
          </button>

          <span className={`${s.statusBadge} ${topic.enabled ? s.statusActive : s.statusHidden}`}>
            {topic.enabled ? <CheckCircleIcon /> : <span className={s.statusDot} aria-hidden="true" />}
            {topic.enabled ? "Áp dụng" : "Đã ẩn"}
          </span>
        </li>

        {topicOpen && visibleModules.map(({ module, levels }, modIndex) => {
          const modOpen = isModuleOpen(module.id, topicIndex, modIndex);
          const modGrades = gradeRangeLabel(module.levels.map(l => extractGradeNumber(l.name)));
          const modLessonCount = module.levels.reduce((sum, lvl) => sum + lvl.lessons.length, 0);

          return (
            <Fragment key={module.id}>
              <li className={`${s.row} ${s.depth1}`}>
                <button
                  type="button"
                  className={s.rowTrigger}
                  aria-expanded={modOpen}
                  onClick={() => toggleModuleOpen(module.id, modOpen)}
                >
                  {modOpen ? <ChevronDownIcon className={s.caret} /> : <ChevronRightIcon className={s.caret} />}
                  <span className={s.rowText}>
                    <span className={`${s.rowTitle} ${s.weightModule}`}>{module.name}</span>
                    <span className={s.rowMeta}>
                      {modGrades ? `${modGrades} · ` : ""}
                      {modLessonCount} bài học
                    </span>
                  </span>
                </button>

                <span className={`${s.statusBadge} ${module.active ? s.statusActive : s.statusHidden}`}>
                  {module.active ? <CheckCircleIcon /> : <span className={s.statusDot} aria-hidden="true" />}
                  {module.active ? "Áp dụng" : "Đã ẩn"}
                </span>
              </li>

              {modOpen && <ModuleLessons levels={levels} />}
            </Fragment>
          );
        })}
      </Fragment>
    );
  };

  const renderLoading = () => {
    if (loading) return <div style={{ padding: "8px 16px" }}><ShimmerRows rows={21} rowHeight={60} label="Đang tải chương trình học…" /></div>;
    if (visibleTopics.length === 0) return <div className={s.empty}>
              <h2>{topics.length ? "Không tìm thấy nội dung" : "Chưa có chương trình học"}</h2>
              <p>{topics.length ? "Thử từ khóa khác hoặc bỏ bộ lọc để xem toàn bộ chương trình." : "Nội dung chương trình chưa được thiết lập."}</p>
              {topics.length > 0 && (
                <Button variant="soft" color="gray" onClick={() => { setQuery(""); setGrade("ALL"); }}>
                  Xóa bộ lọc
                </Button>
              )}
            </div>;
    return <ul className={s.rows}>
              {visibleTopics.map((entry, topicIndex) => renderTopic(entry, topicIndex))}
            </ul>;
  };
  const failed = failedLoads(curriculumResource);
  if (failed.length) return <div className={"admin-content " + s.page}><LoadFailed title="Chương trình học" parts={failed} /></div>;
  return (
    <div className={`admin-content ${s.page}`}>
      <RefreshButton onClick={() => void load()} disabled={curriculumResource.refreshing} />

      <header className={s.heading}>
        <div className={s.headingText}>
          <h1>Chương trình học</h1>
        </div>
      <PageArt name="curriculum" /></header>

      {error && <ErrorNotice error={error} onRetry={() => void load()} />}

      <Figures label="Chỉ số chương trình học" loading={loading} items={[
        { art: "topic", label: "Chủ đề", value: known ? totalTopics : null, note: hiddenTopics ? `${hiddenTopics.toLocaleString("vi-VN")} đang ẩn` : undefined },
        { art: "chapter", label: "Chương", value: known ? totalModules : null },
        { art: "lesson", label: "Bài học", value: known ? totalLessons : null, note: activeLessons < totalLessons ? `${activeLessons.toLocaleString("vi-VN")} đang áp dụng` : undefined },
      ]} />

      <div className={s.split}>
        <section className={s.card} aria-label="Danh mục chương trình học" aria-busy={loading}>
          <div className={s.toolbar}>
            <TextField.Root
              size="3"
              type="search" maxLength={160}
              className={s.searchField}
              value={query}
              onChange={event => setQuery(event.target.value)}
              placeholder="Tìm chủ đề, chương, bài học hoặc mã…"
              aria-label="Tìm trong chương trình học"
            >
              <TextField.Slot><MagnifyingGlassIcon /></TextField.Slot>
            </TextField.Root>

            <Select.Root size="3" value={grade} onValueChange={setGrade}>
              <Select.Trigger aria-label="Lọc theo khối" />
              <Select.Content position="popper">
                <Select.Item value="ALL">Tất cả khối</Select.Item>
                {grades.map(value => (
                  <Select.Item key={value} value={value}>Khối {Number(value)}</Select.Item>
                ))}
              </Select.Content>
            </Select.Root>
          </div>

          {renderLoading()}
        </section>

        <aside className={s.insights}>
          <section className={s.card}>
            <div className={s.panelHead}>
              <h2>Bài học đang áp dụng</h2>
              <span>Theo chủ đề</span>
            </div>
            <div className={s.panelBody}>
              {coverageRows.length === 0 ? (
                known ? <p className={s.panelEmpty}>Chưa có dữ liệu chủ đề.</p> : <ShimmerBars rows={21} />
              ) : (
                coverageRows.map((row, index) => (
                  <div key={row.id} className={s.hrow}>
                    <div className={s.hrowHead}>
                      <span>{row.label}</span>
                      <strong>{row.pct}%</strong>
                    </div>
                    <span className={s.bar}>
                      <i
                        className={`${s.barFill} ${index === 0 ? s.barFillPrimary : ""}`}
                        style={{ width: `${Math.max(row.pct > 0 ? 4 : 2, row.pct)}%` }}
                      />
                    </span>
                  </div>
                ))
              )}
            </div>
          </section>
        </aside>
      </div>
    </div>
  );
}
