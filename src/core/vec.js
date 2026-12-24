// Small vector and matrix helpers. A 4x3 rigid transform is {r:[9 numbers, row major], t:[3]}.
export const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const mul = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const len = (a) => Math.hypot(a[0], a[1], a[2]);
export const norm = (a) => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

export const IDENTITY = { r: [1, 0, 0, 0, 1, 0, 0, 0, 1], t: [0, 0, 0] };
export const rotate = (m, p) => [
  m.r[0] * p[0] + m.r[1] * p[1] + m.r[2] * p[2],
  m.r[3] * p[0] + m.r[4] * p[1] + m.r[5] * p[2],
  m.r[6] * p[0] + m.r[7] * p[1] + m.r[8] * p[2],
];
export const apply = (m, p) => add(rotate(m, p), m.t);
export function compose(a, b) {
  const r = [];
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) {
    r.push(a.r[i * 3] * b.r[j] + a.r[i * 3 + 1] * b.r[3 + j] + a.r[i * 3 + 2] * b.r[6 + j]);
  }
  return { r, t: apply(a, b.t) };
}
// Rotation by `angle` around the line through `p` with direction `d`.
export function aboutAxis(p, d, angle) {
  const [x, y, z] = norm(d), c = Math.cos(angle), s = Math.sin(angle), k = 1 - c;
  const r = [
    c + x * x * k, x * y * k - z * s, x * z * k + y * s,
    y * x * k + z * s, c + y * y * k, y * z * k - x * s,
    z * x * k - y * s, z * y * k + x * s, c + z * z * k,
  ];
  return { r, t: sub(p, rotate({ r }, p)) };
}

// 2D polygons are arrays of [x, y], counter-clockwise when the area is positive.
export function area2(poly) {
  let a = 0;
  for (let i = 0; i < poly.length; i++) {
    const p = poly[i], q = poly[(i + 1) % poly.length];
    a += p[0] * q[1] - q[0] * p[1];
  }
  return a / 2;
}
export function bounds2(points) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const [x, y] of points) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
  return { x0, y0, x1, y1, w: x1 - x0, h: y1 - y0 };
}
// Sutherland-Hodgman: the part of `subject` inside the convex, counter-clockwise `clip`.
export function clipConvex(subject, clip) {
  let out = subject;
  for (let i = 0; i < clip.length && out.length; i++) {
    const a = clip[i], b = clip[(i + 1) % clip.length];
    const side = (p) => (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]);
    const input = out; out = [];
    for (let j = 0; j < input.length; j++) {
      const p = input[j], q = input[(j + 1) % input.length], sp = side(p), sq = side(q);
      if (sp >= 0) out.push(p);
      if ((sp > 0 && sq < 0) || (sp < 0 && sq > 0)) {
        const t = sp / (sp - sq);
        out.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]);
      }
    }
  }
  return out;
}
// Do two convex polygons overlap by more than `eps` millimetres? (separating axis test)
export function convexOverlap(a, b, eps = 0.02) {
  for (const [p, q] of [[a, b], [b, a]]) {
    for (let i = 0; i < p.length; i++) {
      const s = p[i], e = p[(i + 1) % p.length];
      const l = Math.hypot(e[0] - s[0], e[1] - s[1]);
      if (l < 1e-9) continue;
      const nx = (e[1] - s[1]) / l, ny = -(e[0] - s[0]) / l;
      let min = Infinity;
      for (const v of q) min = Math.min(min, (v[0] - s[0]) * nx + (v[1] - s[1]) * ny);
      if (min >= -eps) return false;
    }
  }
  return true;
}
export function hull2(points) {
  const p = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const half = (list) => {
    const h = [];
    for (const q of list) {
      while (h.length > 1) {
        const a = h[h.length - 2], b = h[h.length - 1];
        if ((b[0] - a[0]) * (q[1] - a[1]) - (b[1] - a[1]) * (q[0] - a[0]) <= 1e-9) h.pop(); else break;
      }
      h.push(q);
    }
    h.pop();
    return h;
  };
  return p.length < 3 ? p : [...half(p), ...half(p.reverse())];
}
