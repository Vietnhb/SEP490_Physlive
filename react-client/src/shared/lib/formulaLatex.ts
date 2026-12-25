/** Presentation only. Never evaluates expressions or writes schema mathematics. */
import { FormulaError, parseFormula, tokenPattern } from "./equationAst.ts";

/** The operators a written relation may use: an ellipsis, two-character comparisons, then single symbols. */
const RELATION_SYMBOLS = /\.\.\.|[<>!=]=|[-+*/^()|,'=~<>]/;

const GREEK = new Set("alpha beta gamma delta epsilon zeta eta theta iota kappa lambda mu nu xi pi rho sigma tau upsilon phi chi psi omega Gamma Delta Theta Lambda Xi Pi Sigma Upsilon Phi Psi Omega".split(" "));
const PRECEDENCE: Record<string, number> = { add: 1, sub: 1, mul: 2, div: 2, neg: 3, pow: 4 };
const FUNCTIONS: Record<string, string> = { sin: "sin", cos: "cos", tan: "tan", exp: "exp", log: "ln", asin: "arcsin", acos: "arccos", atan: "arctan", min: "min", max: "max" };
const MAX_LENGTH = 12000;
const MAX_DEPTH = 64;
const UNDERSCORE = String.raw`\_`;
const THIN_SPACE = String.raw`\,`;
const PRIME = String.raw`\prime `;
function symbolLatex(name: string): string {
  if (!/^[A-Za-z_]\w*$/.test(name)) throw new FormulaError("Tên đại lượng không hợp lệ");
  const atom = (part: string): string => {
    if (GREEK.has(part)) return `\\${part}`;
    const delta = /^Delta([A-Z][A-Za-z]*)(\d*)$/.exec(part);
    if (delta) return String.raw`\Delta ${atom(delta[1] + delta[2])}`;
    const numbered = /^([A-Za-z]+)(\d+)$/.exec(part);
    if (numbered) return `${atom(numbered[1])}_{${numbered[2]}}`;
    if (/^\d+$/.test(part)) return part;
    return part.length === 1 ? part : String.raw`\mathrm{${part || UNDERSCORE}}`;
  };
  const [base, ...subscript] = name.split("_");
  const numberedBase = subscript.length && (/^([A-Za-z]+)(\d+)$/.exec(base));
  if (numberedBase) return `${atom(numberedBase[1])}_{${[numberedBase[2], ...subscript].map(atom).join(THIN_SPACE)}}`;
  return atom(base) + (subscript.length ? `_{${subscript.map(atom).join(THIN_SPACE)}}` : "");
}

/** if(condition, a, b): a where the condition holds (a bare expression holds when it is positive), b elsewhere. */
const casesLatex = (condition: string, met: string, otherwise: string) => {
  const holds = /[<>=]|\\(?:le|ge|ne)\b/.test(condition) ? condition : `${condition} > 0`;
  return String.raw`\begin{cases} ${met} & \text{khi } ${holds} \\ ${otherwise} & \text{còn lại} \end{cases}`;
};

type Render = (value: unknown) => string;
type Wrap = (value: unknown, minimum: number) => string;

const numberLatex = (value: number) => {
  if (!Number.isFinite(value)) throw new FormulaError("Giá trị không hữu hạn");
  // the braces keep KaTeX from spacing the decimal comma like a list
  return String(value).replace(".", "{,}").replace(/e\+?(-?\d+)$/i, String.raw`\times 10^{$1}`);
};

/** How tightly a stored node binds: a negative literal reads like a sign, plain values and calls never need brackets. */
const priorityOf = (value: unknown): number => {
  if (typeof value === "number" && value < 0) return 3;
  if (Array.isArray(value)) return PRECEDENCE[value[0]] ?? 5;
  return 5;
};

/** One-argument operations, or null when the stored operation is not one of them. */
function unaryLatex(op: unknown, a: unknown, child: Render, wrap: Wrap): string | null {
  if (op === "neg") return `-${wrap(a, 4)}`;
  if (op === "sqrt") return String.raw`\sqrt{${child(a)}}`;
  if (op === "abs") return String.raw`\left|${child(a)}\right|`;
  if (op === "floor") return String.raw`\left\lfloor ${child(a)}\right\rfloor`;
  if (op === "sign") return String.raw`\operatorname{sgn}\left(${child(a)}\right)`;
  const name = FUNCTIONS[op as string];
  return name ? `\\${name}\\left(${child(a)}\\right)` : null;
}

/** Two-argument operations, or null when the stored operation is not one of them. */
function binaryLatex(op: unknown, a: unknown, b: unknown, child: Render, wrap: Wrap): string | null {
  if (op === "min" || op === "max") return `\\${op}\\left(${child(a)},\\, ${child(b)}\\right)`;
  if (op === "mod") return String.raw`${wrap(a, 3)} \bmod ${wrap(b, 3)}`;
  if (op === "atan2") return String.raw`\operatorname{atan2}\left(${child(a)},\, ${child(b)}\right)`;
  if (op === "div") return String.raw`\frac{${child(a)}}{${child(b)}}`;
  if (op === "pow") return `${wrap(a, 5)}^{${child(b)}}`;
  if (op === "add") return `${wrap(a, 1)} + ${wrap(b, 2)}`;
  if (op === "sub") return `${wrap(a, 1)} - ${wrap(b, 2)}`;
  if (op === "mul") return String.raw`${wrap(a, 2)} \cdot ${wrap(b, 3)}`;
  return null;
}

/** Walk the actual AST; fractions, signs and powers keep their original grouping. */
export function astLatex(ast: unknown): string {
  let nodes = 0;
  const walk = (node: unknown, depth: number): string => {
    if (++nodes > 2000 || depth > MAX_DEPTH) throw new FormulaError("Công thức quá phức tạp để hiển thị");
    if (typeof node === "number") return numberLatex(node);
    if (typeof node === "string") return symbolLatex(node);
    if (!Array.isArray(node) || node.length < 2 || node.length > 4) throw new FormulaError("Công thức lưu sai định dạng");
    const [op, a, b, c] = node;
    const child = (value: unknown) => walk(value, depth + 1);
    const wrap = (value: unknown, minimum: number) => {
      const text = child(value);
      return priorityOf(value) < minimum ? String.raw`\left(${text}\right)` : text;
    };
    let text: string | null = null;
    if (node.length === 2) text = unaryLatex(op, a, child, wrap);
    else if (node.length === 3) text = binaryLatex(op, a, b, child, wrap);
    else if (op === "if") text = casesLatex(child(a), child(b), child(c));
    if (text === null) throw new FormulaError(`Phép toán hiển thị chưa hỗ trợ: ${String(op)}`);
    return text;
  };
  return walk(ast, 0);
}

export function astEquationLatex(name: string, ast: unknown, derivative = false): string {
  const variable = symbolLatex(name);
  const left = derivative ? String.raw`\frac{\mathrm{d}${variable}}{\mathrm{d}t}` : variable;
  return `${left} = ${astLatex(ast)}`;
}

type Token = { text: string; kind: "name" | "number" | "symbol" };
type DisplayNode = { text: string; priority: number };
/** Additional textbook notation is display-only: calls, derivatives, bars and relations.
 * The existing schema parser is not relaxed and receives none of these nodes. */
function displayExpression(source: string): string {
  if (source.length > MAX_LENGTH) throw new FormulaError("Công thức quá dài");
  const tokens: Token[] = [];
  const pattern = tokenPattern(RELATION_SYMBOLS);
  let position = 0;
  while (position < source.length && source.slice(position).trim()) {
    pattern.lastIndex = position;
    const match = pattern.exec(source);
    if (!match || tokens.length > 2000) throw new FormulaError("Dòng này chứa lời giải thích hoặc cú pháp chưa hỗ trợ");
    const pickMatch = () => {
      if (match[1]) return "number";
      if (match[2]) return "name";
      return "symbol";
    };
    tokens.push({ text: match[1] ?? match[2] ?? match[3], kind: pickMatch() });
    position = pattern.lastIndex;
  }
  let index = 0, depth = 0;
  const peek = (text: string) => tokens[index]?.text === text;
  const expect = (text: string) => { if (!peek(text)) { throw new FormulaError(`Thiếu ${text}`); } index++; };
  const wrap = (node: DisplayNode, minimum: number) => node.priority < minimum ? String.raw`\left(${node.text}\right)` : node.text;
  /** d x / dt (or d2x / dt2) as a Leibniz fraction, or null when the tokens are not that notation. */
  const leibniz = (token: Token): string | null => {
    const derivative = /^d(\d*)([A-Za-z_]\w*)$/.exec(token.text);
    // Conventional differential notation only; an ordinary identifier such as
    // "distance / dt" must not become the derivative of a made-up "istance".
    const differential = derivative && (derivative[1] || GREEK.has(derivative[2].replace(/[\d_].*$/, ""))
      || /^[A-Za-z](?:\d+|_\w+)?$/.test(derivative[2]));
    if (!differential || !derivative || !peek("/") || tokens[index + 1]?.text !== `dt${derivative[1]}`) return null;
    index += 2;
    const order = derivative[1] ? "^{" + derivative[1] + "}" : "";
    return String.raw`\frac{\mathrm{d}${order}${symbolLatex(derivative[2])}}{\mathrm{d}t${order}}`;
  };
  /** name(args): sqrt and abs keep their own signs, known functions their roman names. */
  const call = (token: Token): string => {
    index++;
    const args = [relation()];
    while (peek(",")) { index++; args.push(relation()); }
    expect(")");
    if (token.text === "sqrt" && args.length === 1) return String.raw`\sqrt{${args[0]}}`;
    if (token.text === "abs" && args.length === 1) return String.raw`\left|${args[0]}\right|`;
    if (token.text === "if" && args.length === 3) return casesLatex(args[0], args[1], args[2]);
    const name = FUNCTIONS[token.text] ? "\\" + FUNCTIONS[token.text] : symbolLatex(token.text);
    return String.raw`${name}\left(${args.join(", ")}\right)`;
  };
  const nameText = (token: Token): string => {
    const derivative = leibniz(token);
    if (derivative !== null) return derivative;
    if (token.text === "Delta" && tokens[index]?.kind === "name") return String.raw`\Delta ${symbolLatex(tokens[index++].text)}`;
    if (peek("(")) return call(token);
    return symbolLatex(token.text);
  };
  /** A name, then any primes written after it (x' and x'' bind like a power). */
  const named = (token: Token): DisplayNode => {
    const text = nameText(token);
    let primes = 0;
    while (peek("'")) { index++; primes++; }
    if (!primes) return { text, priority: 5 };
    return { text: text + `^{${PRIME.repeat(primes).trim()}}`, priority: 4 };
  };
  const primary = (): DisplayNode => {
    if (++depth > MAX_DEPTH) throw new FormulaError("Công thức quá sâu");
    const token = tokens[index++];
    if (!token) throw new FormulaError("Công thức chưa hoàn chỉnh");
    let node: DisplayNode;
    if (token.kind === "number") node = { text: astLatex(Number(token.text)), priority: 5 };
    else if (token.text === "...") node = { text: String.raw`\cdots`, priority: 5 };
    else if (token.text === "(") { const inner = relation(); expect(")"); node = { text: String.raw`\left(${inner}\right)`, priority: 5 }; }
    else if (token.text === "|") { const inner = sum().text; expect("|"); node = { text: String.raw`\left|${inner}\right|`, priority: 5 }; }
    else if (token.kind === "name") node = named(token);
    else throw new FormulaError("Cú pháp không được hỗ trợ");
    depth--;
    return node;
  };
  const power = (): DisplayNode => {
    const base = primary();
    if (!peek("^")) return base;
    index++;
    return { text: `${wrap(base, 5)}^{${unary().text}}`, priority: 4 };
  };
  const unary = (): DisplayNode => {
    if (!peek("-") && !peek("+")) return power();
    const sign = tokens[index++].text;
    // Each recursive sign/power consumes a token. Bound input before recursion.
    if (index > MAX_DEPTH && (peek("-") || peek("+"))) throw new FormulaError("Quá nhiều dấu lồng nhau");
    const operand = unary();
    return { text: `${sign}${wrap(operand, 4)}`, priority: 3 };
  };
  const product = (): DisplayNode => {
    let left = unary();
    while (peek("*") || peek("/")) {
      const op = tokens[index++].text, right = unary();
      left = { text: op === "/" ? String.raw`\frac{${left.text}}{${right.text}}` : String.raw`${wrap(left, 2)} \cdot ${wrap(right, 3)}`, priority: 2 };
    }
    return left;
  };
  const sum = (): DisplayNode => {
    let left = product();
    while (peek("+") || peek("-")) {
      const op = tokens[index++].text, right = product();
      left = { text: `${wrap(left, 1)} ${op} ${wrap(right, 2)}`, priority: 1 };
    }
    return left;
  };
  const relation = (): string => {
    let text = sum().text;
    const signs: Record<string, string> = { "=": "=", "==": "=", "~": String.raw`\sim`, "<=": String.raw`\le`, ">=": String.raw`\ge`, "!=": String.raw`\ne`, "<": "<", ">": ">" };
    while (signs[tokens[index]?.text]) { const sign = signs[tokens[index++].text]; text += ` ${sign} ${sum().text}`; }
    return text;
  };
  const text = relation();
  if (index !== tokens.length) throw new FormulaError("Không đọc được toàn bộ công thức");
  return text;
}

export type PresentedEquation = { latex: string; before?: string; after?: string };
export function equationLatex(source: string): PresentedEquation {
  const normalized = source.replaceAll(/[×·]/g, "*").replaceAll("÷", "/").replaceAll("−", "-").trim();
  if (!normalized || normalized.length > MAX_LENGTH) throw new FormulaError("Công thức trống hoặc quá dài");
  // Reuse the established schema grammar for ordinary expressions.
  const convert = (text: string): string => {
    try { return astLatex(parseFormula(text)); } catch { return displayExpression(text); }
  };
  // a value that changes in an instant: "khi condition: quantity ← new value"
  const jump = /^khi (.+): (\w+) ← (.+)$/.exec(normalized);
  if (jump) return { latex: String.raw`\text{khi } ${convert(jump[1])}\colon\quad ${symbolLatex(jump[2])} \leftarrow ${convert(jump[3])}` };
  try { return { latex: convert(normalized) }; } catch { /* Try separating prose without changing mathematics. */ }
  const colon = normalized.indexOf(":");
  if (colon >= 0) {
    const rest = equationLatex(normalized.slice(colon + 1));
    return { ...rest, before: normalized.slice(0, colon + 1) };
  }
  // A fully parsed prefix plus a clearly textual suffix is an annotation.
  // Never drop an unparsed mathematical operator or a lone symbol.
  for (const boundary of [...normalized.matchAll(/\s+/g)].reverse()) {
    const tail = normalized.slice(boundary.index + boundary[0].length);
    if (!/^(?:\([A-Za-zÀ-ỹ]|[A-Za-zÀ-ỹ])/.test(tail) || !/[À-ỹ]|[A-Za-z][ ,]+[A-Za-z]/.test(tail)) continue;
    try { return { latex: convert(normalized.slice(0, boundary.index)), after: tail }; } catch { /* Try another prose boundary. */ }
  }
  throw new FormulaError("Giữ nguyên dòng công thức chưa hỗ trợ");
}
