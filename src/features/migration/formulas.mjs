/**
 * Pathfinder 12 dropped `a > b ? x : y`, `&&` and `||` from formulas. Old content is full of them,
 * and each one now fails to parse. Rewrite them with PF1's logic functions:
 * `ifelse(gt(a, b), x, y)`, `and(a, b)`, `or(a, b)`.
 * No Foundry imports here, so `tests/test-formulas.mjs` can run it in Node.
 */

const COMPARE = { ">=": "gte", "<=": "lte", "==": "eq", "===": "eq", "!=": "ne", "!==": "ne", ">": "gt", "<": "lt" };
// Dice with modifiers (`4d6kh3`, `d20cs>=19`, `2d6x>5`) and flavor text are kept as they are.
const FLAVOR = /^\[[^\]]*\]/;
const DICE = /^\d*d\d+(?:[a-z]+(?:(?:[<>]=?|=)?\d+)?)+/i;

/**
 * @param {string} formula
 * @param {(oldId: string) => string} [skillId] - Maps a Pathfinder 11 skill id (`per`, `crf.subSkills.crf1`)
 *   to its Pathfinder 12 path. Pathfinder's own migration only looks for `@skill.` and misses `@skills.`.
 * @returns {string} The formula in Pathfinder 12 form, or the input when nothing needs to change.
 */
export function convertFormula(formula, skillId) {
  if (typeof formula !== "string") return formula;
  if (skillId && formula.includes("@skills.")) {
    formula = formula.replace(/@skills\.([A-Za-z0-9]+(?:\.subSkills\.[A-Za-z0-9]+)?)(?=\.)/g, (match, id) => {
      try {
        return `@skills.${skillId(id) || id}`;
      } catch {
        return match;
      }
    });
  }
  if (!/[?<>]|[=!]=|&&|\|\|/.test(formula)) return formula;
  // Script formulas (`if (...) { result.value = ... }`) and anything with markup are not roll formulas.
  if (/[{};]|result\.|<\/?[a-z]/i.test(formula)) return formula;
  try {
    const parser = new Parser(formula);
    const out = parser.ternary();
    if (parser.pos < formula.length) return formula;
    return parser.changed ? out : formula;
  } catch {
    return formula;
  }
}

class Parser {
  constructor(text) {
    this.text = text;
    this.pos = 0;
    this.changed = false;
  }

  peek(...ops) {
    const rest = this.text.slice(this.pos).trimStart();
    return ops.find((op) => rest.startsWith(op));
  }

  take(op) {
    this.pos = this.text.indexOf(op, this.pos) + op.length;
  }

  ternary() {
    const condition = this.or();
    if (!this.peek("?")) return condition;
    this.take("?");
    const yes = this.ternary();
    if (!this.peek(":")) throw new Error("ternary without else");
    this.take(":");
    const no = this.ternary();
    this.changed = true;
    return `ifelse(${condition.trim()}, ${yes.trim()}, ${no.trim()})`;
  }

  or() {
    return this.chain("||", "or", () => this.chain("&&", "and", () => this.compare()));
  }

  chain(op, fn, next) {
    const parts = [next()];
    while (this.peek(op)) {
      this.take(op);
      parts.push(next());
    }
    if (parts.length === 1) return parts[0];
    this.changed = true;
    return `${fn}(${parts.map((p) => p.trim()).join(", ")})`;
  }

  compare() {
    const left = this.arithmetic();
    const op = this.peek("===", "!==", ">=", "<=", "==", "!=", ">", "<");
    if (!op) return left;
    this.take(op);
    const right = this.arithmetic();
    this.changed = true;
    return `${COMPARE[op]}(${left.trim()}, ${right.trim()})`;
  }

  /** Everything up to the next logic operator at this depth; brackets and function arguments are parsed inside. */
  arithmetic() {
    let out = "";
    while (this.pos < this.text.length) {
      const rest = this.text.slice(this.pos);
      // A dice term only starts where a name or number is not already running (`@grid5d6` is one name).
      const atom = rest.match(FLAVOR) ?? (/[\w.@]$/.test(out) ? null : rest.match(DICE));
      if (atom) {
        out += atom[0];
        this.pos += atom[0].length;
        continue;
      }
      const ch = rest[0];
      if (ch === "(") {
        this.pos += 1;
        const args = [this.ternary()];
        while (this.peek(",")) {
          this.take(",");
          args.push(this.ternary());
        }
        if (!this.peek(")")) throw new Error("unclosed bracket");
        this.take(")");
        out += `(${args.join(",")})`;
        continue;
      }
      if (/[?:,)<>]/.test(ch) || /^(?:&&|\|\||[=!]=)/.test(rest)) break;
      out += ch;
      this.pos += 1;
    }
    return out;
  }
}

/**
 * Collect the update for every old-style formula under `data`, as flat `path: value` pairs.
 * Arrays are replaced whole, because Foundry cannot update one array entry by path.
 * @param {object} data - Source data, for example `item._source.system`.
 * @param {string} path - Where `data` sits in the document, for example `"system"`.
 * @param {Record<string, unknown>} [out]
 * @param {(oldId: string) => string} [skillId] - See `convertFormula`.
 * @returns {Record<string, unknown>}
 */
export function formulaUpdates(data, path, out = {}, skillId = undefined) {
  for (const [key, value] of Object.entries(data ?? {})) {
    const here = `${path}.${key}`;
    if (typeof value === "string") {
      if (!/formula/i.test(key)) continue;
      const next = convertFormula(value, skillId);
      if (next !== value) out[here] = next;
    } else if (Array.isArray(value)) {
      const next = convertArray(value, key, skillId);
      if (next) out[here] = next;
    } else if (value && typeof value === "object") {
      formulaUpdates(value, here, out, skillId);
    }
  }
  return out;
}

function convertArray(list, key, skillId) {
  let changed = false;
  const next = list.map((entry) => {
    if (typeof entry === "string") {
      if (!/formula/i.test(key)) return entry;
      const converted = convertFormula(entry, skillId);
      if (converted !== entry) changed = true;
      return converted;
    }
    if (Array.isArray(entry)) {
      const converted = convertArray(entry, key, skillId);
      if (converted) changed = true;
      return converted ?? entry;
    }
    if (entry && typeof entry === "object") {
      const updates = formulaUpdates(entry, "x", {}, skillId);
      if (!Object.keys(updates).length) return entry;
      changed = true;
      const copy = structuredClone(entry);
      for (const [path, value] of Object.entries(updates)) setPath(copy, path.slice(2), value);
      return copy;
    }
    return entry;
  });
  return changed ? next : null;
}

function setPath(target, path, value) {
  const keys = path.split(".");
  const last = keys.pop();
  let node = target;
  for (const key of keys) node = node[key];
  node[last] = value;
}
