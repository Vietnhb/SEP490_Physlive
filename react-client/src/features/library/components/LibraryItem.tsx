import { memo } from "react";
import type { LibraryFolder, LibraryItem as LibraryItemModel } from "../../../shared/types/physlive";
import LibraryItemActions from "./LibraryItemActions";
import { originBadge, shareBadges } from "../model/shareStatus";
import { useTopicName } from "../../../shared/hooks/useTopicName";
import s from "./LibraryList.module.css";

/** Drag payload type: the id of the library item being moved to another folder. */
export const LIBRARY_ITEM_DRAG_TYPE = "application/x-physlive-library-item";

type Props = Readonly<{
  item: LibraryItemModel;
  folders: LibraryFolder[];
  currentSimulationId: string;
  opening: boolean;
  onOpen: (item: LibraryItemModel) => Promise<void>;
}>;

/** A memoized library row. Changes to another row do not repaint this item. */
const LibraryItem = memo(function LibraryItem({
  item,
  folders,
  currentSimulationId,
  opening,
  onOpen,
}: Props) {
  const topic = useTopicName()(item.topic);
  const badges = shareBadges(item);
  const origin = originBadge(item);
  return (
    <div className={s.item} draggable /* NOSONAR: drag source for moving the item; opening and actions are its buttons */ title="Kéo vào một thư mục để chuyển"
      onDragStart={event => {
        event.dataTransfer.setData(LIBRARY_ITEM_DRAG_TYPE, item.id);
        event.dataTransfer.effectAllowed = "move";
      }}>
      <button
        type="button"
        className={s.open}
        aria-current={item.simulationId === currentSimulationId || undefined}
        // the full name on hover: the list shows at most two lines of it
        title={`${item.title}
${[topic || "Vật lý", origin?.title, ...badges.map(badge => badge.label)].filter(Boolean).join(" · ")}`}
        disabled={opening}
        onClick={() => void onOpen(item)}
      >
        <span className={s.name}>{opening ? "Đang mở…" : item.title}</span>
        {(origin || badges.length > 0) && <span className={s.tags}>
          {origin && <span className={s.tag} data-state="COPY" title={origin.title} aria-label={`${origin.label}. ${origin.title}`}>{origin.label}</span>}
          {badges.map(badge => <span key={badge.label} className={s.tag} data-state={badge.state} title={badge.title} aria-label={badge.title}>{badge.label}</span>)}
        </span>}
      </button>
      <LibraryItemActions item={item} folders={folders} className={s.more} />
    </div>
  );
});

export default LibraryItem;