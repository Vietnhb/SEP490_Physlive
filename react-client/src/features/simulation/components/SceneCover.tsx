import { useEffect, useRef, useState, type ComponentProps } from "react";
import { PhysicsPoster } from "../../library/components/PhysicsPoster";
import { useWorkspaceTheme } from "../hooks/useWorkspaceTheme";
import { stillOf, type StillSource } from "./sceneStills";
import "../styles/simulation-thumb.css";

/** A picture of the simulation itself, taken when the card comes on screen; a drawing of its phenomenon when there is none to show (`source` null, or it cannot be opened). */
export function SceneCover({ source, ...drawing }: Readonly<{ source: StillSource | null } & ComponentProps<typeof PhysicsPoster>>) {
  const host = useRef<HTMLSpanElement>(null);
  const theme = useWorkspaceTheme();
  /* without an IntersectionObserver every card counts as on screen */
  const [visible, setVisible] = useState(() => typeof IntersectionObserver === "undefined");
  const [taken, setTaken] = useState<{ id: string; url: string | null } | null>(null);
  const id = source ? `${theme}|${source.key}` : "";
  const wanted = useRef(source);
  useEffect(() => { wanted.current = source; }, [source]);

  useEffect(() => {
    const element = host.current;
    if (!element || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(entries => { if (entries.some(entry => entry.isIntersecting)) { setVisible(true); observer.disconnect(); } }, { rootMargin: "120px" });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!visible || !id || !wanted.current) return;
    let active = true;
    void stillOf(wanted.current, theme).then(url => { if (active) setTaken({ id, url }); });
    return () => { active = false; };
  }, [visible, id, theme]);

  const renderCover = () => {
    if (!source) return <PhysicsPoster {...drawing} />;
    if (taken?.id !== id) return <span className="simulation-thumb__skeleton" aria-hidden="true" />;
    return taken.url ? <img className="simulation-thumb__still" src={taken.url} alt="" draggable={false} /> : <PhysicsPoster {...drawing} />;
  };
  return <span ref={host} className="simulation-thumb">{renderCover()}</span>;
}
