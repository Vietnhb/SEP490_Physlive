import { Link } from "react-router-dom";
import { userHome } from "../auth/permissions";
import type { User } from "../auth/types";
import s from "./BackHome.module.css";
import LearningIcon from "./LearningIcon";

/** The way out of a page that stands outside its role's area: the page's first line, above its columns. */
export default function BackHome({ user }: Readonly<{ user: User | null }>) {
  return <Link to={userHome(user)} className={s.link}><LearningIcon name="back" />Trang chính</Link>;
}
