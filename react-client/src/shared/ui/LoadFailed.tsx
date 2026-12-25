import type { ReactNode } from "react";
import type { Loaded } from "../hooks/failedLoad";
import s from "./LoadFailed.module.css";

/**
 * What stands where data should be when it could not be loaded. A page never falls back to its empty state then:
 * "you have no classes" would be untrue.
 */
export default function LoadFailed({ parts, title }: Readonly<{ parts: readonly Loaded[]; title?: ReactNode }>) {
  const busy = parts.some(part => part.refreshing);
  return <section className={"studio-keep " + s.failed}>
    {title && <h1>{title}</h1>}
    <div role="alert">
      <img src="/studio/pendulum-teal.svg" alt="" width={120} height={84} />
      <strong>Chưa tải được dữ liệu</strong>
      <p>{parts[0]?.error}</p>
      <button type="button" disabled={busy} onClick={() => { for (const part of parts) void part.refresh(); }}>{busy ? "Đang thử lại…" : "Thử lại"}</button>
    </div>
  </section>;
}
