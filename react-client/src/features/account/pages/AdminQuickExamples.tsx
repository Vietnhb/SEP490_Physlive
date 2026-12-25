import { CardLoadingSkeleton } from "../../../shared/ui/LoadingSkeleton";
import { useEffect, useState } from "react";
import api from "../../../shared/api/client";
import { useResource } from "../../../shared/hooks/operationsData";
import { NoticeToast } from "../../../shared/ui/NoticeToast";
import { QuickExampleGlyph } from "../../simulation/components/QuickExampleGlyph";
import { QUICK_GLYPHS, type QuickExample } from "../../simulation/model/quickExamples";
import s from "./AdminQuickExamples.module.css";

const MAX = 4;
type TopicName = { topic: string; name: string };
type Draft = { label: string; text: string; topic: string; glyph: string };

const draftOf = (example?: QuickExample): Draft => ({
  label: example?.label ?? "", text: example?.text ?? "", topic: example?.topic ?? "", glyph: example?.glyph ?? "projectile",
});
const message = (error: unknown) =>
  (error as { response?: { data?: { message?: string } } })?.response?.data?.message ?? "Chưa lưu được. Thử lại sau.";

/** One example: its words, its topic, and the drawing or picture teachers see beside it. */
function ExampleEditor({ example, topics, first, last, onChanged, onMove }: Readonly<{
  example: QuickExample; topics: TopicName[]; first: boolean; last: boolean;
  onChanged: (notice: string) => void; onMove: (step: -1 | 1) => void;
}>) {
  const [draft, setDraft] = useState<Draft>(() => draftOf(example));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [open, setOpen] = useState(false);
  useEffect(() => { setDraft(draftOf(example)); }, [example]);
  const dirty = JSON.stringify(draft) !== JSON.stringify(draftOf(example));
  const run = async (action: () => Promise<unknown>, notice: string) => {
    setBusy(true); setError("");
    try { await action(); onChanged(notice); } catch (failure) { setError(message(failure)); } finally { setBusy(false); }
  };
  const save = () => run(() => api.put(`/admin/quick-examples/${example.id}`, { ...draft, topic: draft.topic || null }), "Đã lưu ví dụ.");
  const upload = (file: File | undefined) => {
    if (!file) return;
    const form = new FormData();
    form.append("file", file);
    void run(() => api.put(`/admin/quick-examples/${example.id}/image`, form), "Đã cập nhật ảnh.");
  };
  const remove = () => {
    if (!globalThis.confirm(`Xoá ví dụ "${example.label}"? Giáo viên sẽ không thấy ví dụ này nữa.`)) return;
    void run(() => api.delete(`/admin/quick-examples/${example.id}`), "Đã xoá ví dụ.");
  };

  const detailsId = `quick-example-details-${example.id}`;
  return <article className={s.card} aria-label={`Ví dụ ${example.label}`}>
    <div className={s.preview}>
      <span className={s.glyph}><QuickExampleGlyph example={{ ...example, glyph: draft.glyph as QuickExample["glyph"] }} /></span>
      <span className={s.previewCopy}><strong>{draft.label || "Chưa có tên"}</strong><small>{draft.text || "Chưa có mô tả"}</small></span>
      <button type="button" className={`${s.toggleButton} ${open ? s.toggleOpen : ""}`}
        aria-expanded={open} aria-controls={detailsId} aria-label={open ? "Thu gọn ví dụ" : "Mở ví dụ"}
        onClick={() => setOpen(value => !value)} />
    </div>
    <div id={detailsId} className={s.details} hidden={!open}>
      <div className={s.fields}>
        <label>Tên ví dụ<input className="input" value={draft.label} maxLength={80} disabled={busy}
          onChange={event => setDraft({ ...draft, label: event.target.value })} /></label>
        <label>Chủ đề<select className="input" value={draft.topic} disabled={busy} onChange={event => setDraft({ ...draft, topic: event.target.value })}>
          <option value="">Chưa gắn chủ đề</option>
          {topics.map(topic => <option key={topic.topic} value={topic.topic}>{topic.name}</option>)}
          {draft.topic && !topics.some(topic => topic.topic === draft.topic) && <option value={draft.topic}>{draft.topic} (không còn dùng)</option>}
        </select></label>
        <label className={s.wide}>Mô tả điền sẵn cho giáo viên<textarea className="input" rows={4} value={draft.text} maxLength={1500} disabled={busy}
          onChange={event => setDraft({ ...draft, text: event.target.value })} /></label>
        <label>Hình vẽ có sẵn<select className="input" value={draft.glyph} disabled={busy || example.hasImage}
          onChange={event => setDraft({ ...draft, glyph: event.target.value })}>
          {QUICK_GLYPHS.map(glyph => <option key={glyph.kind} value={glyph.kind}>{glyph.label}</option>)}
        </select></label>
        <div className={s.image}>
          <span>Ảnh riêng (PNG, JPEG, WebP, SVG; tối đa 100 KB){example.hasImage ? " — đang dùng thay hình vẽ" : ""}</span>
          <span className={s.row}>
            <label className="btn btn-sm">{example.hasImage ? "Đổi ảnh" : "Tải ảnh lên"}
              <input type="file" accept="image/png,image/jpeg,image/webp,image/svg+xml" hidden disabled={busy}
                onChange={event => { upload(event.target.files?.[0]); event.target.value = ""; }} /></label>
            {example.hasImage && <button type="button" className="btn btn-sm" disabled={busy}
              onClick={() => void run(() => api.delete(`/admin/quick-examples/${example.id}/image`), "Đã bỏ ảnh, dùng lại hình vẽ.")}>Bỏ ảnh</button>}
          </span>
        </div>
      </div>
      {error && <p className={s.error} role="alert">{error}</p>}
      <footer className={s.actions}>
        <button type="button" className="btn btn-sm" disabled={busy || first} onClick={() => onMove(-1)} aria-label="Đưa lên trước">↑ Lên</button>
        <button type="button" className="btn btn-sm" disabled={busy || last} onClick={() => onMove(1)} aria-label="Đưa xuống sau">↓ Xuống</button>
        <span className={s.spacer} />
        <button type="button" className="btn btn-sm" disabled={busy} onClick={remove}>Xoá</button>
        <button type="button" className="btn btn-sm btn-primary" disabled={busy || !dirty || !draft.label.trim() || !draft.text.trim()} onClick={() => void save()}>Lưu</button>
      </footer>
    </div>
  </article>;
}

/** ADMIN keeps the quick examples teachers see when they start a simulation ("Ví dụ mô tả nhanh"). */
export default function AdminQuickExamples() {
  const examples = useResource<QuickExample[]>("/admin/quick-examples");
  const topicNames = useResource<TopicName[]>("/admin/quick-examples/topics");
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const list = examples.data ?? [];
  const topics = [...(topicNames.data ?? [])].sort((a, b) => a.name.localeCompare(b.name, "vi"));
  const changed = (text: string) => { setNotice(text); setError(""); void examples.refresh(); };
  const move = async (index: number, step: -1 | 1) => {
    const ids = list.map(example => example.id);
    [ids[index], ids[index + step]] = [ids[index + step], ids[index]];
    try { await api.put("/admin/quick-examples/order", { ids }); changed("Đã đổi thứ tự."); } catch (failure) { setError(message(failure)); }
  };
  const add = async () => {
    try {
      await api.post("/admin/quick-examples", { label: "Ví dụ mới", text: "Mô tả tình huống vật lý để giáo viên chỉnh sửa.", topic: null, glyph: "projectile" });
      changed("Đã thêm ví dụ. Hãy sửa nội dung rồi bấm Lưu.");
    } catch (failure) { setError(message(failure)); }
  };

  return <section className={s.page}>
    <header className={s.head}>
      <div>
        <h1>Ví dụ mô tả nhanh</h1>
        <p>Các ví dụ giáo viên thấy khi tạo mô phỏng mới, theo đúng thứ tự dưới đây (tối đa {MAX}). Hãy gắn mỗi ví dụ với chủ đề của nó và chọn hình phù hợp.</p>
      </div>
      <button type="button" className="btn btn-primary" disabled={list.length >= MAX || examples.loading} onClick={() => void add()}>
        Thêm ví dụ ({list.length}/{MAX})
      </button>
    </header>
    <NoticeToast message={notice} onDismiss={() => setNotice("")} />
    {(error || examples.error) && <p className={s.error} role="alert">{error || examples.error}</p>}
    {examples.loading && <CardLoadingSkeleton cards={1} height={260} label="Đang tải ví dụ…" />}
    {!examples.loading && list.length === 0 && <p>Chưa có ví dụ nào. Giáo viên sẽ không thấy mục "Ví dụ mô tả nhanh" cho tới khi bạn thêm.</p>}
    <div className={s.list}>
      {list.map((example, index) => <ExampleEditor key={example.id} example={example} topics={topics}
        first={index === 0} last={index === list.length - 1} onChanged={changed} onMove={step => void move(index, step)} />)}
    </div>
  </section>;
}
