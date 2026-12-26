import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { parseRecipe } from "../src/core/recipe.js";
import { chatPrompt, fixPrompt } from "../src/core/prompt.js";

const dir = new URL("../examples/", import.meta.url), names = fs.readdirSync(dir).filter((f) => f.endsWith(".json")).sort(), request = chatPrompt("Anna and the goose");
const same = (t, want) => assert.deepEqual(parseRecipe(t), parseRecipe(want));
test("a whole copied chat opens the answer, not the example in the request", () => {
  for (const f of names) { const a = fs.readFileSync(new URL(f, dir), "utf8"); for (const reply of [a, "```json\n" + a + "\n```", `${a}\nI like the "name" part { it is good }. Change it with {"parts": []}!`]) same(`You said:\n${request}\nHere you go:\n${reply}`, a); }
});
test("a chat whose answer was cut off never opens the example", () => { const a = fs.readFileSync(new URL(names[0], dir), "utf8"); assert.throws(() => parseRecipe(`${request}\nHere you go:\n${a.slice(0, a.length / 2)}`), /cut off/); });
test("a good answer after a cut-off one is found", () => { const a = fs.readFileSync(new URL(names[0], dir), "utf8"), b = fs.readFileSync(new URL(names[1], dir), "utf8"); same(`${request}\nHere you go:\n${a.slice(0, a.length / 2)}\n\nPlease fix that.\n\n${b}\nThere!`, b); });
test("ordinary chat with a bracket in it is not called a broken recipe", () => { assert.throws(() => parseRecipe("I can make {it} funny. Shall I?"), (e) => !/cut off/.test(e.message)); });
test("a fix request holds the broken answer in one block", () => { const ticks = (t) => t.split("```").length; assert.equal(ticks(fixPrompt(["Too long."], '```json\n{"name": "x"}\n```')), ticks(fixPrompt(["Too long."], '{"name": "x"}'))); });
const read = (n) => fs.readFileSync(new URL(names[n % names.length], dir), "utf8"), part = (n, much) => read(n).slice(0, read(n).length * much), CUTS = [0.1, 0.3, 0.5, 0.7, 0.9];
test("when the last answer is cut off, no older recipe opens in its place", () => { for (const m of CUTS) for (const t of [`${request}\n${part(0, m)}\n\nAgain:\n${read(1)}\nMore cats!\n${part(2, m)}`, `${request}\n${part(0, m)}\n\n${request}\n${part(1, m)}`, `${request}\n${part(0, m)}\n${fixPrompt(["It is cut off."], `${request}\n${part(0, m)}`)}\n${part(1, m)}`]) assert.throws(() => parseRecipe(t), /cut off/); });
test("a whole answer after a cut-off one opens, with or without the request, commas too many, curly quotes or small pieces after it", () => {
  const b = read(1); for (const m of CUTS) for (const start of ["", `${request}\n`]) for (const reply of [b, b.replace(/\}\s*$/, ",}"), "```json\n" + b + "\n```", `${b}\nTry {a}, {b}, {c}, {d}, {e}, {f} or {g}.`]) same(`${start}${part(0, m)}\n\nAgain, please.\n\n${reply}`, b);
  const plain = JSON.stringify(JSON.parse(b)); if (!plain.includes("\\")) same(`${request}\n${part(0, 0.5)}\n${plain.replace(/"([^"]*)"/g, "\u201c$1\u201d")}`, b);
});
test("a mistake in the newest answer is reported, and nothing older opens", () => { assert.throws(() => parseRecipe(`${request}\n${read(1).replace(/",\s/, '" ')}`), /typing mistake/); });
test("an answer with few or odd fields still counts as the newest", () => { const b = JSON.parse(read(1)), size = (k) => JSON.stringify(b[k]).length, k = Object.keys(b).reduce((x, y) => (size(y) > size(x) ? y : x)), few = JSON.stringify({ name: "Zebra", [k]: b[k] }, null, 1); let got = ""; try { got = JSON.stringify(parseRecipe(`${request}\n${few}`)); } catch { /* a list of what is missing is fine */ } assert.ok(!got || /Zebra/.test(got)); assert.throws(() => parseRecipe(`${request}\n${JSON.stringify({ version: 1, ...b }, null, 1).slice(0, read(1).length * 0.5)}`), /cut off/); });
test("a long chat full of broken answers is read at once", () => { const t = `${request}\n${part(0, 0.2)}\n`.repeat(12), nest = '{"name":"a","parts":[ \n'.repeat(3500), was = performance.now(); for (const x of [t, nest, "\n".repeat(90000), "{" + "/* ".repeat(30000)]) assert.throws(() => parseRecipe(x)); assert.ok(performance.now() - was < 1500); });
