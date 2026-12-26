import { failedLoads } from "../../../shared/hooks/failedLoad";
import LoadFailed from "../../../shared/ui/LoadFailed";
import Figures, { type Figure } from "../../../shared/ui/Figures";
import { ShimmerBars } from "../../../shared/ui/Shimmer";
import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useResource } from "../../../shared/hooks/operationsData";
import { useTopicName } from "../../../shared/hooks/useTopicName";
import type { Assignment, LibraryItem } from "../../../shared/types/physlive";
import StudioTableSkeleton from "../../assignments/components/StudioTableSkeleton";
import { picture, verification } from "../model/libraryVisuals";

import { inCommunity, inSchool, isPersonal, sideStatus } from "../model/shareStatus";
const icon = (name: string) => <svg className="icon" aria-hidden="true"><use href={`#i-${name}`} /></svg>;

/** One badge per share (school, community); someone else's item only says where it reached the viewer. */
const sharing = (item: LibraryItem, own: boolean) => {
  if (!own) return [inCommunity(item) ? { label: "Kho cộng đồng", tone: "b-success" } : { label: "Trong trường", tone: "b-info" }];
  if (isPersonal(item)) return [{ label: "Chỉ mình tôi", tone: "" }];
  return (["school", "community"] as const).flatMap(side => {
    const status = sideStatus(item, side);
    if (!status) return [];
    const scope = side === "community" ? "Kho cộng đồng" : "Trong trường";
    if (status === "PENDING") return [{ label: scope + " · chờ duyệt", tone: "b-warn" }];
    if (status === "REJECTED" || status === "REMOVED") return [{ label: scope + " · bị từ chối", tone: "b-danger" }];
    return [{ label: scope + " · đã duyệt", tone: side === "community" ? "b-success" : "b-info" }];
  });
};

/** One row's "more" menu, the canvas's .menu with the actions the library really has. */
function RowMenu({ item }: Readonly<{ item: LibraryItem }>) {
  const [open, setOpen] = useState<{ top: number; right: number } | null>(null);
  const box = useRef<HTMLSpanElement>(null);
  const navigate = useNavigate();
  useEffect(() => {
    if (!open) return;
    const away = (event: MouseEvent) => { if (!box.current?.contains(event.target as Node)) setOpen(null); };
    const key = (event: KeyboardEvent) => { if (event.key === "Escape") setOpen(null); };
    const close = () => setOpen(null);
    document.addEventListener("mousedown", away); document.addEventListener("keydown", key); addEventListener("scroll", close, true);
    return () => { document.removeEventListener("mousedown", away); document.removeEventListener("keydown", key); removeEventListener("scroll", close, true); };
  }, [open]);
  return <span ref={box} style={{ position: "relative" }}>
    <button type="button" className="btn btn-sm btn-icon" aria-label="Thao tác khác" aria-haspopup="menu" aria-expanded={Boolean(open)} onClick={event => { const r = event.currentTarget.getBoundingClientRect(); setOpen(value => value ? null : { top: r.bottom + 4, right: innerWidth - r.right }); }}>{icon("more")}</button>
    {open && <div className="menu" role="menu" aria-label={item.title} style={{ position: "fixed", top: open.top, right: open.right, zIndex: 50 }}>
      <button type="button" role="menuitem" onClick={() => navigate(`/workspace?simulationId=${encodeURIComponent(item.simulationId)}`)}>{icon("eye")}Mở mô phỏng</button>
      <button type="button" role="menuitem" onClick={() => navigate(`/assignments/workspace?libraryItemId=${encodeURIComponent(item.id)}`)}>{icon("file")}Giao bài</button>
    </div>}
  </span>;
}

/**
 * Teacher library — the canvas artboard "Giáo viên · Mô phỏng của tôi", markup for markup: figures, the saved and
 * shared simulations, and how they spread over topics and sharing scopes.
 */
export default function TeacherLibrary() {
  const topicName = useTopicName();
  const mineResource = useResource<LibraryItem[]>("/library/mine");
  const accessibleResource = useResource<LibraryItem[]>("/library");
  const work = useResource<Assignment[]>("/assignments/mine/teacher");
  const [tab, setTab] = useState<"mine" | "shared">("mine");
  const [now] = useState(() => Date.now());
  const mine = useMemo(() => [...(mineResource.data ?? [])].sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt)), [mineResource.data]);
  const mineIds = useMemo(() => new Set(mine.map(item => item.id)), [mine]);
  const shared = (accessibleResource.data ?? []).filter(item => (inSchool(item) || inCommunity(item)) && !mineIds.has(item.id));
  const month = new Date(now); month.setDate(1); month.setHours(0, 0, 0, 0);
  const thisMonth = mine.filter(item => Date.parse(item.createdAt) >= month.getTime()).length;
  const community = mine.filter(item => item.visibility === "PUBLIC");
  const pending = community.filter(item => item.moderationStatus === "PENDING").length;
  const given = (work.data ?? []).filter(item => mineIds.has(item.libraryItemId));
  const classes = new Set(given.map(item => item.classId).filter(Boolean)).size;
  // saved simulations over the last 10 weeks, as the canvas's sparkline
  const stats: Figure[] = [
    { art: "calendar", label: "Lưu trong tháng này", value: thisMonth },
    { art: "share", label: "Trong kho cộng đồng", value: community.length, note: pending ? `${pending} đang chờ duyệt` : undefined },
    { art: "paper", label: "Đã giao", value: given.length, unit: "lần", note: given.length ? `cho ${classes} lớp` : undefined },
  ];
  const byTopic = Object.entries(mine.reduce<Record<string, number>>((acc, item) => { const name = topicName(item.topic) || "Khác"; acc[name] = (acc[name] ?? 0) + 1; return acc; }, {}))
    .sort((a, b) => b[1] - a[1]).slice(0, 5);
  const scopes: [string, number][] = [["Chỉ mình tôi", mine.filter(isPersonal).length], ["Trong trường", mine.filter(item => item.schoolShared).length], ["Kho cộng đồng", community.length]];
  const rows = tab === "mine" ? mine : shared;
  const loading = tab === "mine" ? mineResource.loading : accessibleResource.loading;
  const error = mineResource.error || accessibleResource.error;
  const headers = tab === "mine" ? ["Tên", "Chia sẻ", "Ngày lưu", ""] : ["Tên", "Chia sẻ", "Người chia sẻ", "Ngày lưu"];
  const hrow = (label: string, value: number, max: number, index: number) => <div className="hrow" key={label}><span><span>{label}</span><b>{value}</b></span><span className="bar"><i style={{ width: (max ? Math.round(value / max * 100) : 0) + "%", animationDelay: index * 70 + "ms" }}></i></span></div>;

  const renderLoading = () => {
    if (loading) return <StudioTableSkeleton headers={headers} phoneHide="2 3" rows={10} rowHeight={82} columns={[46, 21, 13, 20]} label="Đang tải thư viện…" />;
    if (rows.length) return <div className="table-scroll"><table className="table" data-phone-hide="2 3">
            <thead><tr>{headers.map(header => <th scope="col" key={header || "actions"}>{header || <span className="sr">Thao tác</span>}</th>)}</tr></thead>
            <tbody>{rows.map(item => {
              const v = verification(item), s = sharing(item, tab === "mine");
              return <tr key={item.id}>
                <th scope="row" style={{ width: "50%", minWidth: 260 }}><span style={{ display: "flex", alignItems: "center", gap: 10 }}><img src={picture(item.topic)} alt="" style={{ width: 40, height: 30, objectFit: "contain", border: "1px solid var(--border)", borderRadius: 6, background: "var(--surface)", flex: "none" }} />
                  <span style={{ display: "flex", flexDirection: "column", gap: 4, alignItems: "flex-start", minWidth: 0 }}>
                    {tab === "mine" ? <Link className="clamp-2" title={item.title} to={`/workspace?simulationId=${encodeURIComponent(item.simulationId)}`}>{item.title}</Link> : <span className="clamp-2" title={item.title}>{item.title}</span>}
                    <span style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: "4px 10px" }}><small className="muted" style={{ fontWeight: 400 }}>{topicName(item.topic) || "Chưa gắn chủ đề"}</small><span className={"badge " + v.tone} title={v.hint} style={{ fontSize: 12 }}>{v.label}</span></span></span></span></th>
                <td><span style={{ display: "inline-flex", flexWrap: "wrap", gap: 4 }}>{s.map(badge => <span key={badge.label} className={"badge " + badge.tone}>{badge.label}</span>)}</span></td>
                {tab === "shared" && <td>{item.sharedByName || "—"}{item.schoolName && <small className="muted" style={{ display: "block" }}>{item.schoolName}</small>}</td>}
                <td className="muted">{new Date(item.createdAt).toLocaleDateString("vi-VN")}</td>
                {tab === "mine" && <td className="num"><span className="actions" style={{ justifyContent: "flex-end" }}><Link className="btn btn-sm btn-primary" to={`/assignments/workspace?libraryItemId=${encodeURIComponent(item.id)}`}>Giao bài</Link><RowMenu item={item} /></span></td>}
              </tr>;
            })}</tbody>
          </table></div>;
    return <p className="muted" style={{ padding: 20, margin: 0 }}>{tab === "mine" ? "Bạn chưa lưu mô phỏng nào. Dựng một mô phỏng rồi bấm “Lưu mô phỏng” để thấy ở đây." : "Chưa có mô phỏng nào được chia sẻ với bạn."}</p>;
  };
  const renderByTopic = () => {
    if (mineResource.loading) return <ShimmerBars rows={5} />;
    if (!byTopic.length) return <span className="muted">Chưa có mô phỏng.</span>;
    return byTopic.map(([label, value], index) => hrow(label, value, byTopic[0][1], index));
  };
  const failed = failedLoads(mineResource, accessibleResource, work);
  if (failed.length) return <main className="page"><LoadFailed title="Mô phỏng của tôi" parts={failed} /></main>;
  return <main className="page">
    <div className="ph ph-spot" style={{ "--spot": "url(/studio/il-library.svg)" } as React.CSSProperties}><div><h1 className="h1">Mô phỏng của tôi</h1></div><Link className="btn" to="/workspace">{icon("atom")}Tạo mô phỏng</Link></div>
    <Figures flush label="Chỉ số" loading={mineResource.loading || work.loading} items={stats} />
    {error && <p className="badge b-danger" role="alert" style={{ alignSelf: "flex-start" }}>{String(error)}</p>}
    <div className="split"><div className="col" style={{ flex: "2.4 1 780px", gap: 16 }}>
      <div className="tabs" role="tablist">
        <button role="tab" type="button" aria-selected={tab === "mine"} onClick={() => setTab("mine")}>Đã lưu <span className="count">{mine.length}</span></button>
        <button role="tab" type="button" aria-selected={tab === "shared"} onClick={() => setTab("shared")}>Được chia sẻ với bạn <span className="count" style={tab === "shared" ? undefined : { background: "var(--subtle)", color: "var(--text-2)" }}>{shared.length}</span></button>
      </div>
      <section className="card" aria-label={tab === "mine" ? "Mô phỏng đã lưu" : "Mô phỏng được chia sẻ với bạn"}>
        {renderLoading()}
      </section>
    </div><aside className="col insight-col" style={{ flex: "1 1 280px", gap: 16 }}>
      <section className="card"><div className="card-h"><h2 className="h2">Theo chủ đề</h2><span className="muted" style={{ fontSize: 12 }}>{mine.length} mô phỏng</span></div>
        <div className="card-b form" style={{ gap: 14 }}>{renderByTopic()}</div></section>
      <section className="card"><div className="card-h"><h2 className="h2">Phạm vi chia sẻ</h2><span className="muted" style={{ fontSize: 12 }}></span></div>
        <div className="card-b form" style={{ gap: 14 }}>{scopes.map(([label, value], index) => hrow(label, value, Math.max(...scopes.map(entry => entry[1])), index))}</div></section>
    </aside></div>
  </main>;
}
