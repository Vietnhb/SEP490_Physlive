import type { LibraryItem } from "../../../shared/types/physlive";

/** What the library says about a simulation's check against the laws. */
export const verification = (item: LibraryItem) => item.validationStatus === "FLAGGED"
  ? { label: "Cần kiểm tra lại", tone: "b-warn", hint: "Có kết quả chưa khớp định luật (vẫn dùng và giao bài được)" }
  : { label: "Đã đạt", tone: "b-success", hint: "Đã đối chiếu với định luật của chương trình" };
