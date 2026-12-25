import { failedLoads } from "../../../shared/hooks/failedLoad";
import LoadFailed from "../../../shared/ui/LoadFailed";
import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { Button, Dialog, IconButton, Select, TextArea, TextField } from "@radix-ui/themes";
import api from "../../../shared/api/client";
import { useResource } from "../../../shared/hooks/operationsData";
import { apiMessage } from "../../../shared/lib/apiError";
import LearningIcon from "../../../shared/ui/LearningIcon";
import { CardLoadingSkeleton } from "../../../shared/ui/LoadingSkeleton";
import modal from "../../../shared/ui/ModalScroll.module.css";
import { NoticeToast } from "../../../shared/ui/NoticeToast";
import PageArt from "../../../shared/ui/PageArt";
import { useConfirm } from "../../../shared/ui/useConfirm";
import { PhysicsGlyph } from "../../simulation/components/PhysicsGlyph";
import { QuickExampleGlyph } from "../../simulation/components/QuickExampleGlyph";
import { QUICK_GLYPHS, type QuickExample } from "../../simulation/model/quickExamples";
import s from "./Admin.module.css";

const MAX = 4;
const URL = "/admin/quick-examples";
const NO_TOPIC = "NONE";
const MAX_IMAGE_BYTES = 100 * 1024;
type TopicName = { topic: string; name: string };

/** Writes one example; nothing reaches the teachers before it is saved. */
function ExampleDialog({ example, topics, onClose, onSaved }: Readonly<{ example?: QuickExample; topics: TopicName[]; onClose: () => void; onSaved: (notice: string) => void }>) {
  const [label, setLabel] = useState(example?.label ?? "");
  const [text, setText] = useState(example?.text ?? "");
  const [topic, setTopic] = useState(example?.topic ?? NO_TOPIC);
  const [glyph, setGlyph] = useState<NonNullable<QuickExample["glyph"]>>(example?.glyph ?? "projectile");
  const [keepsImage, setKeepsImage] = useState(example?.hasImage ?? false);
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  // set once a new example is stored, so a retry after a refused picture does not add it twice
  const id = useRef(example?.id);
  const preview = useMemo(() => file && globalThis.URL.createObjectURL(file), [file]);
  useEffect(() => () => { if (preview) globalThis.URL.revokeObjectURL(preview); }, [preview]);
  const choose = (picked?: File) => {
    if (!picked) return;
    if (picked.size > MAX_IMAGE_BYTES) { setError("Ảnh lớn hơn 100 KB. Hãy chọn ảnh nhỏ hơn."); return; }
    setError(""); setFile(picked);
  };
  const save = async (event: FormEvent) => {
    event.preventDefault();
    if (busy) return;
    setBusy(true); setError("");
    try {
      const body = { label: label.trim(), text: text.trim(), topic: topic === NO_TOPIC ? null : topic, glyph };
      if (id.current) await api.put(`${URL}/${id.current}`, body);
      else id.current = (await api.post<QuickExample>(URL, body)).data.id;
      if (file) { const form = new FormData(); form.append("file", file); await api.put(`${URL}/${id.current}/image`, form); }
      else if (example?.hasImage && !keepsImage) await api.delete(`${URL}/${id.current}/image`);
      onSaved(example ? "Đã lưu ví dụ." : "Đã thêm ví dụ.");
    } catch (cause) { setError(apiMessage(cause, "Chưa lưu được. Thử lại sau.")); setBusy(false); }
  };
  const ownImage = Boolean(file) || keepsImage;
  return <Dialog.Root open onOpenChange={open => { if (!open && !busy) onClose(); }}>
    <Dialog.Content className={modal.dialog} maxWidth="600px" aria-describedby={undefined} onInteractOutside={event => event.preventDefault()}><div className={modal.body}>
      <Dialog.Title mb="0">{example ? "Sửa ví dụ" : "Thêm ví dụ"}</Dialog.Title>
      <form className={s.form} onSubmit={event => void save(event)}>
        {error && <p className={s.problem} role="alert">{error}</p>}
        <label>Tên ví dụ<TextField.Root size="3" required maxLength={80} disabled={busy} value={label} onChange={event => setLabel(event.target.value)} /></label>
        <label>Chủ đề<Select.Root size="3" disabled={busy} value={topic} onValueChange={setTopic}><Select.Trigger aria-label="Chủ đề" /><Select.Content position="popper">
          <Select.Item value={NO_TOPIC}>Chưa gắn chủ đề</Select.Item>
          {topics.map(item => <Select.Item key={item.topic} value={item.topic}>{item.name}</Select.Item>)}
          {topic !== NO_TOPIC && !topics.some(item => item.topic === topic) && <Select.Item value={topic}>{topic} (không còn dùng)</Select.Item>}
        </Select.Content></Select.Root></label>
        <label>Đề bài điền sẵn<TextArea size="3" rows={5} required maxLength={1500} disabled={busy} value={text} onChange={event => setText(event.target.value)} /></label>
        <fieldset disabled={busy}><legend>Hình minh họa</legend>
          <div className={s.glyphs}>{QUICK_GLYPHS.map(item => <button key={item.kind} type="button" aria-pressed={!ownImage && glyph === item.kind}
            onClick={() => { setGlyph(item.kind); setFile(null); setKeepsImage(false); }}><PhysicsGlyph kind={item.kind} />{item.label}</button>)}</div>
          <div className={s.file}>
            <Button type="button" variant="soft" color="gray" asChild><label>{ownImage ? "Đổi ảnh khác" : "Dùng ảnh của bạn"}
              <input type="file" hidden accept="image/png,image/jpeg,image/webp,image/svg+xml" onChange={event => { choose(event.target.files?.[0]); event.target.value = ""; }} /></label></Button>
            {preview && <img src={preview} alt="" width={36} height={36} style={{ objectFit: "contain" }} />}
            <span>{file?.name ?? (keepsImage ? "Đang dùng ảnh đã tải lên" : "PNG, JPEG, WebP hoặc SVG, tối đa 100 KB")}</span>
          </div>
        </fieldset>
        <div className={s.formActions}><Button type="button" variant="soft" color="gray" disabled={busy} onClick={onClose}>Hủy</Button>
          <Button type="submit" loading={busy} disabled={busy || !label.trim() || !text.trim()}>Lưu</Button></div>
      </form>
    </div></Dialog.Content>
  </Dialog.Root>;
}

/** The examples a teacher can start a simulation from, shown here in the same order. */
export default function AdminQuickExamples() {
  const examples = useResource<QuickExample[]>(URL);
  const topicNames = useResource<TopicName[]>(URL + "/topics");
  const [editing, setEditing] = useState<QuickExample | "new" | null>(null);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [confirm, confirmDialog] = useConfirm();
  const list = examples.data ?? [];
  const topics = [...(topicNames.data ?? [])].sort((a, b) => a.name.localeCompare(b.name, "vi"));
  const run = async (action: () => Promise<unknown>, done: string) => {
    setBusy(true); setError("");
    try { await action(); setNotice(done); await examples.refresh(); } catch (cause) { setError(apiMessage(cause, "Chưa lưu được. Thử lại sau.")); } finally { setBusy(false); }
  };
  const move = (index: number, step: -1 | 1) => {
    const ids = list.map(example => example.id);
    [ids[index], ids[index + step]] = [ids[index + step], ids[index]];
    void run(() => api.put(URL + "/order", { ids }), "Đã đổi thứ tự.");
  };
  const remove = async (example: QuickExample) => {
    if (await confirm({ title: "Xóa ví dụ?", message: `Giáo viên sẽ không còn thấy “${example.label}”.`, confirmLabel: "Xóa", danger: true }))
      void run(() => api.delete(`${URL}/${example.id}`), "Đã xóa ví dụ.");
  };
  const add = <Button size="3" disabled={list.length >= MAX || examples.loading} onClick={() => setEditing("new")}><LearningIcon name="plus" />Thêm ví dụ</Button>;

  const failed = failedLoads(examples);
  if (failed.length) return <div className={s.page}><LoadFailed title="Ví dụ mô tả nhanh" parts={failed} /></div>;
  return <div className={s.page}>
    <header className={s.heading}>
      <div><h1>Ví dụ mô tả nhanh</h1><p>Giáo viên thấy các ví dụ này khi tạo mô phỏng mới, theo đúng thứ tự dưới đây. Tối đa {MAX} ví dụ.</p></div>
      <div className={s.headingSide}>{add}<PageArt name="examples" /></div>
    </header>
    <NoticeToast message={notice} onDismiss={() => setNotice("")} />
    {(error || examples.error) && <p className={s.problem} role="alert">{error || examples.error}</p>}
    {examples.loading && <CardLoadingSkeleton cards={4} height={300} label="Đang tải ví dụ…" />}
    {!examples.loading && !examples.error && !list.length && <div className={`${s.panel} ${s.empty}`}><p className={s.muted}>Chưa có ví dụ nào.</p></div>}
    {list.length > 0 && <ol className={s.cards}>{list.map((example, index) => <li key={example.id} className={s.card}>
      <div className={s.scene}><span className={s.order}>{index + 1}</span><QuickExampleGlyph example={example} /></div>
      <div className={s.copy}><h2>{example.label}</h2><span>{topics.find(item => item.topic === example.topic)?.name ?? (example.topic || "Chưa gắn chủ đề")}</span><p>{example.text}</p></div>
      <div className={s.cardActions}>
        <IconButton variant="soft" color="gray" disabled={busy || index === 0} aria-label={`Đưa “${example.label}” lên trước`} onClick={() => move(index, -1)}><LearningIcon name="back" /></IconButton>
        <IconButton variant="soft" color="gray" disabled={busy || index === list.length - 1} aria-label={`Đưa “${example.label}” ra sau`} onClick={() => move(index, 1)}><LearningIcon name="arrow" /></IconButton>
        <Button variant="ghost" color="red" disabled={busy} onClick={() => void remove(example)}>Xóa</Button>
        <Button variant="soft" disabled={busy} onClick={() => setEditing(example)}>Sửa</Button>
      </div>
    </li>)}</ol>}
    {editing && <ExampleDialog example={editing === "new" ? undefined : editing} topics={topics} onClose={() => setEditing(null)}
      onSaved={message => { setEditing(null); setNotice(message); void examples.refresh(); }} />}
    {confirmDialog}
  </div>;
}
