import { memo } from "react";
import type { LibraryFolder, LibraryItem as LibraryItemModel } from "../../../shared/types/physlive";
import LibraryItemActions from "./LibraryItemActions";
import { shareBadges } from "../model/shareStatus";
import { useTopicName } from "../../../shared/hooks/useTopicName";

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
  const topicName = useTopicName();
  const badges = shareBadges(item);
  return (
    <div className="learn-library-item" draggable /* NOSONAR: drag source for moving the item; opening and actions are its buttons */ title="Kéo vào một thư mục để chuyển"
      onDragStart={event => {
        event.dataTransfer.setData(LIBRARY_ITEM_DRAG_TYPE, item.id);
        event.dataTransfer.effectAllowed = "move";
      }}>
      <button
        type="button"
        className={item.simulationId === currentSimulationId ? "active" : ""}
        // the full name on hover: the list shows at most two lines of it
        title={`${item.title}
${[topicName(item.topic) || "Vật lý", ...badges.map(badge => badge.label)].join(" · ")}`}
        disabled={opening}
        onClick={() => void onOpen(item)}
      >
        <span>{opening ? "Đang mở…" : item.title}</span>
        <small className="library-item-meta">
          <span>{topicName(item.topic) || "Vật lý"}</span>
          {badges.map(badge => <span key={badge.label} className="library-share-tag" data-state={badge.state} title={badge.title} aria-label={badge.title}>{badge.label}</span>)}
        </small>
      </button>
      <LibraryItemActions item={item} folders={folders} />
    </div>
  );
});

export default LibraryItem;