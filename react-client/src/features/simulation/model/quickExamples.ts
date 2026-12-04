/** The built-in drawings of the workspace (PhysicsGlyph). */
export type GlyphKind = "projectile" | "pendulum" | "braking" | "circuit";

/** One quick example of the workspace, as the admin keeps it ("Ví dụ mô tả nhanh"). */
export type QuickExample = {
  id: string; position: number; label: string; text: string; topic: string | null;
  glyph: GlyphKind | null; hasImage: boolean; updatedAt: string;
};

/** The built-in drawings an example can use. */
export const QUICK_GLYPHS: { kind: GlyphKind; label: string }[] = [
  { kind: "pendulum", label: "Con lắc" }, { kind: "braking", label: "Xe hãm phanh" },
  { kind: "projectile", label: "Ném vật" }, { kind: "circuit", label: "Mạch điện" },
];
