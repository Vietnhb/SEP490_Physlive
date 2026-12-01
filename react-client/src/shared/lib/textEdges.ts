// Trimming the end of a label by scanning characters, so no input can make it slow.
const isSpace = (ch: string) => /\s/.test(ch);

/** The text without a final "(…)" (no brackets inside) and the spaces around it: "Vận tốc (m/s)" → "Vận tốc". */
export function withoutUnitSuffix(text: string): string {
  const trimmed = text.trimEnd();
  if (!trimmed.endsWith(")")) return text;
  const open = trimmed.lastIndexOf("(");
  if (open < 0 || trimmed.slice(open + 1, -1).includes(")")) return text;
  return trimmed.slice(0, open).trimEnd();
}

/** The text without its last, possibly cut, word and the spaces before it; unchanged when it has no space. */
export function withoutLastWord(text: string): string {
  let start = text.length;
  while (start > 0 && !isSpace(text[start - 1])) start--;
  if (start === 0) return text;
  let end = start;
  while (end > 0 && isSpace(text[end - 1])) end--;
  return text.slice(0, end);
}
