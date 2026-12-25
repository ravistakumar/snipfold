// Arranges the pieces on sheets of paper and adds the "how to build it" page.
import { MARGIN, HEAD, FOOT, printable } from "./assemble.js";
import { makePieces, group, text, line } from "./draw.js";
import { LIMITS, RecipeError } from "./recipe.js";
import { picture } from "./picture.js";
import { textWidth, wrap } from "./font.js";

const GAP = 5, LABEL = 4.5, INK = "#1d1d1f", SOFT = "#5b6068";

// Tries many orders and keeps the one that needs the fewest sheets, with the least on the last.
function pack(items, W, H) {
  const list = items.map((it, i) => ({ i, w: it.w + GAP, h: it.h + GAP }));
  const sizes = [(b) => Math.max(b.w, b.h), (b) => b.w * b.h, (b) => b.h, (b) => b.w];
  const least = list.reduce((s, b) => s + b.w * b.h, 0) / ((W + GAP) * (H + GAP));
  let best = null, seed = 1;
  for (let k = 0; k < 160; k++) {
    const size = sizes[k % 4], jitter = k < 4 ? 0 : 0.6;
    const keyed = list.map((b) => { seed = (seed * 48271) % 2147483647; return [size(b) * (1 + jitter * (seed / 2147483647 - 0.5)), b]; }).sort((a, b) => b[0] - a[0]);
    const r = packInOrder(keyed.map((x) => x[1]), W, H);
    r.score = r.count * 1e9 + r.last;
    if (!best || r.score < best.score) best = r;
    if (best.count <= Math.ceil(least) && k >= 3) break;
  }
  return best;
}
// Places boxes one by one, keeping a list of free rectangles on each sheet (MaxRects).
function packInOrder(order, W, H) {
  const sheets = [];
  const spots = [];
  for (const it of order) {
    let best = null;
    const look = (free, s) => {
      for (const f of free) for (const turned of [false, true]) {
        const [w, h] = turned ? [it.h - LABEL, it.w + LABEL] : [it.w, it.h];
        if (w > f.w + 1e-6 || h > f.h + 1e-6) continue;
        const score = s * 1e6 + Math.min(f.w - w, f.h - h) + (f.y + f.x) * 0.01;
        if (!best || score < best.score) best = { score, s, x: f.x, y: f.y, w, h, turned };
      }
    };
    for (let s = 0; s < sheets.length && !best; s++) look(sheets[s], s);
    if (!best) { sheets.push([{ x: 0, y: 0, w: W + GAP, h: H + GAP }]); look(sheets[sheets.length - 1], sheets.length - 1); }
    if (!best) throw new Error("a piece is larger than the paper");
    spots[it.i] = best;
    const next = [];
    for (const f of sheets[best.s]) {
      if (best.x >= f.x + f.w || best.x + best.w <= f.x || best.y >= f.y + f.h || best.y + best.h <= f.y) { next.push(f); continue; }
      if (best.x > f.x) next.push({ ...f, w: best.x - f.x });
      if (best.x + best.w < f.x + f.w) next.push({ ...f, x: best.x + best.w, w: f.x + f.w - best.x - best.w });
      if (best.y > f.y) next.push({ ...f, h: best.y - f.y });
      if (best.y + best.h < f.y + f.h) next.push({ ...f, y: best.y + best.h, h: f.y + f.h - best.y - best.h });
    }
    sheets[best.s] = next.filter((a, i) => !next.some((b, j) => i !== j && a.x >= b.x && a.y >= b.y && a.x + a.w <= b.x + b.w && a.y + a.h <= b.y + b.h && (i > j || a.w * a.h < b.w * b.h)));
  }
  return { spots, count: sheets.length, last: spots.reduce((sum, p) => sum + (p.s === sheets.length - 1 ? p.w * p.h : 0), 0) };
}

export function layoutPages(toy) {
  const pieces = makePieces(toy), paper = toy.paper, room = printable(paper);
  const { spots, count } = pack(pieces.map((p) => ({ w: p.box.w, h: p.box.h + LABEL })), room.w, room.h);
  if (count > LIMITS.sheets) throw new RecipeError([`The toy needs ${count} sheets of paper. The most snipfold takes is ${LIMITS.sheets}. Make every "size" and "shift" smaller, or use fewer parts.`]);
  const sheets = Array.from({ length: count }, () => ({ items: [] }));
  pieces.forEach((p, i) => {
    const s = spots[i], left = MARGIN + s.x, top = paper.h - MARGIN - HEAD - s.y; // y up
    // `place` takes the piece's own coordinates to the sheet.
    p.place = s.turned
      ? [0, 1, -1, 0, left + p.box.y1, top - p.box.x1]
      : [1, 0, 0, 1, left - p.box.x0, top - p.box.y1];
    p.sheet = s.s;
    const w = s.turned ? p.box.h : p.box.w, h = s.turned ? p.box.w : p.box.h, size = 2.8;
    const label = textWidth(p.label, size, true) <= Math.max(w + GAP - 1, 6) ? p.label : p.short ?? p.label.split("  ")[0];
    sheets[s.s].items.push(group(p.place, p.ops), text(left, top - h - 3.2, size, label, { bold: true, fill: SOFT }));
  });
  const pages = sheets.map((s, i) => ({ items: [...frame(toy, `Sheet ${i + 1} of ${count}`), ...s.items] }));
  return { pieces, sheets: pages, guide: guidePages(toy, pieces, count), paper };
}

function frame(toy, right) {
  const { w, h } = toy.paper, top = h - MARGIN - 3.5, y = MARGIN + 1;
  const items = [text(MARGIN, top, 4, toy.name, { bold: true }), text(w - MARGIN - textWidth(right, 3), top, 3, right, { fill: SOFT })];
  items.push(line([MARGIN, y], [MARGIN + 50, y], { stroke: INK, w: 0.3 }));
  for (let k = 0; k <= 5; k++) items.push(line([MARGIN + k * 10, y], [MARGIN + k * 10, y + (k % 5 ? 1.4 : 2.4)], { stroke: INK, w: 0.3 }));
  items.push(text(MARGIN + 53, y, 2.8, "This ruler should measure 5 cm. If not, print again at 100% (actual size).", { fill: SOFT }));
  return items;
}

export function buildSteps(toy) {
  const steps = [];
  const twins = new Set();
  const kids = (p) => toy.parts.filter((q) => q.on === p.name);
  for (const p of toy.parts) {
    if (twins.has(p.name)) continue;
    const twin = toy.parts.find((q) => q.twin && q !== p && q.name.replace(/ (left|right)$/, "") === p.name.replace(/ (left|right)$/, ""));
    const both = !p.twin && twin && p.name !== twin.name ? twin : null;
    if (both) twins.add(both.name);
    const who = both ? `${p.letter} and ${both.letter} (${p.name.replace(/ (left|right)$/, "")}, two of them)` : `${p.letter} (${p.name})`;
    const parent = p.on && toy.parts.find((q) => q.name === p.on);
    const where = parent ? ` Glue ${both ? "them" : "it"} onto ${parent.letter} (${parent.name}) where the letter${both ? "s are" : " is"} printed.${p.flat ? ` Its arrow${both ? "s point" : " points"} the same way as the arrow${both ? "s" : ""} there.`.replace("Its arrows", "Their arrows") : ` Turn ${both ? "them" : "it"} so both arrows point the same way.`}` : "";
    steps.push(p.flat
      ? `${who}: glue the front and back together, coloured sides out, but put no glue on the strips below the fold line. Fold those two strips outwards, like feet.${where}`
      : `${who}: ${p.net?.roots.length > 1 ? `this comes in ${p.net.roots.length} pieces${both ? " each" : ""}. Fold them all, then join the edges with the same number and glue the other tabs inside` : `fold along the dashed lines, then glue the tabs inside to close ${both ? "each one" : "it"}`}.${where}${!parent && kids(p).length ? " This is the main part." : ""}`);
  }
  return steps;
}

function guidePages(toy, pieces, count) {
  const { w, h } = toy.paper, W = w - 2 * MARGIN, pages = [];
  const items = [text(MARGIN, h - MARGIN - 8, 9, toy.name, { bold: true })];
  const fold = count === 1 ? "1 sheet" : `${count} sheets`;
  items.push(text(MARGIN, h - MARGIN - 15, 3.6, `${pieces.length} pieces on ${fold}. You need scissors, a glue stick and thick paper (160 to 200 g is best).`, { fill: SOFT }));
  const picH = 92;
  items.push(group([1, 0, 0, 1, MARGIN + 10, h - MARGIN - 22 - picH], [picture(toy, { width: W - 20, height: picH })]));
  let y = h - MARGIN - 22 - picH - 9;
  const key = [["Cut", { stroke: INK, w: 0.4 }], ["Fold away from you", { stroke: INK, w: 0.35, dash: [1.6, 1.1] }], ["Fold towards you", { stroke: INK, w: 0.35, dash: [2.2, 0.9, 0.4, 0.9] }]];
  let x = MARGIN;
  for (const [label, style] of key) { items.push(line([x, y + 1], [x + 12, y + 1], style), text(x + 14, y, 3.2, label)); x += 20 + textWidth(label, 3.2) + 6; }
  y -= 9;
  items.push(text(MARGIN, y, 4.6, "How to build it", { bold: true }));
  y -= 6.5;
  let page = items;
  const intro = "Cut out the pieces. Run an empty pen along each fold line first, so the paper bends cleanly. Where a part gets glued on, its grey letter goes face down on the same dark letter.";
  [intro, ...buildSteps(toy)].forEach((s, i) => {
    const lines = wrap(s, 3.5, W - 8);
    if (y - lines.length * 4.7 < MARGIN) { pages.push({ items: page }); page = [text(MARGIN, h - MARGIN - 6, 4.6, "How to build it, continued", { bold: true })]; y = h - MARGIN - 14; }
    page.push(text(MARGIN, y, 3.5, `${i + 1}.`, { bold: true }));
    for (const l of lines) { page.push(text(MARGIN + 7, y, 3.5, l)); y -= 4.7; }
    y -= 1.4;
  });
  const made = "Made with snipfold";
  page.push(text(w - MARGIN - textWidth(made, 2.6), MARGIN - 3, 2.6, made, { fill: SOFT }));
  pages.push({ items: page });
  return pages;
}
