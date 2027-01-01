import { useMemo } from "react";
import { useResource } from "../../../shared/hooks/operationsData";
import { usePlanEnded } from "../../../shared/hooks/useSchoolPlan";
import { dayTimeText } from "../../../shared/lib/dateText";
import type { LibraryItem } from "../../../shared/types/physlive";
import Icon from "../../../shared/ui/LearningIcon";
import { ShimmerRows } from "../../../shared/ui/Shimmer";
import LibraryCover from "../../library/components/LibraryCover";
import { physicsField, physicsKind } from "../../library/model/physicsTopic";
import type { SimulationWorkspaceModel } from "../hooks/useSimulationWorkspace";
import type { QuickExample } from "../model/quickExamples";
import BuildingProgress from "./BuildingProgress";
import { QuickExampleGlyph } from "./QuickExampleGlyph";
import s from "./SimulationEntry.module.css";

const RECENT = 4;

/** The page a simulation starts from: one box for the problem, examples to fill it with, and the latest saved simulations. */
export default function SimulationEntry({ input, library, onOpen, onSelectExample }: Readonly<Pick<SimulationWorkspaceModel, "input"> & {
  /** Absent for readers who keep no library. */
  library?: SimulationWorkspaceModel["library"];
  onOpen: (item: LibraryItem) => Promise<void>;
  onSelectExample: (description: string) => void;
}>) {
  const { text, setText, sourceFile, previewUrl, busy, error, workingSince, acceptImage, removeImage, normalize, opening } = input;
  const planEnded = usePlanEnded();
  // the admin keeps these (at most four)
  const examples = useResource<QuickExample[]>("/quick-examples");
  const waiting = busy || opening;
  if (opening) return <div className={s.scroll}><div className={s.page}><BuildingProgress phase="open" since={workingSince} /></div></div>;
  return <div className={s.scroll}><div className={s.page}>
    <section aria-labelledby="simulation-entry-title">
      <h2 id="simulation-entry-title" className={s.title}>Nhập đề bài để dựng mô phỏng</h2>
      {error && <div className="simulation-error" role="alert">{error}</div>}
      {/* one place for every kind of description: text, pasted LaTeX, or a photo with an optional note */}
      <form className={s.composer} onSubmit={normalize}>
        {previewUrl && <figure className={s.photo}>
          <img src={previewUrl} alt="Ảnh đề bài đã thêm" />
          <button type="button" aria-label="Bỏ ảnh" title="Bỏ ảnh" onClick={removeImage}><Icon name="close" /></button>
        </figure>}
        <textarea id="simulation-input" maxLength={20000} rows={sourceFile ? 2 : 5} value={text} onChange={event => setText(event.target.value)}
          aria-labelledby="simulation-entry-title" aria-describedby="simulation-input-help"
          placeholder={sourceFile ? "Ghi chú thêm (không bắt buộc)" : "Ví dụ: Ném ngang một vật từ độ cao 20 m với vận tốc đầu 15 m/s. Tính tầm xa…"} />
        <div className={s.bar}>
          <label className={s.attach}>
            <Icon name="camera" />{sourceFile ? "Đổi ảnh" : "Thêm ảnh"}
            <input type="file" accept="image/png,image/jpeg,image/webp" onChange={event => {
              const file = event.target.files?.[0];
              if (file) acceptImage(file);
              event.target.value = "";
            }} />
          </label>
          <span id="simulation-input-help" className={s.hint}>Dán hoặc kéo ảnh đề bài vào đây cũng được</span>
          <button type="submit" className={s.send} disabled={busy || planEnded || (!sourceFile && !text.trim())}>{busy ? "Đang đọc…" : "Tiếp tục"}</button>
        </div>
      </form>
    </section>

    {waiting && <BuildingProgress phase="read" since={workingSince} />}

    {!waiting && (examples.loading || Boolean(examples.data?.length)) && <section aria-labelledby="simulation-examples-heading">
      <h3 id="simulation-examples-heading" className={s.heading}>Thử với đề có sẵn</h3>
      <div className={s.examples}>
        {examples.loading && <ShimmerRows rows={2} thumb={{ width: 44, height: 44 }} rowHeight={78} label="Đang tải ví dụ…" />}
        {(examples.data ?? []).slice(0, 4).map(example => <button key={example.id} type="button" className={s.example} onClick={() => onSelectExample(example.text)}>
          <span className={s.glyph} data-field={physicsField(physicsKind(example.label, example.text))}><QuickExampleGlyph example={example} /></span>
          <span className={s.words}><strong>{example.label}</strong><small>{example.text}</small></span>
        </button>)}
      </div>
    </section>}

    {!waiting && library && <Recent library={library} onOpen={onOpen} />}
  </div></div>;
}

/** The latest saved simulations, each with its own picture. Nothing is said while there are none: the library beside it does. */
function Recent({ library, onOpen }: Readonly<{ library: SimulationWorkspaceModel["library"]; onOpen: (item: LibraryItem) => Promise<void> }>) {
  const items = useMemo(() => [...library.items].sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .filter((item, index, all) => all.findIndex(other => other.simulationId === item.simulationId) === index).slice(0, RECENT), [library.items]);
  if (!library.loading && !items.length) return null;
  return <section aria-labelledby="simulation-recent-heading">
    <h3 id="simulation-recent-heading" className={s.heading}>Tạo gần đây</h3>
    <div className={s.recents}>
      {items.length === 0 && Array.from({ length: RECENT }, (_, index) => <span key={index} className={s.waiting} aria-hidden="true" />)}
      {items.map(item => <button key={item.id} type="button" className={s.recent} title={item.title} disabled={Boolean(library.openingId)} onClick={() => void onOpen(item)}>
        <span className={s.cover}><LibraryCover item={item} topic={library.topicName?.(item.topic)} /></span>
        <strong>{item.title}</strong>
        <small>{library.openingId === item.id ? "Đang mở…" : dayTimeText(item.createdAt)}</small>
      </button>)}
    </div>
  </section>;
}
