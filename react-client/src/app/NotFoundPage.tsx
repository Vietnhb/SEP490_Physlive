import { Button } from "@radix-ui/themes";
import { Link, useLocation } from "react-router-dom";
import s from "./NotFoundPage.module.css";

/** Shown for an address no page answers, instead of silently opening another page. */
export default function NotFoundPage({ home, homeLabel = "Về trang chính" }: Readonly<{ home: string; homeLabel?: string }>) {
  const { pathname } = useLocation();
  return <main className={"route-not-found " + s.page}>
    <img src="/studio/projectile-anim.svg" alt="" width={320} height={200} />
    <h1>Không tìm thấy trang</h1>
    <p>Địa chỉ <strong>{pathname}</strong> không tồn tại hoặc đã được đổi.</p>
    <Button asChild size="3"><Link to={home}>{homeLabel}</Link></Button>
  </main>;
}
