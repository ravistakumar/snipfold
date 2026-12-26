// Reads a toy recipe. Chatbots wrap JSON in prose, add comments and trailing commas, and
// curl the quotes, so reading is forgiving. Meaning is not: anything unclear is a problem
// with a sentence that tells the person (or their AI) how to fix it.

export const SIDES = ["top", "bottom", "front", "back", "left", "right"];
export const SHAPES = ["box", "roof", "pyramid", "cylinder", "cone", "ball", "dome", "turned", "flat"];
export const OUTLINES = ["triangle", "round", "wing", "leaf", "heart", "star", "rectangle", "spike"];
export const DRAWINGS = ["circle", "rectangle", "triangle", "heart", "star", "smile", "frown", "line", "text", "eyes"];
export const LIMITS = { parts: 40, drawings: 24, text: 24, faces: 500, sheets: 12 };
const NAMED = {
  black: "#1d1d1f", white: "#ffffff", grey: "#8e9196", gray: "#8e9196", red: "#d93a3a", orange: "#f08a24",
  yellow: "#f7cf3d", green: "#3f9e5a", blue: "#2f6fd0", purple: "#7b4fc0", pink: "#f29ab5", brown: "#8a5a37",
  cyan: "#38b6c9", teal: "#1f8a86", gold: "#d9a520", silver: "#b9bec5", cream: "#fbeecb", beige: "#e6d3b1",
  navy: "#1f2f5c", lime: "#9ccc3c", tan: "#cda577", lightblue: "#9fd0f2", darkgreen: "#22633a",
};

export class RecipeError extends Error {
  constructor(problems) { super(problems.join("\n")); this.name = "RecipeError"; this.problems = problems; }
}

// Pull the newest whole recipe out of a chatbot answer, ignoring braces inside strings. A copied chat starts
// with the request, and the example in it is not the answer. If the last recipe never ends, there is none.
function newestObject(text) {
  const all = [];
  let unclosed = 0; // each one costs a scan to the end of the text, so only so many are tried
  for (let start = text.indexOf("{"), end; start >= 0 && unclosed < 40; start = text.indexOf("{", end)) {
    let depth = 0, quoted = false, closed = false;
    end = start + 1; unclosed++;
    for (let i = start; i < text.length; i++) {
      const c = text[i];
      if (quoted) { if (c === "\\") i++; else if (c === '"') quoted = false; continue; }
      if (c === '"') quoted = true;
      else if (c === "{") depth++;
      else if (c === "}" && --depth === 0) {
        const block = text.slice(start, i + 1);
        if (/["']?parts["']?\s*:/.test(block)) all.push(block);
        end = i + 1; unclosed--; closed = true;
        break;
      }
    }
    if (!closed && all.length && /^\{\s*["']?(name|parts)["']?\s*:/.test(text.slice(start, start + 80))) return null;
  }
  // An AI may quote a small piece of its recipe afterwards, so a much shorter block needs a name to count.
  const most = Math.max(0, ...all.map((b) => b.length));
  return all.reverse().find((b) => b.length > most * 0.3 || /["']?name["']?\s*:/.test(b)) ?? null;
}
function tidy(json) {
  let out = "", quoted = false;
  for (let i = 0; i < json.length; i++) {
    const c = json[i];
    if (quoted) {
      out += c;
      if (c === "\\") out += json[++i] ?? ""; else if (c === '"') quoted = false;
    } else if (c === '"') { quoted = true; out += c; }
    else if (c === "/" && json[i + 1] === "/") { while (i < json.length && json[i] !== "\n") i++; out += "\n"; }
    else if (c === "/" && json[i + 1] === "*") { i = json.indexOf("*/", i + 2); if (i < 0) break; i++; }
    else if (c === "," && /^\s*(?:\/\/[^\n]*\n\s*)*[}\]]/.test(json.slice(i + 1))) continue;
    else out += c;
  }
  return out;
}
export function parseRecipe(input) {
  if (input && typeof input === "object") return input;
  const text = String(input ?? "");
  if (text.length > 200000) throw new RecipeError(["The recipe is too long. A toy recipe is usually under 200 lines."]);
  const attempts = [text, text.replace(/[\u201c\u201d]/g, '"')];
  for (const t of attempts) {
    const block = newestObject(t);
    if (!block) continue;
    try { return JSON.parse(tidy(block)); } catch { /* try the next reading */ }
  }
  throw new RecipeError([text.includes("{")
    ? "The recipe is cut off or has a typing mistake, so it can't be read. Ask your AI to send the whole recipe again as one JSON block."
    : "There is no recipe in that text. It should contain a block that starts with { and has a \"parts\" list."]);
}

const brief = (v) => String(JSON.stringify(v)).slice(0, 60);
const CHOICES = { shape: [...SHAPES, ...DRAWINGS], ridge: ["side", "front"], points: SIDES, outline: OUTLINES, facing: SIDES, side: SIDES };
const NUMBERS = ["size", "sides", "taper", "profile", "shift", "turn"], WORDS = ["name", "on", "text"];
// The recipe with only the fields snipfold knows, each of the kind it should be. A toy can come from a
// stranger's link, so this is the version that goes into a prompt: only names and short texts are free words.
export function plainRecipe(raw) {
  const short = (v) => String(v).replace(/\s+/g, " ").trim().slice(0, 30);
  const number = (v, deep = 0) => {
    if (Array.isArray(v)) return deep < 2 ? v.slice(0, 8).map((x) => number(x, deep + 1)).filter((x) => x !== undefined) : undefined;
    const n = typeof v === "string" ? parseFloat(v) : v;
    return typeof n === "number" && Number.isFinite(n) ? n : undefined;
  };
  const choice = (v, options) => { const s = String(v).trim().toLowerCase(); return options.includes(s) ? s : undefined; };
  const paint = (v) => { const s = String(v).trim().toLowerCase(); return /^#([0-9a-f]{3}|[0-9a-f]{6})$/.test(s) ? s : NAMED[s.replace(/[\s_-]/g, "")]; };
  const fields = (o) => {
    const out = {}, put = (k, v) => { if (v !== undefined) out[k] = v; }, has = (k) => o[k] !== undefined && o[k] !== null;
    for (const k of WORDS) if (has(k)) put(k, short(o[k]));
    for (const k in CHOICES) if (has(k)) put(k, choice(o[k], CHOICES[k]));
    for (const k of NUMBERS) if (has(k)) put(k, number(o[k]));
    if (has("at")) put("at", Array.isArray(o.at) ? number(o.at) : choice(o.at, SIDES));
    if (has("color")) put("color", paint(o.color));
    if (has("colors")) put("colors", Object.fromEntries(SIDES.map((s) => [s, paint(o.colors[s])]).filter(([, v]) => v)));
    if (o.mirror === true) out.mirror = true;
    return out;
  };
  const items = (v, most) => (Array.isArray(v) ? v : v ? [v] : []).slice(0, most).filter((x) => x && typeof x === "object");
  return { name: short(raw.name ?? "Paper toy"), parts: items(raw.parts, LIMITS.parts).map((p) => { const draw = items(p.draw, LIMITS.drawings).map(fields); return { ...fields(p), ...(draw.length ? { draw } : {}) }; }) };
}

export function readRecipe(input) {
  const raw = parseRecipe(input), problems = [], notes = [];
  const say = (where, what) => problems.push(`${where}: ${what}`);
  const num = (v, where, lo, hi, fallback) => {
    if (v === undefined || v === null) return fallback;
    const n = typeof v === "string" ? parseFloat(v) : v;
    if (typeof n !== "number" || !Number.isFinite(n) || n < lo || n > hi) { say(where, `should be a number from ${lo} to ${hi}, not ${brief(v)}`); return fallback; }
    return n;
  };
  const list = (v, n, where, lo, hi, fallback) => {
    if (v === undefined || v === null) return fallback;
    if (!Array.isArray(v) || v.length !== n) { say(where, `should be ${n} numbers in square brackets, not ${brief(v)}`); return fallback; }
    return v.map((x, i) => num(x, where, lo, hi, fallback ? fallback[i] : 0));
  };
  const color = (v, where, fallback) => {
    if (v === undefined || v === null) return fallback;
    const s = String(v).trim().toLowerCase();
    if (/^#[0-9a-f]{6}$/.test(s)) return s;
    if (/^#[0-9a-f]{3}$/.test(s)) return "#" + [...s.slice(1)].map((c) => c + c).join("");
    const known = NAMED[s.replace(/[\s_-]/g, "")];
    if (known) return known;
    say(where, `"${String(v).replace(/\s+/g, " ").slice(0, 30)}" isn't a colour snipfold knows. Use a code such as "#ffcc00"`);
    return fallback;
  };
  const pick = (v, options, where, fallback) => {
    if (v === undefined || v === null) return fallback;
    const s = String(v).replace(/\s+/g, " ").trim().toLowerCase();
    if (options.includes(s)) return s;
    say(where, `"${String(v).replace(/\s+/g, " ").slice(0, 30)}" isn't one of: ${options.join(", ")}`);
    return fallback;
  };

  if (!Array.isArray(raw.parts) || !raw.parts.length) throw new RecipeError(['The recipe needs a "parts" list with at least one part.']);
  if (raw.parts.length > LIMITS.parts) throw new RecipeError([`The recipe has ${raw.parts.length} parts. The most snipfold takes is ${LIMITS.parts}; under 12 is nicer to build.`]);

  const parts = [], names = new Set();
  raw.parts.forEach((p, i) => {
    if (!p || typeof p !== "object") { say(`Part ${i + 1}`, "should be an object in curly braces"); return; }
    const name = String(p.name ?? `part ${i + 1}`).replace(/\s+/g, " ").trim().toLowerCase().slice(0, 30), at = `Part "${name}"`;
    if (names.has(name)) say(at, "there are two parts with this name. Give each part its own name");
    names.add(name);
    const shape = pick(p.shape, SHAPES, `${at}, shape`, "box");
    const flat = shape === "flat";
    const part = { name, shape, flat, color: color(p.color, `${at}, color`, "#f4f1ea") };
    if (flat) {
      const s = list(p.size, 2, `${at}, size (a flat part has [width, length])`, 4, 400, null);
      if (!s && p.size === undefined) say(at, 'needs a "size", for example [20, 25] for a flat part');
      part.size = s ?? [20, 20];
      part.outline = pick(p.outline, OUTLINES, `${at}, outline`, "round");
    } else {
      const s = list(p.size, 3, `${at}, size ([width, height, depth])`, 5, 400, null);
      if (!s && p.size === undefined) say(at, 'needs a "size", for example [40, 30, 30]');
      part.size = s ?? [30, 30, 30];
      part.sides = Math.round(num(p.sides, `${at}, sides`, 3, 12, shape === "pyramid" || shape === "box" || shape === "roof" ? 4 : 8));
      part.taper = num(p.taper, `${at}, taper`, 0, 1, shape === "cone" || shape === "pyramid" ? 0 : 1);
      part.ridge = pick(p.ridge, ["side", "front"], `${at}, ridge`, "side");
      if (shape === "turned") {
        const ok = Array.isArray(p.profile) && p.profile.length >= 2 && p.profile.length <= 8
          && p.profile.every((q) => Array.isArray(q) && q.length === 2 && q.every((n) => typeof n === "number" && n >= 0 && n <= 1));
        const rising = ok && p.profile.every((q, k) => !k || q[0] > p.profile[k - 1][0]);
        if (!ok || !rising || p.profile[0][0] !== 0 || p.profile[p.profile.length - 1][0] !== 1 || !p.profile.some((q) => q[1] === 1)) {
          say(`${at}, profile`, 'should be 2 to 8 pairs of [height, width], heights rising from 0 to 1 and the widest width 1, such as [[0,0.6],[0.5,1],[1,0.3]]');
          part.profile = [[0, 1], [1, 1]];
        } else part.profile = p.profile;
      }
      part.points = pick(p.points, SIDES, `${at}, points`, "top");
      part.colors = {};
      if (p.colors && typeof p.colors === "object") for (const [k, v] of Object.entries(p.colors)) {
        const side = pick(k, SIDES, `${at}, colors`, null);
        if (side) part.colors[side] = color(v, `${at}, colors, ${k}`, part.color);
      }
    }
    if (p.on !== undefined && p.on !== null) {
      part.on = String(p.on).replace(/\s+/g, " ").trim().toLowerCase().slice(0, 30);
      part.at = pick(p.at, SIDES, `${at}, at`, "top");
    } else if (i > 0) say(at, `needs "on" with the name of the part it is glued to`);
    if (flat) {
      if (!part.on) say(at, 'is flat, so it needs "on" with the name of the part it is glued to');
      const upright = part.at === "top" || part.at === "bottom";
      const facing = pick(p.facing, SIDES, `${at}, facing`, part.at === "front" || part.at === "back" ? "right" : "front");
      const axis = { top: 1, bottom: 1, left: 0, right: 0, front: 2, back: 2 };
      if (part.at && axis[facing] === axis[part.at]) { say(`${at}, facing`, `a flat part on the ${part.at} can't face ${facing}. Try "${upright ? "front" : "top"}"`); part.facing = upright ? "front" : "top"; }
      else part.facing = facing;
    }
    part.shift = list(p.shift, 2, `${at}, shift`, -400, 400, [0, 0]);
    part.mirror = p.mirror === true;
    if (part.mirror && !["left", "right"].includes(part.at) && Math.abs(part.shift[0]) < 0.5) say(`${at}, mirror`, "needs a \"shift\" to one side first, such as [10, 0], or both copies land in the same place");
    part.draw = [];
    const drawings = Array.isArray(p.draw) ? p.draw : p.draw ? [p.draw] : [];
    if (drawings.length > LIMITS.drawings) say(at, `has ${drawings.length} drawings. The most is ${LIMITS.drawings}`);
    drawings.slice(0, LIMITS.drawings).forEach((d, k) => {
      const w = `${at}, drawing ${k + 1}`;
      if (!d || typeof d !== "object") { say(w, "should be an object in curly braces"); return; }
      const shape = pick(d.shape, DRAWINGS, `${w}, shape`, "circle");
      const size = Array.isArray(d.size) ? list(d.size, 2, `${w}, size`, 0.01, 3, [0.3, 0.3]) : num(d.size, `${w}, size`, 0.01, 3, 0.3);
      const out = {
        shape, side: pick(d.side, SIDES, `${w}, side`, "front"), at: list(d.at, 2, `${w}, at`, -1.5, 1.5, [0, 0]),
        size: Array.isArray(size) ? size : shape === "smile" || shape === "frown" ? [size, size * 0.45] : shape === "line" ? [size, 0.04] : [size, size],
        turn: num(d.turn, `${w}, turn`, -360, 360, 0), mirror: d.mirror === true, color: color(d.color, `${w}, color`, "#1d1d1f"),
      };
      if (shape === "text") {
        out.text = String(d.text ?? "").replace(/[\u2018\u2019]/g, "'").replace(/[\u201c\u201d]/g, '"').slice(0, LIMITS.text);
        if (!out.text) say(w, 'is text, so it needs "text"');
        if (/[^\x20-\x7e\xa0-\xff]/.test(out.text)) { notes.push(`${w}: some letters in "${out.text}" can't be printed yet, so they were left out. Latin letters, numbers and accents work.`); out.text = out.text.replace(/[^\x20-\x7e\xa0-\xff]/g, "").trim(); }
        if (!out.text) return;
      }
      part.draw.push(out);
    });
    parts.push(part);
  });

  for (const p of parts) if (p.on) {
    if (p.on === p.name) say(`Part "${p.name}"`, "is glued to itself. \"on\" should name another part");
    else if (!names.has(p.on)) say(`Part "${p.name}"`, `is glued on "${p.on}", but there is no part with that name`);
    else if (parts.find((q) => q.name === p.on).flat) say(`Part "${p.name}"`, `is glued on "${p.on}", which is flat. Glue it to a solid part`);
  }
  const roots = parts.filter((p) => !p.on);
  if (!problems.length && roots.length !== 1) problems.push(`Exactly one part should have no "on". Here ${roots.length} parts don't.`);
  if (problems.length) throw new RecipeError(problems);

  // Copies for mirrored parts, then parents before children.
  const all = [];
  for (const p of parts) {
    if (!p.mirror) { all.push(p); continue; }
    if (parts.some((q) => q.on === p.name)) throw new RecipeError([`Part "${p.name}": other parts are glued to it, so it can't use "mirror". Write the left and right parts out separately.`]);
    const flipSide = (s) => (s === "left" ? "right" : s === "right" ? "left" : s);
    const twin = {
      ...p, at: flipSide(p.at), twin: true, facing: p.facing && (["left", "right"].includes(p.facing) ? flipSide(p.facing) : p.facing),
      points: p.points && flipSide(p.points),
      shift: ["left", "right"].includes(p.at) ? p.shift : [-p.shift[0], p.shift[1]],
      colors: p.colors && Object.fromEntries(Object.entries(p.colors).map(([k, v]) => [flipSide(k), v])),
      draw: p.draw.map((d) => ({ ...d, side: flipSide(d.side), at: [-d.at[0], d.at[1]], turn: -d.turn })),
    };
    const leftFirst = p.at === "left" || (p.at !== "right" && p.shift[0] < 0);
    all.push({ ...p, name: `${p.name} ${leftFirst ? "left" : "right"}` }, { ...twin, name: `${p.name} ${leftFirst ? "right" : "left"}` });
  }
  const ordered = [], seen = new Set();
  while (ordered.length < all.length) {
    const next = all.filter((p) => !seen.has(p.name) && (!p.on || seen.has(p.on)));
    if (!next.length) throw new RecipeError(["Some parts are glued to each other in a circle. Start from one main part and glue the rest onto it."]);
    for (const p of next) { seen.add(p.name); ordered.push(p); }
  }
  const title = String(raw.name ?? "Paper toy").replace(/[^\x20-\x7e\xa0-\xff]/g, "").trim().slice(0, 40) || "Paper toy";
  return { name: title, parts: ordered, notes };
}
