// A drawing of the finished toy, made of the same operations as the printed pages.
import { mul, dot, cross, norm, bounds2 } from "./vec.js";
import { separation } from "./assemble.js";
import { faceArt, flatArt, group, poly } from "./draw.js";

export function picture(toy, { width, height, view = [0.62, 0.5, 1], light = [0.25, 0.9, 0.55], line = true } = {}) {
  const eye = norm(view), right = norm(cross([0, 1, 0], eye)), up = cross(eye, right), sun = norm(light);
  const flatten = (p) => [dot(p, right), dot(p, up)];
  const parts = toy.parts, n = parts.length, before = parts.map(() => new Set());
  for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) { // who is in front of whom
    const s = separation(parts[i], parts[j]), k = s.axis ? dot(s.axis, eye) : 0;
    if (Math.abs(k) < 1e-6) continue;
    if (k > 0) before[j].add(i); else before[i].add(j);
  }
  const order = [], left = new Set(parts.map((_, i) => i));
  const depth = (i) => dot(parts[i].center, eye);
  while (left.size) {
    const free = [...left].filter((i) => ![...before[i]].some((j) => left.has(j)));
    const next = (free.length ? free : [...left]).sort((a, b) => depth(a) - depth(b))[0];
    order.push(next); left.delete(next);
  }
  const items = [], points = [];
  const place = (origin, r, u, normal, art, outline) => {
    const [a, b] = flatten(r), [c, d] = flatten(u), [e, f] = flatten(origin);
    const lit = 0.66 + 0.34 * Math.max(0, dot(normal, sun)), shade = Math.max(0, 1 - lit);
    items.push(group([a, b, c, d, e, f], [...art, poly(outline, { fill: "#101828", alpha: shade * 0.9, ...(line ? { stroke: "#1d1d1f", w: 0.35, strokeAlpha: 0.55 } : {}) })]));
    for (const [x, y] of outline) points.push([a * x + c * y + e, b * x + d * y + f]);
  };
  for (const i of order) {
    const p = parts[i];
    if (p.flat) {
      const back = dot(p.face, eye) < 0, s = back ? -1 : 1;
      place(p.spot, mul(p.side, s), p.grow, mul(p.face, s), flatArt(p, back), back ? p.poly.map(([x, y]) => [-x, y]).reverse() : p.poly);
      continue;
    }
    p.faces.map((f, k) => ({ ...f, own: p.solid.faces[k] })).filter((f) => dot(f.normal, eye) > 1e-4).sort((a, b) => dot(a.origin, eye) - dot(b.origin, eye))
      .forEach((f) => place(f.origin, f.right, f.up, f.normal, faceArt(p, f.own, false).items, f.own.poly));
  }
  const b = bounds2(points), k = Math.min(width / b.w, height / b.h);
  return group([k, 0, 0, k, width / 2 - ((b.x0 + b.x1) / 2) * k, height / 2 - ((b.y0 + b.y1) / 2) * k], items);
}
