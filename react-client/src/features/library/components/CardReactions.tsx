import { ChatBubbleIcon, HeartIcon } from "@radix-ui/react-icons";
import type { LibraryItem } from "../../../shared/types/physlive";
import s from "./CardReactions.module.css";

/** How many people liked a shared simulation and how many comments it has, on its card. */
export default function CardReactions({ item }: Readonly<{ item: Pick<LibraryItem, "likes" | "comments"> }>) {
  const likes = item.likes ?? 0;
  const comments = item.comments ?? 0;
  return <span className={"studio-keep " + s.reactions}>
    <span title={`${likes} lượt thích`}><HeartIcon aria-hidden="true" />{likes}<span className="sr-only"> lượt thích</span></span>
    <span title={`${comments} bình luận`}><ChatBubbleIcon aria-hidden="true" />{comments}<span className="sr-only"> bình luận</span></span>
  </span>;
}
