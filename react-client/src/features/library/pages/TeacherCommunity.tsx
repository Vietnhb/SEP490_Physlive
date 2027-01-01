import Figures from "../../../shared/ui/Figures";
import { ShimmerLines, ShimmerText } from "../../../shared/ui/Shimmer";
import { useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import PageActions from "../../../shared/layout/PageActions";
import CardReactions from "../components/CardReactions";
import SimulationThumb from "../components/SimulationThumb";
import { ResourceViewerDialog } from "../components/ResourceDiscovery";
import { useCommunityLibrary } from "../hooks/useCommunityLibrary";
import { buildCatalog, filterLibrary, indexLessonPaths, type CatalogLesson, type CatalogModule, type CatalogSelection, type LibraryScope } from "../model/catalogModel";

import { inCommunity } from "../model/shareStatus";
const icon = (name: string) => <svg className="icon" aria-hidden="true"><use href={`#i-${name}`} /></svg>;
type Sort = "latest" | "featured" | "title";
type TocRow = { key: string; label: string; count: number; depth: number; selection: CatalogSelection; current: boolean; grade?: boolean };

const lessonTotal = (lessons: CatalogLesson[], counts: Map<string, number>) => lessons.reduce((value, lesson) => value + (counts.get(lesson.id) ?? 0), 0);

/** A module's row (skipped when it has nothing and is not open) and, for the open module, its lessons that have resources or are selected. */
function moduleRows(module: CatalogModule, grade: { subjectId: string; grade: string }, inGrade: boolean, selection: CatalogSelection, counts: Map<string, number>): TocRow[] {
  const inModule = inGrade && selection.moduleId === module.id;
  const moduleCount = lessonTotal(module.lessons, counts);
  if (!moduleCount && !inModule) return [];
  const base = { ...grade, moduleId: module.id };
  const rows: TocRow[] = [{ key: grade.subjectId + grade.grade + module.id, label: module.name, count: moduleCount, depth: 1, selection: base, current: inModule && !selection.lessonId }];
  if (!inModule) return rows;
  for (const lesson of module.lessons) {
    const lessonCount = counts.get(lesson.id) ?? 0;
    if (lessonCount || selection.lessonId === lesson.id)
      rows.push({ key: lesson.id, label: lesson.name, count: lessonCount, depth: 2, selection: { ...base, lessonId: lesson.id }, current: selection.lessonId === lesson.id });
  }
  return rows;
}

/** Teacher community — the canvas artboard "Kho cộng đồng": catalogue on the left, shared simulations on the right. */
export default function TeacherCommunity() {
  const library = useCommunityLibrary();
  const [selection, setSelection] = useState<CatalogSelection>({});
  const [query, setQuery] = useState("");
  const [scope, setScope] = useState<LibraryScope>("ALL");
  const [sort, setSort] = useState<Sort>("latest");
  const returnFocus = useRef<HTMLElement | null>(null);
  // a link to one shared simulation opens it once the list is here
  const [params, setParams] = useSearchParams();
  const wanted = params.get("xem");
  const { items: shared, open } = library;
  useEffect(() => {
    const item = wanted && shared.find(entry => entry.id === wanted);
    if (!item) return;
    setParams(current => { const next = new URLSearchParams(current); next.delete("xem"); return next; }, { replace: true });
    void open(item);
  }, [wanted, shared, open, setParams]);
  const catalog = useMemo(() => buildCatalog(library.curriculum), [library.curriculum]);
  const paths = useMemo(() => indexLessonPaths(catalog), [catalog]);
  const scoped = useMemo(() => filterLibrary(library.items, paths, {}, scope, ""), [library.items, paths, scope]);
  const counts = useMemo(() => {
    const result = new Map<string, number>();
    for (const item of scoped) result.set(item.lessonId, (result.get(item.lessonId) ?? 0) + 1);
    return result;
  }, [scoped]);
  const visible = useMemo(() => filterLibrary(library.items, paths, selection, scope, query).sort((a, b) => {
    if (sort === "title") return a.title.localeCompare(b.title, "vi");
    if (sort === "featured") {
      const difference = Number(b.moderationStatus === "FEATURED") - Number(a.moderationStatus === "FEATURED");
      if (difference) return difference;
    }
    return Date.parse(b.createdAt) - Date.parse(a.createdAt);
  }), [library.items, paths, selection, scope, query, sort]);

  // the outline: every grade, the chapters that hold something, and the lessons of the open chapter
  const toc = useMemo(() => {
    const rows: TocRow[] = [{ key: "all", label: "Tất cả mô phỏng", count: scoped.length, depth: 0, selection: {}, current: !selection.subjectId }];
    for (const subject of catalog) for (const grade of subject.grades) {
      const inGrade = selection.subjectId === subject.id && selection.grade === grade.name;
      rows.push({ key: subject.id + grade.name, label: grade.name, count: lessonTotal(grade.modules.flatMap(module => module.lessons), counts), depth: 0, grade: true,
        selection: { subjectId: subject.id, grade: grade.name }, current: inGrade && !selection.moduleId });
      for (const module of grade.modules) rows.push(...moduleRows(module, { subjectId: subject.id, grade: grade.name }, inGrade, selection, counts));
    }
    return rows;
  }, [catalog, counts, scoped.length, selection]);
  const subject = catalog.find(entry => entry.id === selection.subjectId);
  const grade = subject?.grades.find(entry => entry.name === selection.grade);
  const module = grade?.modules.find(entry => entry.id === selection.moduleId);
  const lesson = module?.lessons.find(entry => entry.id === selection.lessonId);
  const crumbs = ["Vật lý", grade?.name, module?.name, lesson?.name].filter(Boolean);
  const filtered = Boolean(query.trim() || selection.subjectId || scope !== "ALL");
  const reset = () => { setQuery(""); setSelection({}); setScope("ALL"); };
  const selectedPath = library.selectedItem ? paths.get(library.selectedItem.lessonId) : undefined;

  const renderLoading = () => {
    if (library.loading) return <div className="res" aria-label="Đang tải kho cộng đồng">{Array.from({ length: 6 }, (_, index) => <div key={index} className="card rcard" aria-hidden="true"><span className="thumb"><span className="sk" style={{ borderRadius: 0 }} /></span><span className="card-b"><span className="sk" style={{ width: "70%", height: 14 }} /><span className="sk" style={{ width: "52%", height: 14 }} /><span className="sk" style={{ width: "45%", height: 12 }} /><span className="sk" style={{ width: "60%", height: 12 }} /></span></div>)}</div>;
    if (library.error && !library.items.length) return <section className="card"><div className="card-b" style={{ display: "flex", flexDirection: "column", gap: 8, alignItems: "flex-start" }}><b>Không tải được kho cộng đồng</b><span className="muted">{library.error}</span><button type="button" className="btn btn-sm" onClick={() => void library.load()}>Thử lại</button></div></section>;
    if (visible.length) return <div className="res">{visible.map(item => {
            const path = paths.get(item.lessonId);
            return <button key={item.id} type="button" className="card rcard" aria-label={"Xem " + item.title} onClick={event => { returnFocus.current = event.currentTarget; void library.open(item); }}>
              <span className="thumb studio-keep"><SimulationThumb simulationId={item.simulationId} about={[item.title, path?.lesson, path?.module, item.topic]} /></span>
              <span className="card-b">
                <span style={{ display: "flex", justifyContent: "space-between", gap: 8, alignItems: "flex-start" }}><b className="clamp-2" style={{ fontWeight: 500 }} title={item.title}>{item.title}</b>{item.moderationStatus === "FEATURED" && <span className="badge b-brand">Nổi bật</span>}</span>
                <small className="muted clamp-1" style={{ fontSize: 13 }}>{[path?.module ?? item.topic, path?.grade].filter(Boolean).join(" · ") || "Mô phỏng vật lý"}</small>
                <span style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10 }}><small className="muted clamp-1" style={{ fontSize: 12, minWidth: 0 }}>{item.sharedByName || "Giáo viên"} · {inCommunity(item) ? item.schoolName || "PhysLive" : "Trong trường"}</small><CardReactions item={item} /></span>
              </span>
            </button>;
          })}</div>;
    return <section className="card"><div className="card-b" style={{ display: "flex", flexDirection: "column", gap: 8, alignItems: "flex-start" }}><b>{filtered ? "Không tìm thấy mô phỏng phù hợp" : "Chưa có mô phỏng nào"}</b>
            <span className="muted">{filtered ? "Thử từ khóa khác hoặc bỏ bớt bộ lọc." : "Mô phỏng giáo viên chia sẻ và đã được duyệt sẽ xuất hiện ở đây."}</span>{filtered && <button type="button" className="btn btn-sm" onClick={reset}>Xóa bộ lọc</button>}</div></section>;
  };
  return <main className="page">
    <PageActions><button type="button" className="btn btn-sm btn-ghost" disabled={library.loading} onClick={() => void library.load()}>{icon("refresh")}Làm mới</button></PageActions>
    <div className="ph ph-spot" style={{ "--spot": "url(/studio/il-community.svg)" } as React.CSSProperties}><div><h1 className="h1">Kho cộng đồng</h1></div></div>
    {!(library.error && !library.items.length) && <Figures flush label="Chỉ số kho cộng đồng" loading={library.loading} items={[
      { art: "sim", label: "Mô phỏng", value: library.items.length },
      { art: "teacher", label: "Giáo viên chia sẻ", value: new Set(library.items.map(item => item.sharedById ?? item.sharedByName).filter(Boolean)).size },
      { art: "lesson", label: "Bài học có mô phỏng", value: new Set(library.items.map(item => item.lessonId).filter(Boolean)).size },
    ]} />}
    <div className="disc">
      {library.loading && !catalog.length && <div className="card toc"><div className="card-h"><h2 className="h2">Mục lục</h2></div><div className="card-b"><ShimmerLines lines={9} label="Đang tải mục lục…" /></div></div>}
      {catalog.length > 0 && <nav className="card toc" aria-label="Mục lục tài nguyên">
        <div className="card-h"><h2 className="h2">Mục lục</h2></div>
        <div className="card-b tree" style={{ padding: 8 }}>{toc.map(row => <button key={row.key} type="button" className={"tree-item" + (row.grade ? " is-grade" : "")} aria-current={row.current}
          style={{ paddingLeft: 8 + row.depth * 14 }} title={row.label} onClick={() => setSelection(row.selection)}><span>{row.label}</span><small>{row.count || ""}</small></button>)}</div>
      </nav>}
      <div style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column", gap: 16 }}>
        <div className="toolbar" style={{ padding: 0, border: 0 }}>
          <label className="search"><span className="sr">Tìm tài nguyên</span>{icon("search")}<input className="input" type="search" maxLength={160} placeholder="Tìm mô phỏng, bài học, giáo viên…" value={query} onChange={event => setQuery(event.target.value)} /></label>
          <fieldset className="seg" data-ui="group" aria-label="Phạm vi chia sẻ">{([["ALL", "Tất cả"], ["PUBLIC", "Toàn hệ thống"], ["SHARED", "Trong trường"]] as const).map(([value, label]) =>
            <button key={value} type="button" aria-pressed={scope === value} onClick={() => setScope(value)}>{label}</button>)}</fieldset>
          <select className="input" style={{ width: 140 }} aria-label="Sắp xếp tài nguyên" value={sort} onChange={event => setSort(event.target.value as Sort)}><option value="latest">Mới nhất</option><option value="featured">Nổi bật</option><option value="title">Tên A–Z</option></select>
        </div>
        <p className="muted" style={{ margin: 0, fontSize: 13, display: "flex", gap: 12, alignItems: "center", flexWrap: "wrap" }} aria-live="polite">
          <span>{crumbs.join(" › ")} · {library.loading ? <ShimmerText width="6em" /> : (library.error && !library.items.length ? "–" : visible.length) + " mô phỏng"}</span>
          {filtered && !library.loading && <button type="button" className="btn btn-ghost btn-sm" onClick={reset}>{icon("x")}Xóa bộ lọc</button>}</p>
        {library.error && library.items.length > 0 && <p className="badge b-danger" role="alert" style={{ alignSelf: "flex-start" }}>{library.error}</p>}
        {renderLoading()}
      </div>
    </div>
    <ResourceViewerDialog selectedItem={library.selectedItem} grade={selectedPath?.grade} simulation={library.simulation} generated={library.generated} time={library.time}
      simulationLoading={library.simulationLoading} simulationError={library.simulationError} frame={library.frame} playing={library.playing} canClone returnFocus={returnFocus}
      vectors={{ grid: true, trajectory: true, velocity: true, acceleration: false }} onClose={library.close} onTogglePlaying={library.togglePlaying} onReset={library.reset}
      onFrameChange={library.seek} onTimeChange={library.updateTime} onPlaybackEnd={library.stop} />
  </main>;
}
