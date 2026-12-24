// Flattens a solid into one paper net with glue tabs. It tries many ways to cut the shape
// open and keeps the most compact one in which no two pieces of paper overlap.
import { sub, dot, aboutAxis, bounds2, convexOverlap, IDENTITY, compose } from "./vec.js";

function random(seed) { // mulberry32, so the same recipe always gives the same net
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export function edgesOf(solid) {
  const map = new Map();
  solid.faces.forEach((f, fi) => f.loop.forEach((a, i) => {
    const b = f.loop[(i + 1) % f.loop.length], key = a < b ? `${a}-${b}` : `${b}-${a}`;
    if (!map.has(key)) map.set(key, []);
    map.get(key).push({ face: fi, i });
  }));
  return [...map.values()].map((uses) => {
    if (uses.length !== 2) throw new Error("the shape is not closed");
    const [p, q] = uses, f = solid.faces[p.face], g = solid.faces[q.face];
    const a = solid.verts[f.loop[p.i]], b = solid.verts[f.loop[(p.i + 1) % f.loop.length]];
    const cos = Math.max(-1, Math.min(1, dot(f.normal, g.normal)));
    // Folding away from you (mountain) is positive; a dent folds towards you (valley).
    const dent = dot(f.normal, sub(g.origin, a)) > 1e-6;
    return { uses, length: Math.hypot(...sub(b, a)), angle: Math.acos(cos) * (dent ? -1 : 1) };
  });
}
// Where face g lands when it is laid flat next to a face already placed in the plane.
function beside(solid, placed, use, other) {
  const f = placed[use.face], g = solid.faces[other.face].poly, n = f.length;
  const a = f[use.i], b = f[(use.i + 1) % n];
  const p = g[other.i], q = g[(other.i + 1) % g.length]; // p meets b, q meets a
  const l = Math.hypot(a[0] - b[0], a[1] - b[1]), m = Math.hypot(q[0] - p[0], q[1] - p[1]);
  const ux = (a[0] - b[0]) / l, uy = (a[1] - b[1]) / l, vx = (q[0] - p[0]) / m, vy = (q[1] - p[1]) / m;
  const c = ux * vx + uy * vy, s = uy * vx - ux * vy;
  const map = ([x, y]) => [b[0] + c * (x - p[0]) - s * (y - p[1]), b[1] + s * (x - p[0]) + c * (y - p[1])];
  return { poly: g.map(map), c, s, p, b };
}

const TAB = 8, MIN_TAB = 2.2;
// Tab shapes to try: how deep (1 = as deep as fits) and how steep the two ends are, in degrees.
const SHAPES = [[1, 60, 60], [1, 60, 42], [1, 42, 60], [1, 42, 42], [0.7, 60, 60], [0.7, 42, 42], [1, 28, 60], [1, 60, 28], [1, 28, 28], [1, 20, 20]];
function interior(poly, i) {
  const a = poly[(i + poly.length - 1) % poly.length], b = poly[i], c = poly[(i + 1) % poly.length];
  const u = [a[0] - b[0], a[1] - b[1]], v = [c[0] - b[0], c[1] - b[1]];
  return Math.acos(Math.max(-1, Math.min(1, (u[0] * v[0] + u[1] * v[1]) / (Math.hypot(...u) * Math.hypot(...v)))));
}
function tabShape(placed, on, facePoly, into, scale, leans) {
  // A trapezoid outside the edge, slim enough to hide inside the face it is glued to.
  const f = placed[on.face], a = f[on.i], b = f[(on.i + 1) % f.length], l = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const steep = (i, lean) => Math.min((lean * Math.PI) / 180, interior(facePoly, i) * 0.88);
  const angA = steep((into.i + 1) % facePoly.length, leans[0]), angB = steep(into.i, leans[1]);
  let depth = 0;
  const p = facePoly[into.i], q = facePoly[(into.i + 1) % facePoly.length], pl = Math.hypot(q[0] - p[0], q[1] - p[1]);
  for (const v of facePoly) depth = Math.max(depth, ((q[0] - p[0]) * (v[1] - p[1]) - (q[1] - p[1]) * (v[0] - p[0])) / pl);
  const slope = 1 / Math.tan(angA) + 1 / Math.tan(angB);
  let h = Math.min(TAB, depth * 0.6, (l * 0.7) / slope) * scale;
  // The two far corners as they will lie inside the other face; make the tab shallower until they do.
  const vx = (q[0] - p[0]) / pl, vy = (q[1] - p[1]) / pl;
  const inside = (s, d) => facePoly.every((g, i) => { const e = facePoly[(i + 1) % facePoly.length], x = p[0] + vx * s - vy * d, y = p[1] + vy * s + vx * d; return (e[0] - g[0]) * (y - g[1]) - (e[1] - g[1]) * (x - g[0]) >= 0; });
  while (h > MIN_TAB && !(inside(h / Math.tan(angB), h) && inside(l - h / Math.tan(angA), h))) h *= 0.85;
  const ux = (b[0] - a[0]) / l, uy = (b[1] - a[1]) / l, nx = uy, ny = -ux;
  const at = (s, d) => [a[0] + ux * s + nx * d, a[1] + uy * s + ny * d];
  return { h, poly: [b, a, at(h / Math.tan(angA), h), at(l - h / Math.tan(angB), h)] };
}

// One way of cutting the shape open: grow a piece face by face along the edges in `order`, and
// start another piece when nothing more fits or the piece has `most` faces.
function attempt(solid, edges, order, root, rnd, most, split) {
  const n = solid.faces.length, placed = Array(n).fill(null), hinge = Array(n).fill(null), spin = Array(n).fill(null), piece = Array(n).fill(-1), folds = new Set(), roots = [];
  for (let start = root; start >= 0; start = placed.findIndex((p) => !p)) {
    const id = roots.push(start) - 1;
    if (id && !split) return null;
    placed[start] = solid.faces[start].poly; piece[start] = id;
    spin[start] = { c: 1, s: 0, p: [0, 0], b: [0, 0] };
    const refused = new Set();
    for (let size = 1; size < most; size++) {
      let grown = false;
      for (const e of order) {
        if (refused.has(e)) continue;
        const [u, v] = edges[e].uses, pu = piece[u.face] === id, pv = piece[v.face] === id;
        if (pu === pv || (placed[u.face] && placed[v.face])) continue;
        const [from, to] = pu ? [u, v] : [v, u], r = beside(solid, placed, from, to);
        if (placed.some((p, j) => piece[j] === id && convexOverlap(p, r.poly))) { refused.add(e); continue; }
        placed[to.face] = r.poly; piece[to.face] = id; spin[to.face] = r;
        const f = placed[from.face];
        hinge[to.face] = { parent: from.face, a: f[from.i], b: f[(from.i + 1) % f.length], angle: edges[e].angle };
        folds.add(e); grown = true;
        break;
      }
      if (!grown) break;
    }
  }
  // Place the tabs one by one. Each may sit on either side of its seam; the slimmer shapes are
  // for tight corners. The random order gives later attempts a chance where earlier ones got stuck.
  const tabs = [], seams = edges.map((_, i) => i).filter((e) => !folds.has(e)).map((e) => [rnd(), e]).sort((x, y) => x[0] - y[0]);
  for (const [, e] of seams) {
    const [u, v] = edges[e].uses, pairs = rnd() < 0.5 ? [[u, v], [v, u]] : [[v, u], [u, v]];
    let done = null;
    for (const [scale, ...leans] of SHAPES) {
      for (const [on, into] of pairs) {
        const t = { on, into, ...tabShape(placed, on, solid.faces[into.face].poly, into, scale, leans) };
        if (t.h >= MIN_TAB && (!done || t.h > done.h * 1.25)
          && !placed.some((p, j) => j !== on.face && piece[j] === piece[on.face] && convexOverlap(p, t.poly))
          && !tabs.some((o) => piece[o.face] === piece[on.face] && convexOverlap(o.poly, t.poly))) done = t;
      }
      if (done) break;
    }
    if (!done) return null;
    tabs.push({ face: done.on.face, into: done.into.face, intoEdge: done.into.i, poly: done.poly, angle: edges[e].angle, h: done.h });
  }
  return { roots, piece, placed, hinge, spin, tabs };
}

// Returns null if no way works, else the net: `placed` holds every face's flat polygon, and
// `boxes` the outline box of each separate piece of paper. One piece is best.
export function unfold(solid, maxW, maxH) {
  const edges = edgesOf(solid), ids = edges.map((_, i) => i), n = solid.faces.length, rnd = random(n * 977 + edges.length);
  const roots = solid.faces.map((_, i) => i).sort((a, b) => solid.faces[b].area - solid.faces[a].area);
  // Round shapes come apart well ring by ring: a ring, perhaps with the cap it touches.
  const ring = edges.map((e) => { const [a, b] = e.uses.map((u) => solid.faces[u.face].band); return a === b ? 2 : a < 0 || b < 0 ? 1 : 0; });
  let best = null;
  for (let k = 0; k < 420; k++) {
    const split = k >= 200, jitter = k === 0 ? 0 : k % 3 ? 0.35 : 1.4, banded = split && k % 4 > 0;
    const w = edges.map((e, i) => e.length * (1 + (rnd() - 0.5) * jitter) * (banded && ring[i] === 2 ? 20 : 1));
    const most = split && !banded ? [Math.ceil(n / 2), Math.ceil(n / 3) + 1, 6][k % 3] : n;
    const net = attempt(solid, edges, ids.filter((i) => !banded || ring[i] > (k % 4 === 3 ? 1 : 0)).sort((a, b) => w[b] - w[a]), roots[k % Math.min(roots.length, 5)], rnd, most, split);
    if (!net) continue;
    net.boxes = net.roots.map((_, id) => bounds2([...net.placed.filter((_, i) => net.piece[i] === id).flat(), ...net.tabs.filter((t) => net.piece[t.face] === id).flatMap((t) => t.poly)]));
    net.fits = net.boxes.every((b) => (b.w <= maxW && b.h <= maxH) || (b.h <= maxW && b.w <= maxH));
    const cut = net.tabs.reduce((s, t) => s + Math.hypot(t.poly[0][0] - t.poly[1][0], t.poly[0][1] - t.poly[1][1]), 0);
    const score = (net.fits ? 0 : 1e6) + net.boxes.reduce((s, b) => s + b.w * b.h, 0) + cut * 12 + net.roots.length * 4000;
    if (!best || score < best.score) best = { ...net, score };
    if (best.fits && (k === 90 || k === 199)) break;
  }
  return best;
}

// The position of every face while the net folds up, t = 0 (flat) to 1 (closed), as rigid
// moves of the flat net (z = 0, printed side towards +z).
// `tuck` turns the tabs a little further in, so the 3D view never shows them through a face.
export function foldMoves(net, t, tuck = 0) {
  const moves = Array(net.placed.length).fill(null);
  for (const r of net.roots) moves[r] = IDENTITY;
  const move = (i) => {
    if (moves[i]) return moves[i];
    const { parent, a, b, angle } = net.hinge[i];
    return (moves[i] = compose(move(parent), hingeTurn(a, b, angle * t)));
  };
  net.placed.forEach((_, i) => move(i));
  const tabs = net.tabs.map((tab) => compose(moves[tab.face], hingeTurn(tab.poly[1], tab.poly[0], (tab.angle + tuck) * t)));
  return { faces: moves, tabs };
}
// Turn about the edge a -> b of a counter-clockwise face; positive folds the outside away.
const hingeTurn = (a, b, angle) => aboutAxis([a[0], a[1], 0], [b[0] - a[0], b[1] - a[1], 0], angle);
