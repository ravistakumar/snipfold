// Finds the newest recipe in whatever a person copied: one answer, or a whole chat with the request, its example, broken answers and fixes in it.
// One walk through the text. Every "{" waits on a pile until its "}" comes, so an answer that was cut off never hides the ones after it.
const FIRST = /\{\s*["'\u201c\u201d]?([A-Za-z_]\w*)["'\u201c\u201d]?\s*:/y, WORD = /[A-Za-z_]\w*/y, KEY = /\s*:/y;
const at = (rule, text, i) => { rule.lastIndex = i; return rule.exec(text); };
// "fields" are the names on the outside of a recipe. Something with "least" of them is a recipe, and anything smaller is a part of one.
export function newest(text, fields, least = 3) {
  const known = new Set(fields), pile = [], recipes = [], others = []; let end = "", from = 0, before = "", real = 0, open = true;
  const key = (word, i) => { if (known.has(word) && at(KEY, text, i)) pile.at(-1)?.keys.add(word); };
  for (let i = 0; i < text.length; i++) {
    const c = text[i], first = c === "{" ? at(FIRST, text, i)?.[1] : null;
    // Words in quotes end at their quote, at the end of the line, or where another recipe starts: then the answer broke off inside them.
    if (end && !(c === "\n" || (first && known.has(first) && /^\{\s*["\u201c\u201d]/.test(text.slice(i, i + 40))))) { if (c === "\\") i++; else if (end.includes(c) && (c !== "\u201c" || /^\s*[,:}\]]/.test(text.slice(i + 1, i + 40)))) { key(text.slice(from, i), i + 1); end = ""; before = c; } continue; }
    end = "";
    if (c === "{") { pile.push({ start: i, first, keys: new Set() }); if (first) real++; }
    else if (!pile.length) continue;
    else if (c === '"') { end = '"'; from = i + 1; }
    else if (c === "\u201c" || c === "\u201d") { end = "\u201d\u201c"; from = i + 1; }
    else if (c === "'" && /[{[,:]/.test(before)) { end = "'"; from = i + 1; }
    else if (c === "/" && text[i + 1] === "/" && before !== ":") { const line = text.indexOf("\n", i); if (line < 0) break; i = line; continue; }
    else if (c === "/" && text[i + 1] === "*") { const over = open ? text.indexOf("*/", i + 2) : -1; if (over > 0) i = over + 1; else open = false; continue; }
    else if (/[A-Za-z_]/.test(c)) { const word = at(WORD, text, i)[0]; if (before === "{" || before === ",") key(word, i + word.length); i += word.length - 1; before = "a"; continue; }
    else if (c === "}") { const { start, first: word, keys } = pile.pop(), found = { start, end: i + 1 }; if (word) real--; if (keys.size >= least) recipes.push(found); else if (word && !real && !(recipes.at(-1)?.start > start)) others.push(found); }
    if (!/\s/.test(c)) before = c;
  }
  // An AI may quote a small piece of its recipe afterwards. Something big without the right names is an answer with mistakes in it.
  const size = (o) => o.end - o.start, most = Math.max(0, ...recipes.map(size), ...others.map(size)), last = [...recipes, ...others.filter((o) => size(o) > most * 0.3)].reduce((a, o) => (!a || o.end > a.end ? o : a), null);
  const cut = pile.some((o) => (known.has(o.first) || o.keys.size > 1) && o.start >= (last?.end ?? 0)) || /(^|\n)[ \t]*\{$|\{\s*["\u201c]\w*["\u201d]?$/.test(text.trimEnd());
  return { recipe: cut || !last ? null : text.slice(last.start, last.end), cut };
}
