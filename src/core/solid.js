// Builds the 3D shape of one part, in millimetres. World axes: x to the viewer's right,
// y up, z towards the viewer (the toy's front faces the viewer).
import { add, sub, mul, dot, cross, len, norm, area2, bounds2 } from "./vec.js";

export const DIR = { top: [0, 1, 0], bottom: [0, -1, 0], front: [0, 0, 1], back: [0, 0, -1], left: [-1, 0, 0], right: [1, 0, 0] };
// Turns the shape's own axis (its narrow end is +y) towards a side of the toy.
const TURN = {
  top: ([x, y, z]) => [x, y, z], bottom: ([x, y, z]) => [x, -y, -z],
  front: ([x, y, z]) => [x, -z, y], back: ([x, y, z]) => [x, z, -y],
  right: ([x, y, z]) => [y, -x, z], left: ([x, y, z]) => [-y, x, z],
};
const BALL = [[0, 0.56], [0.27, 1], [0.73, 1], [1, 0.56]];
const DOME = [[0, 1], [0.5, 0.88], [1, 0.45]];

// The "up" and "right" of a face when you look straight at it from outside.
export function faceFrame(normal) {
  let up = Math.abs(normal[1]) > 0.95 ? (normal[1] > 0 ? [0, 0, -1] : [0, 0, 1]) : [0, 1, 0];
  up = norm(sub(up, mul(normal, dot(up, normal))));
  return { up, right: cross(up, normal), normal };
}

function ringOutline(sides) {
  if (sides === 4) return [[-1, 1], [1, 1], [1, -1], [-1, -1]];
  const pts = [];
  for (let i = 0; i < sides; i++) {
    const a = -Math.PI / 2 - Math.PI / sides + (i * 2 * Math.PI) / sides; // a flat side faces the front
    pts.push([Math.cos(a), -Math.sin(a)]);
  }
  const b = bounds2(pts);
  return pts.map(([x, z]) => [((x - b.x0) / b.w) * 2 - 1, ((z - b.y0) / b.h) * 2 - 1]);
}

export function buildSolid(part) {
  const [w, h, d] = part.size, turn = TURN[part.points];
  const axis = Math.abs(DIR[part.points][0]) ? [h, w, d] : Math.abs(DIR[part.points][2]) ? [w, d, h] : [w, h, d];
  let rings; // [height, x scale, z scale]
  if (part.shape === "ball") rings = BALL.map(([y, r]) => [y, r, r]);
  else if (part.shape === "dome") rings = DOME.map(([y, r]) => [y, r, r]);
  else if (part.shape === "turned") rings = part.profile.map(([y, r]) => [y, r, r]);
  else if (part.shape === "roof") rings = [[0, 1, 1], part.ridge === "front" ? [1, 0, 1] : [1, 1, 0]];
  else rings = [[0, 1, 1], [1, part.taper, part.taper]];
  const outline = ringOutline(part.sides);
  const verts = [], faces = [];
  const vertex = (p) => {
    let i = verts.findIndex((q) => len(sub(p, q)) < 1e-6);
    if (i < 0) { i = verts.length; verts.push(p); }
    return i;
  };
  const loops = rings.map(([y, sx, sz]) => outline.map(([x, z]) =>
    vertex(turn([(x * sx * axis[0]) / 2, (y - 0.5) * axis[1], (z * sz * axis[2]) / 2]))));
  const addFace = (loop, band) => {
    const clean = loop.filter((v, i) => v !== loop[(i + 1) % loop.length]);
    if (new Set(clean).size >= 3 && new Set(clean).size === clean.length) faces.push({ loop: clean, band });
  };
  addFace([...loops[0]].reverse(), -1);
  for (let r = 0; r + 1 < loops.length; r++) for (let i = 0; i < outline.length; i++) {
    const j = (i + 1) % outline.length;
    addFace([loops[r][i], loops[r][j], loops[r + 1][j], loops[r + 1][i]], r);
  }
  addFace(loops[loops.length - 1], -2);
  for (const f of faces) finishFace(f, verts);
  nameSides(faces);
  return { verts, faces };
}

function finishFace(f, verts) {
  const p = f.loop.map((i) => verts[i]);
  let n = [0, 0, 0];
  for (let i = 0; i < p.length; i++) n = add(n, cross(p[i], p[(i + 1) % p.length]));
  f.normal = norm(n);
  f.frame = faceFrame(f.normal);
  f.origin = mul(p.reduce(add), 1 / p.length);
  const flat = p.map((q) => [dot(sub(q, f.origin), f.frame.right), dot(sub(q, f.origin), f.frame.up)]);
  const b = bounds2(flat), cx = (b.x0 + b.x1) / 2, cy = (b.y0 + b.y1) / 2;
  f.origin = add(f.origin, add(mul(f.frame.right, cx), mul(f.frame.up, cy)));
  f.poly = flat.map(([x, y]) => [x - cx, y - cy]); // counter-clockwise from outside, centred on its box
  f.half = [b.w / 2, b.h / 2];
  f.area = area2(f.poly);
}
// "front" means the face that looks most towards the front, and so on for the other sides.
function nameSides(faces) {
  for (const [side, dir] of Object.entries(DIR)) {
    let best = null;
    for (const f of faces) {
      const s = dot(f.normal, dir);
      if (s > 0.2 && (!best || s > best.s + 1e-6 || (Math.abs(s - best.s) <= 1e-6 && f.area > best.f.area))) best = { f, s };
    }
    if (best) (best.f.sides ??= []).push(side);
  }
  for (const f of faces) f.sides ??= [];
}
export const faceFor = (solid, side) => solid.faces.find((f) => f.sides.includes(side));

// Outlines for flat parts. The base sits on y = 0, centred, and the part grows towards +y.
// Returns the polygon (for size [1, 1]) and the width of the straight base.
const arc = (cx, cy, rx, ry, a0, a1, n) => Array.from({ length: n + 1 }, (_, i) => {
  const a = ((a0 + ((a1 - a0) * i) / n) * Math.PI) / 180;
  return [cx + rx * Math.cos(a), cy + ry * Math.sin(a)];
});
export function flatOutline(kind) {
  switch (kind) {
    case "triangle": return { poly: [[-0.5, 0], [0.5, 0], [0, 1]], base: 1 };
    case "rectangle": return { poly: [[-0.5, 0], [0.5, 0], [0.5, 1], [-0.5, 1]], base: 1 };
    case "round": return { poly: arc(0, 0.5, 0.5, 0.5, -55, 235, 26).map(fromBase), base: 0.574 };
    case "leaf": return { poly: [[-0.2, 0], [0.2, 0], [0.42, 0.25], [0.5, 0.48], [0.4, 0.7], [0.2, 0.88], [0, 1], [-0.2, 0.88], [-0.4, 0.7], [-0.5, 0.48], [-0.42, 0.25]], base: 0.4 };
    case "wing": return { poly: [[-0.5, 0], [0.3, 0], [0.5, 0.3], [0.5, 0.62], [0.36, 0.88], [0.12, 1], [-0.12, 0.98], [-0.32, 0.72], [-0.44, 0.38]], base: 0.8, shift: -0.1 };
    case "spike": return { poly: [[-0.5, 0], [0.5, 0], [0.3, 0.28], [0.08, 0.7], [-0.12, 1], [-0.28, 0.66], [-0.42, 0.3]], base: 1 };
    case "heart": return { poly: [[-0.18, 0], [0.18, 0], [0.42, 0.34], [0.5, 0.62], [0.44, 0.86], [0.28, 1], [0.12, 0.97], [0, 0.82], [-0.12, 0.97], [-0.28, 1], [-0.44, 0.86], [-0.5, 0.62], [-0.42, 0.34]], base: 0.36 };
    case "star": {
      const pts = [[-0.29, 0], [0.29, 0]]; // the two lower points are joined by a straight foot
      const c = [0, 0.5];
      for (let i = 0; i < 7; i++) {
        const a = ((-18 + 36 * i) * Math.PI) / 180, r = i % 2 ? 0.5 : 0.24;
        pts.push([c[0] + r * Math.cos(a), c[1] + r * Math.sin(a)]);
      }
      return { poly: pts, base: 0.58 };
    }
  }
  throw new Error(`unknown outline ${kind}`);
}
function fromBase([x, y]) { const y0 = 0.5 - 0.5 * Math.sin((55 * Math.PI) / 180); return [x, (y - y0) / (1 - y0)]; }
