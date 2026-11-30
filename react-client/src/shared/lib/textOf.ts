/**
 * Text of a value read from loosely typed JSON: strings as they are, other primitives as String() writes them,
 * lists joined by commas like String() does, objects as JSON instead of "[object Object]", and nothing for null or undefined.
 */
export function textOf(value: unknown): string {
  if (value === null || value === undefined) return "";
  if (typeof value === "string") return value;
  if (typeof value === "number" || typeof value === "boolean" || typeof value === "bigint") return String(value);
  if (Array.isArray(value)) return value.map(textOf).join(",");
  if (typeof value === "object") return JSON.stringify(value);
  return "";
}
