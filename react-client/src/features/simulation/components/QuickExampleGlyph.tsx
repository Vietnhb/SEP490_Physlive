import { API_URL } from "../../../config/api";
import type { QuickExample } from "../model/quickExamples";
import { PhysicsGlyph } from "./PhysicsGlyph";

/** The example's own picture when it has one, otherwise its built-in drawing. */
export function QuickExampleGlyph({ example }: Readonly<{ example: QuickExample }>) {
  if (example.hasImage)
    return <img className="physics-glyph" src={`${API_URL}/quick-examples/${example.id}/image?v=${encodeURIComponent(example.updatedAt)}`} alt="" />;
  return <PhysicsGlyph kind={example.glyph ?? "projectile"} />;
}
