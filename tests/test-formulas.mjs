// node tests/test-formulas.mjs
import assert from "node:assert/strict";
import { convertFormula, formulaUpdates } from "../src/features/migration/formulas.mjs";

const cases = [
  ["@abilities.str.total > 0 ? 4 : 0", "ifelse(gt(@abilities.str.total, 0), 4, 0)"],
  ["@skills.per.rank >= 10 ? 6 : 3", "ifelse(gte(@skills.per.rank, 10), 6, 3)"],
  ["(@abilities.dex.mod > @abilities.str.mod ? @abilities.dex.mod - @abilities.str.mod : 0)", "(ifelse(gt(@abilities.dex.mod, @abilities.str.mod), @abilities.dex.mod - @abilities.str.mod, 0))"],
  ["@a < 3 ? 1 : (floor(@b / 2))", "ifelse(lt(@a, 3), 1, (floor(@b / 2)))"],
  ["@a < 4 ? 1 : @a < 8 ? 2 : 3", "ifelse(lt(@a, 4), 1, ifelse(lt(@a, 8), 2, 3))"],
  ["(@armor.type < 1 && @shield.type < 1 && @enc < 1 ? 1 : 0) * (@wis + floor(@lvl / 4))", "(ifelse(and(lt(@armor.type, 1), lt(@shield.type, 1), lt(@enc, 1)), 1, 0)) * (@wis + floor(@lvl / 4))"],
  ["@a * (@b < 1 && @c < 2)", "@a * (and(lt(@b, 1), lt(@c, 2)))"],
  ["@a >= 5 ? 2 : ((@a >= 2 && @a < 5) ? 1 : 0)", "ifelse(gte(@a, 5), 2, (ifelse((and(gte(@a, 2), lt(@a, 5))), 1, 0)))"],
  ["1 + @a >= 3 ? 2 : 1", "ifelse(gte(1 + @a, 3), 2, 1)"],
  ["(@a >= 5 ? 2 : 1)d6 + (min(3, @b))", "(ifelse(gte(@a, 5), 2, 1))d6 + (min(3, @b))"],
  ["@a > 5 ? max(1, floor(@a / 2 / 3)) * 2 : 0", "ifelse(gt(@a, 5), max(1, floor(@a / 2 / 3)) * 2, 0)"],
  ["@a == 2 || @b != 3 ? 1 : 0", "ifelse(or(eq(@a, 2), ne(@b, 3)), 1, 0)"],
];
for (const [input, expected] of cases) assert.equal(convertFormula(input), expected, input);

// Left alone: nothing to convert, dice modifiers, flavor, scripts, markup, broken input, already converted.
for (const same of [
  "4", "@abilities.str.mod + 2", "4d6kh3", "1d20cs>=19 + 2", "2d6x>5", "1d6[fire > ice]", "min(5 * @spheres.talents.x.value, @attributes.hd.total)",
  "if (d.armor.type < 1) { result.value = 2; }", "<p>text</p>", "@a > 2 ? 3", "ifelse(gt(@a, 2), 3, 1)", "",
]) assert.equal(convertFormula(same), same, same);
assert.equal(convertFormula(undefined), undefined);
// Converting twice changes nothing more.
for (const [, expected] of cases) assert.equal(convertFormula(expected), expected, expected);

const system = {
  changes: { abc: { formula: "@a > 0 ? 4 : 0", target: "str" }, def: { formula: "2" } },
  description: { value: "a > b ? c : d" },
  actions: { x: { damage: { parts: [{ formula: "@cl >= 5 ? 2 : 1", types: ["fire"] }, { formula: "1d6" }] }, uses: { maxFormula: "@a<2?1:0" } } },
};
assert.deepEqual(formulaUpdates(system, "system"), {
  "system.changes.abc.formula": "ifelse(gt(@a, 0), 4, 0)",
  "system.actions.x.damage.parts": [{ formula: "ifelse(gte(@cl, 5), 2, 1)", types: ["fire"] }, { formula: "1d6" }],
  "system.actions.x.uses.maxFormula": "ifelse(lt(@a, 2), 1, 0)",
});
assert.equal(system.actions.x.damage.parts[0].formula, "@cl >= 5 ? 2 : 1", "input is not changed in place");
assert.deepEqual(formulaUpdates({ changes: { a: { formula: "3" } } }, "system"), {});
// Old skill ids in formulas, with the mapping Pathfinder supplies in the game.
const ids = { per: "perception", "crf.subSkills.crf1": "craft.subSkills.crf1", kar: "knowledge.subSkills.arcana" };
const skillId = (id) => ids[id] ?? id;
assert.equal(convertFormula("@skills.per.rank >= 10 ? 4 : 2", skillId), "ifelse(gte(@skills.perception.rank, 10), 4, 2)");
assert.equal(convertFormula("@skills.crf.subSkills.crf1.rank + @skills.kar.rank", skillId), "@skills.craft.subSkills.crf1.rank + @skills.knowledge.subSkills.arcana.rank");
assert.equal(convertFormula("@skills.perception.rank", skillId), "@skills.perception.rank");
assert.equal(convertFormula("@skills.per.rank", () => { throw new Error("no id"); }), "@skills.per.rank");
assert.deepEqual(formulaUpdates({ changes: { a: { formula: "@skills.per.rank" } } }, "system", {}, skillId), { "system.changes.a.formula": "@skills.perception.rank" });
console.log("formulas ok");
