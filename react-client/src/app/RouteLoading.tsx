import { useLocation } from "react-router-dom";
import { getToken } from "../shared/lib/token";
import { PageLoading, ShellLoading } from "../shared/ui/Shimmer";

const folded = (key: string, value: string) => { try { return localStorage.getItem(key) === value; } catch { return false; } };
const inside = (pathname: string, ...areas: string[]) => areas.some(area => pathname === area || pathname.startsWith(area + "/"));

/** Width of the menu the page at this address will have, or null for a page without one. */
function menuWidth(pathname: string) {
  if (pathname === "/workspace") return 64;
  if (inside(pathname, "/teacher", "/lab", "/department", "/assignments")) return folded("physlive.teacher.sideFolded", "1") ? 64 : 240;
  if (inside(pathname, "/student", "/school", "/manager", "/admin", "/reviewer")) return folded("physlive.sidebar", "collapsed") ? 68 : 264;
  return null;
}

/** Shown while a page opens for the first time: the area's own frame when the visitor is signed in, so only its content fills in later. */
export default function RouteLoading() {
  const { pathname } = useLocation();
  const width = getToken() ? menuWidth(pathname) : null;
  return width === null
    ? <main className="route-loading" aria-busy="true"><PageLoading /></main>
    : <ShellLoading sidebarWidth={width} />;
}
