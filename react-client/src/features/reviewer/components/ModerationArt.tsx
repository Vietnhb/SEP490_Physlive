import s from "./ContentModeration.module.css";

type ThumbKind = "pendulum" | "projectile" | "circuit" | "spring" | "atom";

function pickThumbKind(topic?: string, title?: string): ThumbKind {
  const text = `${topic ?? ""} ${title ?? ""}`.toLowerCase();
  if (text.includes("lò xo") || text.includes("lo xo") || text.includes("spring")) return "spring";
  if (text.includes("con lắc") || text.includes("con lac") || text.includes("dao động") || text.includes("pendulum") || text.includes("oscill")) return "pendulum";
  if (text.includes("mạch") || text.includes("điện") || text.includes("ohm") || text.includes("wheatstone") || text.includes("circuit") || text.includes("current")) return "circuit";
  if (text.includes("ném") || text.includes("rơi") || text.includes("chuyển động") || text.includes("động học") || text.includes("kinemat") || text.includes("projectile")) return "projectile";
  return "atom";
}

/** Compact 44x44 physics thumbnail SVG matched to a simulation's topic/title. */
export function SimulationTopicThumb({ topic, title }: Readonly<{ topic?: string; title?: string }>) {
  const kind = pickThumbKind(topic, title);

  if (kind === "pendulum") {
    return (
      <svg className={s.thumbSvg} viewBox="0 0 48 48" fill="none" aria-hidden="true">
        <line x1="10" y1="9" x2="38" y2="9" stroke="#1E3A5F" strokeWidth="1.6" strokeLinecap="round" />
        <line x1="24" y1="9" x2="24" y2="35" stroke="#94A3B8" strokeWidth="1.1" strokeDasharray="2.5 2.5" />
        <path d="M15 35 A 26 26 0 0 0 32 34" stroke="#94A3B8" strokeWidth="1.1" strokeDasharray="2.5 2.5" />
        <line x1="24" y1="9" x2="32" y2="33" stroke="#1E3A5F" strokeWidth="1.5" />
        <circle cx="32" cy="34" r="4.5" fill="#23919A" stroke="#1E3A5F" strokeWidth="1.3" />
      </svg>
    );
  }

  if (kind === "projectile") {
    return (
      <svg className={s.thumbSvg} viewBox="0 0 48 48" fill="none" aria-hidden="true">
        <line x1="8" y1="38" x2="41" y2="38" stroke="#64748B" strokeWidth="1.3" strokeLinecap="round" />
        <line x1="10" y1="10" x2="10" y2="38" stroke="#CBD5E1" strokeWidth="1.1" />
        <path d="M10 37 Q 24 8 39 37" stroke="#23919A" strokeWidth="1.6" strokeDasharray="3 2.5" />
        <line x1="10" y1="37" x2="19" y2="23" stroke="#5B4BC4" strokeWidth="1.5" strokeLinecap="round" />
        <circle cx="24" cy="22" r="3.4" fill="#23919A" stroke="#1E3A5F" strokeWidth="1.2" />
      </svg>
    );
  }

  if (kind === "circuit") {
    return (
      <svg className={s.thumbSvg} viewBox="0 0 48 48" fill="none" aria-hidden="true">
        <rect x="11" y="13" width="26" height="22" rx="2" stroke="#1E3A5F" strokeWidth="1.4" />
        <rect x="19" y="10" width="10" height="6" rx="1.5" fill="#E6F4F5" stroke="#23919A" strokeWidth="1.3" />
        <circle cx="24" cy="35" r="3.5" fill="#FFFFFF" stroke="#23919A" strokeWidth="1.4" />
        <line x1="8" y1="22" x2="14" y2="22" stroke="#1E3A5F" strokeWidth="1.6" />
        <line x1="9.5" y1="25" x2="12.5" y2="25" stroke="#1E3A5F" strokeWidth="1.6" />
      </svg>
    );
  }

  if (kind === "spring") {
    return (
      <svg className={s.thumbSvg} viewBox="0 0 48 48" fill="none" aria-hidden="true">
        <line x1="13" y1="8" x2="35" y2="8" stroke="#1E3A5F" strokeWidth="1.6" strokeLinecap="round" />
        <path d="M24 8 V12 L20 14.5 L28 17.5 L20 20.5 L28 23.5 L20 26.5 L24 29 V31" stroke="#475569" strokeWidth="1.4" strokeLinejoin="round" />
        <rect x="17" y="31" width="14" height="9" rx="2" fill="#23919A" stroke="#1E3A5F" strokeWidth="1.2" />
      </svg>
    );
  }

  return (
    <svg className={s.thumbSvg} viewBox="0 0 48 48" fill="none" aria-hidden="true">
      <ellipse cx="24" cy="24" rx="15" ry="6.5" transform="rotate(30 24 24)" stroke="#23919A" strokeWidth="1.4" />
      <ellipse cx="24" cy="24" rx="15" ry="6.5" transform="rotate(-30 24 24)" stroke="#1E3A5F" strokeWidth="1.4" />
      <circle cx="24" cy="24" r="3" fill="#23919A" />
    </svg>
  );
}
