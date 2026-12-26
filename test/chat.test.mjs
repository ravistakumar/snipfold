import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { parseRecipe } from "../src/core/recipe.js";
import { chatPrompt } from "../src/core/prompt.js";

const dir = new URL("../examples/", import.meta.url), names = fs.readdirSync(dir).filter((f) => f.endsWith(".json")).sort(), request = chatPrompt("Anna and the goose");
const same = (t, want) => assert.deepEqual(parseRecipe(t), parseRecipe(want));
test("a whole copied chat opens the answer, not the example in the request", () => {
  for (const f of names) { const a = fs.readFileSync(new URL(f, dir), "utf8"); for (const reply of [a, "```json\n" + a + "\n```", `${a}\nI like the "name" part { it is good }. Change it with {"parts": []}!`]) same(`You said:\n${request}\nHere you go:\n${reply}`, a); }
});
test("a chat whose answer was cut off never opens the example", () => { const a = fs.readFileSync(new URL(names[0], dir), "utf8"); assert.throws(() => parseRecipe(`${request}\nHere you go:\n${a.slice(0, a.length / 2)}`), /cut off/); });
