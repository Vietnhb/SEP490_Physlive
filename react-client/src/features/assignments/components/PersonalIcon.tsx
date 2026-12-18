/** The drawn icons of "Mỗi học sinh một đề" (public/studio/ic-*.svg), in the studio's navy, teal and amber. */
export function PersonalIcon({ name, size = 20, className = "" }: Readonly<{ name: "ticket" | "mystery" | "dice"; size?: number; className?: string }>) {
  return <img src={`/studio/ic-${name}.svg`} alt="" aria-hidden="true" width={size} height={size} style={{ width: size, height: size, minWidth: size, maxWidth: size }} className={"personal-icon " + className} draggable={false} />;
}
