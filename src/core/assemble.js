// Puts the parts together, checks that a person could really build the result, and unfolds it.
import { add, sub, mul, dot, cross, len, norm, area2, clipConvex, hull2, apply, rotate, compose, aboutAxis, IDENTITY } from "./vec.js";
import { readRecipe, LIMITS, RecipeError } from "./recipe.js";
import { DIR, buildSolid, faceFor, flatOutline } from "./solid.js";
import { unfold } from "./unfold.js";

export const PAPER = { a4: { name: "A4", w: 210, h: 297 }, letter: { name: "US Letter", w: 215.9, h: 279.4 } };
export const MARGIN = 10;
export const HEAD = 9;
export const FOOT = 9;
export const printable = (paper) => ({ w: paper.w - 2 * MARGIN, h: paper.h - 2 * MARGIN - HEAD - FOOT });
const MIN_GLUE = 18; // square millimetres that hold a paper part in place
const TOUCH = 0.8; // millimetres of overlap that paper forgives

const SHIFT_AXES = { top: [[1, 0, 0], [0, 0, 1]], bottom: [[1, 0, 0], [0, 0, 1]], front: [[1, 0, 0], [0, 1, 0]], back: [[1, 0, 0], [0, 1, 0]], left: [[0, 0, 1], [0, 1, 0]], right: [[0, 0, 1], [0, 1, 0]] };
export const letter = (i) => (i < 26 ? "" : String.fromCharCode(64 + Math.floor(i / 26))) + String.fromCharCode(65 + (i % 26));
const mm = (n) => `${Math.round(n)} mm`;
const reach = (size, dir) => Math.abs(dot(size, dir)) / 2;
const LEVEL = 0.8; // a side may lean up to about 37 degrees and still take glued parts

export function makeToy(input, { paper = "a4" } = {}) {
  const recipe = readRecipe(input), page = PAPER[paper] ?? PAPER.a4, room = printable(page);
  // A shared link can hold any recipe, so a toy that would keep the page busy for long is turned down first.
  const faces = recipe.parts.reduce((sum, p) => sum + (p.flat ? 0 : buildSolid(p).faces.length), 0);
  if (faces > LIMITS.faces) throw new RecipeError([`The toy has ${faces} sides to fold in all. The most snipfold takes is ${LIMITS.faces}. Use fewer parts, or fewer "sides" on the round ones.`]);
  let scale = 1, toy;
  for (let round = 0; round < 5; round++) {
    toy = assemble(recipe, scale, room);
    if (toy.oversize <= 1.0001) break;
    scale /= toy.oversize * 1.01;
  }
  if (scale < 0.999) toy.tips.unshift(`The toy was shrunk to ${Math.round(scale * 100)}% so that every piece fits on ${page.name} paper.`);
  toy.tips.push(...recipe.notes);
  return Object.assign(toy, { name: recipe.name, recipe, paper: page, scale });
}

function assemble(recipe, scale, room) {
  const problems = [], tips = [], parts = [], byName = new Map();
  let oversize = 1;
  recipe.parts.forEach((spec, index) => {
    const size = spec.size.map((n) => n * scale), shift = spec.shift.map((n) => n * scale);
    const part = { ...spec, size, shift, index, letter: letter(index), glue: [] };
    const parent = spec.on && byName.get(spec.on), dir = spec.on && DIR[spec.at];
    byName.set(spec.name, part);
    parts.push(part);
    // `pose` moves the part's own coordinates into the toy. On a leaning side the part leans along.
    let spot = [0, 0, 0], tilt = IDENTITY, seat = null;
    if (parent) {
      const f = faceFor(parent.solid, spec.at);
      if (f && dot(f.normal, dir) > LEVEL) seat = f;
      const n = seat?.normal ?? dir, turn = cross(dir, n);
      if (len(turn) > 1e-6) tilt = { r: aboutAxis([0, 0, 0], turn, Math.asin(Math.min(1, len(turn)))).r, t: [0, 0, 0] };
      const [u, v] = SHIFT_AXES[spec.at].map((x) => rotate(tilt, x));
      spot = add(seat?.origin ?? mul(dir, reach(parent.size, dir)), add(mul(u, shift[0]), mul(v, shift[1])));
    }
    if (spec.flat) buildFlat(part, parent, seat, dir, spot, tilt, problems);
    else {
      part.solid = buildSolid(part);
      const local = parent ? { r: tilt.r, t: add(spot, rotate(tilt, mul(dir, reach(size, dir)))) } : IDENTITY;
      part.pose = parent ? compose(parent.pose, local) : IDENTITY;
      part.center = part.pose.t;
      part.verts = part.solid.verts.map((p) => apply(part.pose, p));
      part.faces = part.solid.faces.map((f) => ({ normal: rotate(part.pose, f.normal), right: rotate(part.pose, f.frame.right), up: rotate(part.pose, f.frame.up), origin: apply(part.pose, f.origin) }));
      if (parent) glueSolid(part, parent, seat, dir, local, problems);
      const net = unfold(part.solid, room.w - 1, room.h - 6);
      if (!net) problems.push(`Part "${part.name}" can't be flattened without the paper overlapping itself. Make it bigger, use fewer "sides", or end a narrow tip in a point.`);
      else {
        part.net = net;
        for (const b of net.boxes) oversize = Math.max(oversize, Math.max(b.w, b.h) / (room.h - 6), Math.min(b.w, b.h) / (room.w - 1));
        const smallest = Math.min(...part.solid.faces.flatMap((f) => f.poly.map((p, i) => { const q = f.poly[(i + 1) % f.poly.length]; return Math.hypot(p[0] - q[0], p[1] - q[1]); })));
        if (smallest < 4) tips.push(`Part "${part.name}" has a side only ${smallest.toFixed(1)} mm long, which is fiddly to fold. Make it bigger or give it fewer sides.`);
      }
    }
  });
  if (oversize === 1) {
    checkOverlaps(parts, problems, tips);
    checkBalance(parts, tips);
  }
  return { parts, problems, tips, oversize };
}

const flatSpot = (parent, seat, side) => seat
  ? `The flat spot on the ${side} of "${parent.name}" is about ${mm(seat.half[0] * 2)} by ${mm(seat.half[1] * 2)}.`
  : `The ${side} of "${parent.name}" is a point or a steep slope, so nothing can be glued there. Pick another side, or raise its "taper".`;

function glueSolid(part, parent, seat, dir, local, problems) {
  const own = part.solid.faces.find((f) => dot(f.normal, dir) < -0.999 && dot(f.origin, dir) < 0.01 - reach(part.size, dir));
  if (!seat) { problems.push(`Part "${part.name}" has nothing to sit on. ${flatSpot(parent, seat, part.at)}`); return; }
  if (!own) { problems.push(`Part "${part.name}" would touch "${parent.name}" with a point, an edge or a slope, so it can't be glued. Turn it around with "points", or set "taper" to 1.`); return; }
  const base = seat.origin, { right, up } = seat.frame;
  const shape = own.loop.map((i) => sub(apply(local, part.solid.verts[i]), base)).map((p) => [dot(p, right), dot(p, up)]).reverse();
  const patch = clipConvex(shape, seat.poly);
  const area = patch.length > 2 ? area2(patch) : 0;
  if (area < MIN_GLUE) { problems.push(`Part "${part.name}" barely touches "${parent.name}" (${Math.round(area)} square mm), so glue won't hold it. ${flatSpot(parent, seat, part.at)} Change "shift" or the sizes.`); return; }
  parent.glue.push({ face: seat, patch, letter: part.letter, up: [0, 1] });
  // The same patch as the child sees it, so its own letter can be printed where it will be hidden.
  const mine = { right: rotate(local, own.frame.right), up: rotate(local, own.frame.up) }, o = apply(local, own.origin);
  const back = patch.map(([x, y]) => sub(add(base, add(mul(right, x), mul(up, y))), o)).map((p) => [dot(p, mine.right), dot(p, mine.up)]).reverse();
  // `up` is one direction in the finished toy, seen from both faces, so matching arrows mean the part sits the right way round.
  part.glue.push({ face: own, patch: back, letter: part.letter, own: true, up: [dot(up, mine.right), dot(up, mine.up)] });
}

function buildFlat(part, parent, seat, dir, spot, tilt, problems) {
  const [w, h] = part.size, o = flatOutline(part.outline), grow = rotate(tilt, dir), face = rotate(tilt, DIR[part.facing]), side = cross(grow, face);
  const poly = o.poly.map(([x, y]) => [x * w, y * h]);
  const x0 = (o.shift ?? 0) * w - (o.base * w) / 2, x1 = x0 + o.base * w;
  const at = ([x, y], z = 0) => add(spot, add(add(mul(side, x), mul(grow, y)), mul(face, z)));
  Object.assign(part, {
    poly, foot: [x0, x1], tab: 0, spot: apply(parent.pose, spot), grow: rotate(parent.pose, grow), side: rotate(parent.pose, side), face: rotate(parent.pose, face),
    center: apply(parent.pose, at([0, h / 2])), verts: poly.map((p) => apply(parent.pose, at(p))),
  });
  if (!seat) { problems.push(`Part "${part.name}" has nothing to stand on. ${flatSpot(parent, seat, part.at)}`); return; }
  const base = seat.origin, { right, up } = seat.frame;
  for (const depth of [7, 6, 5, 4, 3]) {
    let foot = [[x0, -depth], [x1, -depth], [x1, depth], [x0, depth]].map(([x, z]) => sub(at([x, 0], z), base)).map((p) => [dot(p, right), dot(p, up)]);
    if (area2(foot) < 0) foot.reverse();
    const on = clipConvex(foot, seat.poly);
    if (on.length > 2 && area2(on) > area2(foot) * 0.985) {
      part.tab = depth;
      parent.glue.push({ face: seat, patch: foot, letter: part.letter, along: [dot(side, right), dot(side, up)] });
      if (x1 - x0 < 5) problems.push(`Part "${part.name}" stands on a foot only ${(x1 - x0).toFixed(1)} mm wide. Make it wider so it can be glued.`);
      return;
    }
  }
  problems.push(`Part "${part.name}" hangs over the edge of "${parent.name}". Its foot is ${mm(x1 - x0)} wide and needs about 3 mm of flat paper on each side. ${flatSpot(parent, seat, part.at)} Change "shift" or the size.`);
}

// The direction that best separates two convex parts, and by how much (negative = overlap).
export function separation(a, b) {
  const normals = (p) => (p.flat ? [p.face] : p.faces.map((f) => f.normal));
  const edges = (p) => {
    const out = [];
    const loops = p.flat ? [p.verts.map((_, i) => i)] : p.solid.faces.map((f) => f.loop);
    for (const l of loops) for (let i = 0; i < l.length; i++) {
      const e = norm(sub(p.verts[l[(i + 1) % l.length]], p.verts[l[i]]));
      if (!out.some((x) => Math.abs(dot(x, e)) > 0.9999)) out.push(e);
    }
    return out;
  };
  const axes = [...normals(a), ...normals(b)], ea = (a.edges ??= edges(a)), eb = (b.edges ??= edges(b));
  for (const x of ea) for (const y of eb) { const c = cross(x, y); if (len(c) > 1e-3) axes.push(norm(c)); }
  for (const p of [a, b]) if (p.flat) for (const e of p.edges) axes.push(norm(cross(e, p.face)));
  let best = { gap: -Infinity };
  for (const n of axes) {
    let a0 = Infinity, a1 = -Infinity, b0 = Infinity, b1 = -Infinity;
    for (const v of a.verts) { const d = dot(v, n); a0 = Math.min(a0, d); a1 = Math.max(a1, d); }
    for (const v of b.verts) { const d = dot(v, n); b0 = Math.min(b0, d); b1 = Math.max(b1, d); }
    if (b0 - a1 > best.gap) best = { gap: b0 - a1, axis: n }; // b lies further along the axis
    if (a0 - b1 > best.gap) best = { gap: a0 - b1, axis: mul(n, -1) };
  }
  return best;
}

const dented = (p) => p.shape === "turned" && p.profile.some((q, i) => i > 0 && i < p.profile.length - 1
  && q[1] < p.profile[i - 1][1] + ((p.profile[i + 1][1] - p.profile[i - 1][1]) * (q[0] - p.profile[i - 1][0])) / (p.profile[i + 1][0] - p.profile[i - 1][0]) - 1e-6);

function checkOverlaps(parts, problems, tips) {
  for (let i = 0; i < parts.length; i++) for (let j = i + 1; j < parts.length; j++) {
    const a = parts[i], b = parts[j], { gap } = separation(a, b);
    if (gap > -TOUCH) continue;
    if (dented(a) || dented(b)) tips.push(`Check that "${a.name}" and "${b.name}" don't bump into each other.`);
    else problems.push(`"${a.name}" and "${b.name}" run into each other by ${(-gap).toFixed(1)} mm. Move one with "shift" or make it smaller.`);
  }
}

function checkBalance(parts, tips) {
  let weight = 0, c = [0, 0, 0], floor = Infinity;
  for (const p of parts) {
    for (const v of p.verts) floor = Math.min(floor, v[1]);
    const pieces = p.flat ? [[2 * Math.abs(area2(p.poly)), p.center]] : p.faces.map((f, i) => [p.solid.faces[i].area, f.origin]);
    for (const [a, o] of pieces) { weight += a; c = add(c, mul(o, a)); }
  }
  c = mul(c, 1 / weight);
  const feet = hull2(parts.flatMap((p) => p.verts.filter((v) => v[1] < floor + 0.6).map((v) => [v[0], v[2]])));
  const fix = "Move the feet or the heavy parts, or make the base bigger.";
  if (feet.length < 3) { tips.push(`The toy rests on a point or a thin edge, so it won't stand up by itself. ${fix}`); return; }
  let worst = Infinity, way = null;
  feet.forEach((a, i) => {
    const b = feet[(i + 1) % feet.length], l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const d = ((b[0] - a[0]) * (c[2] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])) / l;
    if (d < worst) { worst = d; way = [(b[1] - a[1]) / l, -(b[0] - a[0]) / l]; }
  });
  const to = Math.abs(way[0]) > Math.abs(way[1]) ? (way[0] > 0 ? "to the right" : "to the left") : way[1] > 0 ? "forwards" : "backwards";
  if (worst < 0) tips.push(`The toy will probably tip over ${to}. ${fix}`);
  else if (worst < 2) tips.push(`The toy only just balances and may tip ${to}. ${fix}`);
}
