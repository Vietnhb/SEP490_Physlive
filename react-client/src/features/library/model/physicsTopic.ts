/** The phenomenon an illustration shows. */
export type PhysicsKind = "projectile" | "freefall" | "incline" | "vehicle" | "collision" | "circular" | "forces"
  | "pendulum" | "spring" | "wave" | "optics" | "circuit" | "induction" | "gas" | "general";
/** The branch of physics; each has its own colour (--field-* in tokens.css). */
export type PhysicsField = "motion" | "waves" | "electric" | "heat" | "general";

const word = (pattern: string) => new RegExp(String.raw`(?<!\p{L})(?:${pattern})(?!\p{L})`, "iu");

/** The most specific phenomenon first: "con lắc lò xo" is a spring, "va chạm của hai xe" a collision. */
const RULES: readonly [PhysicsKind, RegExp][] = [
  ["spring", word("lò xo|đàn hồi|spring")],
  ["pendulum", word("con lắc|pendulum|dao động|oscillations?")],
  ["collision", word("va chạm|động lượng|collisions?|momentum")],
  ["induction", word("máy biến áp|biến áp|cảm ứng|từ trường|từ thông|nam châm|transformer|magnetic")],
  ["circuit", word("mạch điện|mạch|dòng điện|điện trở|tụ điện|hiệu điện thế|điện|circuit|electric")],
  ["optics", word("thấu kính|khúc xạ|phản xạ|ánh sáng|gương|lens|optics?")],
  ["wave", word("sóng|giao thoa|âm thanh|waves?")],
  ["gas", word("chất khí|khối khí|lượng khí|khí lí tưởng|khí lý tưởng|nhiệt|đẳng nhiệt|đẳng áp|đẳng tích|chất lỏng|gas|thermal")],
  ["incline", word("mặt phẳng nghiêng|mặt nghiêng|dốc|incline")],
  ["projectile", word("ném|projectile")],
  ["freefall", word("rơi|thả|free ?fall")],
  ["circular", word("chuyển động tròn|tròn đều|hướng tâm|vệ tinh|quỹ đạo tròn|circular|orbit")],
  ["vehicle", word("xe|ô tô|oto|chuyển động thẳng|thẳng đều|biến đổi đều|hãm phanh|tăng tốc|kinematics?")],
  ["forces", word("lực|ma sát|newton|cân bằng|forces?")],
];

const FIELDS: Record<PhysicsKind, PhysicsField> = {
  projectile: "motion", freefall: "motion", incline: "motion", vehicle: "motion", collision: "motion", circular: "motion", forces: "motion",
  pendulum: "waves", spring: "waves", wave: "waves", optics: "waves", circuit: "electric", induction: "electric", gas: "heat", general: "general",
};

/**
 * The phenomenon named by the first text that names one (pass the title first, the problem text last).
 * A text that names none gives the general drawing, never a guessed phenomenon.
 */
export function physicsKind(...texts: readonly (string | null | undefined)[]): PhysicsKind {
  for (const text of texts) {
    const found = text && RULES.find(([, pattern]) => pattern.test(text.normalize("NFC")));
    if (found) return found[0];
  }
  return "general";
}

export const physicsField = (kind: PhysicsKind): PhysicsField => FIELDS[kind];
