import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { build, pdfOf } from "../src/core/index.js";
import { foldMoves } from "../src/core/unfold.js";
import { apply, bounds2, convexOverlap, len, sub } from "../src/core/vec.js";
import { MARGIN } from "../src/core/assemble.js";

const examples = fs.readdirSync(new URL("../examples/", import.meta.url)).map((f) => [f, JSON.parse(fs.readFileSync(new URL(`../examples/${f}`, import.meta.url), "utf8"))]);

// Everything that must hold for a printed net to fold into its shape.
function checkPart(part, name) {
  const { net, solid } = part, edges = new Map();
  const closed = foldMoves(net, 1), roots = net.roots.map((r) => solid.faces[r]);
  net.placed.forEach((flat, i) => {
    const f = solid.faces[i], root = roots[net.piece[i]];
    flat.forEach((p, k) => {
      // Fold the flat face, then put the root face where it belongs in the solid.
      const q = apply(closed.faces[i], [p[0], p[1], 0]);
      const at = [0, 1, 2].map((a) => root.origin[a] + root.frame.right[a] * q[0] + root.frame.up[a] * q[1] + root.normal[a] * q[2]);
      assert.ok(len(sub(at, solid.verts[f.loop[k]])) < 1e-6, `${name}: face ${i} doesn't fold into place`);
      const a = f.loop[k], b = f.loop[(k + 1) % f.loop.length], key = a < b ? `${a}-${b}` : `${b}-${a}`;
      edges.set(key, (edges.get(key) ?? 0) + 1);
    });
    for (let j = 0; j < i; j++) if (net.piece[i] === net.piece[j]) assert.ok(!convexOverlap(flat, net.placed[j]), `${name}: faces ${i} and ${j} overlap`);
  });
  assert.ok([...edges.values()].every((n) => n === 2), `${name}: not closed`);
  assert.equal(net.tabs.length + net.hinge.filter(Boolean).length, edges.size, `${name}: every seam needs a fold or one tab`);
  net.tabs.forEach((t, i) => {
    assert.ok(t.h >= 2, `${name}: tab ${i} is too small`);
    net.placed.forEach((f, j) => { if (j !== t.face && net.piece[j] === net.piece[t.face]) assert.ok(!convexOverlap(f, t.poly), `${name}: tab ${i} covers face ${j}`); });
    for (let j = 0; j < i; j++) if (net.piece[net.tabs[j].face] === net.piece[t.face]) assert.ok(!convexOverlap(net.tabs[j].poly, t.poly), `${name}: tabs ${i} and ${j} overlap`);
    // Folded in, the tab must lie inside the face it is glued to.
    const g = solid.faces[t.into], root = roots[net.piece[t.face]];
    for (const p of t.poly) {
      const q = apply(closed.tabs[i], [p[0], p[1], 0]);
      const at = [0, 1, 2].map((a) => root.origin[a] + root.frame.right[a] * q[0] + root.frame.up[a] * q[1] + root.normal[a] * q[2] - g.origin[a]);
      const dot = (u) => at[0] * u[0] + at[1] * u[1] + at[2] * u[2], x = dot(g.frame.right), y = dot(g.frame.up);
      assert.ok(Math.abs(dot(g.normal)) < 1e-6, `${name}: tab ${i} is not flush`);
      g.poly.forEach((a, k) => { const b = g.poly[(k + 1) % g.poly.length]; assert.ok(((b[0] - a[0]) * (y - a[1]) - (b[1] - a[1]) * (x - a[0])) / Math.hypot(b[0] - a[0], b[1] - a[1]) > -1e-6, `${name}: tab ${i} sticks out`); });
    }
  });
}
function checkSheets({ toy, layout }, name) {
  const boxes = layout.pieces.map((p) => {
    const [a, b, c, d, e, f] = p.place, { x0, y0, x1, y1 } = p.box;
    const r = bounds2([[x0, y0], [x1, y0], [x1, y1], [x0, y1]].map(([x, y]) => [a * x + c * y + e, b * x + d * y + f]));
    assert.ok(r.x0 >= MARGIN - 1e-6 && r.y0 >= MARGIN && r.x1 <= toy.paper.w - MARGIN + 1e-6 && r.y1 <= toy.paper.h - MARGIN, `${name}: ${p.label} is off the page`);
    return { ...r, sheet: p.sheet };
  });
  boxes.forEach((a, i) => boxes.slice(0, i).forEach((b) => assert.ok(a.sheet !== b.sheet || a.x1 <= b.x0 || b.x1 <= a.x0 || a.y1 <= b.y0 || b.y1 <= a.y0, `${name}: pieces overlap on the sheet`)));
}

for (const [file, recipe] of examples) for (const paper of ["a4", "letter"]) test(`${file} on ${paper} can be built and stands up`, () => {
  const made = build(recipe, { paper });
  assert.deepEqual(made.toy.problems, []);
  assert.deepEqual(made.toy.tips, []);
  for (const p of made.toy.parts) if (!p.flat) checkPart(p, `${file} ${p.name}`);
  checkSheets(made, file);
});

test("every solid shape unfolds correctly at many sizes", () => {
  const sizes = [[40, 40, 40], [20, 60, 30], [70, 24, 45], [15, 15, 15], [30, 90, 30]];
  const shapes = [{ shape: "box" }, { shape: "box", taper: 0.5 }, { shape: "box", taper: 0 }, { shape: "roof" }, { shape: "roof", ridge: "front" }, { shape: "pyramid" }, { shape: "pyramid", sides: 3 }, { shape: "cone" },
    { shape: "cylinder" }, { shape: "cylinder", sides: 6, taper: 0.6 }, { shape: "cylinder", sides: 5 }, { shape: "ball" }, { shape: "ball", sides: 6 }, { shape: "dome" },
    { shape: "turned", profile: [[0, 0.5], [0.3, 1], [0.7, 0.6], [1, 0.8]] }, { shape: "turned", profile: [[0, 1], [0.6, 0.7], [1, 0]] }];
  let checked = 0;
  for (const s of shapes) for (const size of sizes) for (const points of ["top", "front", "left"]) {
    const { toy } = build({ parts: [{ name: "x", size, points, ...s }] }), p = toy.parts[0], name = `${JSON.stringify(s)} ${size} ${points}`;
    const fiddly = Math.min(...size) <= 24 && ["ball", "dome", "turned", "cone", "cylinder"].includes(s.shape);
    if (!p.net) { assert.ok(fiddly && toy.problems.length === 1, `${name} should unfold`); continue; }
    checkPart(p, name); checked++;
  }
  assert.ok(checked > 200, `only ${checked} unfolded`);
});

test("mirrored flat parts are symmetrical", () => {
  for (const outline of ["triangle", "round", "leaf", "heart", "star", "rectangle"]) {
    const { toy } = build({ parts: [{ name: "a", size: [60, 60, 60] }, { name: "b", shape: "flat", outline, size: [30, 30], on: "a" }] });
    const poly = toy.parts[1].poly;
    for (const [x, y] of poly) assert.ok(poly.some(([u, v]) => Math.abs(u + x) < 1e-6 && Math.abs(v - y) < 1e-6), `${outline} is lopsided`);
  }
});

test("a toy too big for the paper is shrunk to fit and says so", () => {
  const made = build({ parts: [{ name: "tower", size: [150, 300, 150] }] });
  assert.ok(made.toy.scale < 0.7);
  assert.match(made.toy.tips[0], /shrunk to \d+%/);
  checkSheets(made, "tower");
});

test("the PDF is well formed and asks to be printed at actual size", () => {
  const made = build(examples[0][1]), pdf = Buffer.from(pdfOf(made)).toString("latin1");
  assert.match(pdf, /^%PDF-1\.4/); assert.match(pdf, /\/PrintScaling \/None/); assert.doesNotMatch(pdf, /NaN|undefined|Infinity/);
  const start = +pdf.match(/startxref\n(\d+)/)[1];
  assert.equal(pdf.slice(start, start + 4), "xref");
  [...pdf.slice(start).matchAll(/^(\d{10}) 00000 n/gm)].forEach((m, i) => assert.ok(pdf.slice(+m[1]).startsWith(`${i + 1} 0 obj`)));
  for (const m of pdf.matchAll(/\/Length (\d+) >>\nstream\n/g)) assert.equal(pdf.slice(m.index + m[0].length + +m[1], m.index + m[0].length + +m[1] + 10), "\nendstream");
});

test("the arrows on two faces that get glued together point the same way in the finished toy", () => {
  let checked = 0;
  for (const [file, recipe] of examples) for (const part of build(recipe).toy.parts) for (const mine of part.glue.filter((g) => g.own)) {
    const parent = build(recipe).toy.parts.find((p) => p.name === part.on), theirs = parent.glue.find((g) => g.letter === part.letter);
    const inToy = (owner, g) => {
      const { right, up } = g.face.frame, d = [0, 1, 2].map((a) => right[a] * g.up[0] + up[a] * g.up[1]);
      return sub(apply(owner.pose, d), apply(owner.pose, [0, 0, 0]));
    };
    assert.ok(len(sub(inToy(part, mine), inToy(parent, theirs))) < 1e-6, `${file}: ${part.name}`);
    checked++;
  }
  assert.ok(checked > 25);
});
