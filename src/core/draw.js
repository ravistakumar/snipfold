// Everything that gets printed, as a small list of drawing operations that the PDF, SVG and
// canvas writers all understand. Units are millimetres with y pointing up.
import { bounds2 } from "./vec.js";
import { faceFor } from "./solid.js";
import { textWidth } from "./font.js";

export const path = (d, style) => ({ t: "path", d, ...style });
export const poly = (pts, style) => path([...pts.map((p, i) => [i ? "L" : "M", ...p]), ["Z"]], style);
export const line = (a, b, style) => path([["M", ...a], ["L", ...b]], style);
export const text = (x, y, size, s, style = {}) => ({ t: "text", x, y, size, text: s, fill: "#1d1d1f", anchor: "start", bold: false, ...style });
export const group = (m, items, clip) => ({ t: "group", m, items, clip });
export const polyPath = (pts) => [...pts.map((p, i) => [i ? "L" : "M", ...p]), ["Z"]];

const K = 0.5523;
function ellipse(rx, ry) {
  return [["M", rx, 0], ["C", rx, ry * K, rx * K, ry, 0, ry], ["C", -rx * K, ry, -rx, ry * K, -rx, 0], ["C", -rx, -ry * K, -rx * K, -ry, 0, -ry], ["C", rx * K, -ry, rx, -ry * K, rx, 0], ["Z"]];
}
const heart = (w, h) => [["M", 0, -h / 2], ["C", -w * 0.18, -h * 0.3, -w / 2, -h * 0.08, -w / 2, h * 0.2], ["C", -w / 2, h * 0.42, -w * 0.36, h / 2, -w * 0.25, h / 2], ["C", -w * 0.12, h / 2, -w * 0.03, h * 0.42, 0, h * 0.28],
  ["C", w * 0.03, h * 0.42, w * 0.12, h / 2, w * 0.25, h / 2], ["C", w * 0.36, h / 2, w / 2, h * 0.42, w / 2, h * 0.2], ["C", w / 2, -h * 0.08, w * 0.18, -h * 0.3, 0, -h / 2], ["Z"]];
const star = (w, h) => polyPath(Array.from({ length: 10 }, (_, i) => {
  const a = Math.PI / 2 + (i * Math.PI) / 5, r = i % 2 ? 0.2 : 0.5;
  return [Math.cos(a) * r * w, Math.sin(a) * r * h];
}));
const box = (w, h) => polyPath([[-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, h / 2], [-w / 2, h / 2]]);
const curve = (w, h, up) => { // a banana-shaped mouth, so it scales like any other fill
  const s = up ? 1 : -1, k = Math.min(h * 0.45, w * 0.13);
  return [["M", -w / 2, (s * h) / 2], ["C", -w * 0.3, -s * h * 0.62, w * 0.3, -s * h * 0.62, w / 2, (s * h) / 2], ["C", w * 0.3, -s * (h * 0.62 - k * 1.3), -w * 0.3, -s * (h * 0.62 - k * 1.3), -w / 2, (s * h) / 2], ["Z"]];
};

export function luminance(hex) {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  return 0.299 * r + 0.587 * g + 0.114 * b;
}

function decoration(d, half) {
  const unit = 2 * Math.min(...half), out = [];
  const one = (x, y, flip) => {
    const a = (-d.turn * flip * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a), [w, h] = d.size.map((n) => n * unit), fill = { fill: d.color };
    let items;
    if (d.shape === "circle") items = [path(ellipse(w / 2, h / 2), fill)];
    else if (d.shape === "rectangle" || d.shape === "line") items = [path(box(w, h), fill)];
    else if (d.shape === "triangle") items = [poly([[-w / 2, -h / 2], [w / 2, -h / 2], [0, h / 2]], fill)];
    else if (d.shape === "heart") items = [path(heart(w, h), fill)];
    else if (d.shape === "star") items = [path(star(w, h), fill)];
    else if (d.shape === "smile" || d.shape === "frown") items = [path(curve(w, h, d.shape === "smile"), fill)];
    else if (d.shape === "eyes") items = [path(ellipse(w / 2, h / 2), { fill: "#ffffff", stroke: "#1d1d1f", w: w * 0.05 }), group([1, 0, 0, 1, 0, -h * 0.04], [path(ellipse(w * 0.27, h * 0.3), fill)]), group([1, 0, 0, 1, w * 0.1, h * 0.1], [path(ellipse(w * 0.09, h * 0.09), { fill: "#ffffff" })])];
    else {
      const size = Math.min(h, (half[0] * 1.8 * h) / Math.max(1e-6, textWidth(d.text, h, true)));
      items = [text(0, -size * 0.36, size, d.text, { fill: d.color, anchor: "middle", bold: true })];
    }
    out.push(group([c, s, -s, c, x * half[0], y * half[1]], items));
  };
  const [x, y] = d.at;
  if (d.shape === "eyes") { const e = Math.abs(x) || 0.4; one(-e, y, 1); one(e, y, 1); }
  else { one(x, y, 1); if (d.mirror && Math.abs(x) > 1e-6) one(-x, y, -1); }
  return out;
}

const PATCH = "#ffffff";
// "B>" for the foot of a flat part. `s` is -1 on its back half, where the same direction runs the other way.
function letterAndArrow(letter, w, h, s, fill) {
  const size = Math.min(8, h * 0.62, w / (1.5 + 0.72 * letter.length)), a = size * 0.34, x = s * size * 0.36 * letter.length;
  return [text(-s * a, -size * 0.36, size, letter, { anchor: "middle", bold: true, fill }), poly([[x, -a], [x, a], [x + s * size * 0.5, 0]], { fill })];
}
function gluePatch(g) {
  const b = bounds2(g.patch), cx = (b.x0 + b.x1) / 2, cy = (b.y0 + b.y1) / 2;
  const inner = g.patch.map(([x, y]) => [cx + (x - cx) * Math.max(0.5, 1 - 1.6 / b.w), cy + (y - cy) * Math.max(0.5, 1 - 1.6 / b.h)]);
  const fill = g.own ? "#a7abb3" : "#5b6068", items = [poly(inner, { fill: PATCH, stroke: "#8a8f98", w: 0.2, dash: [0.6, 0.8] })];
  if (g.along) { // a flat part's foot
    const [x, y] = g.along, reach = (dx, dy) => Math.max(...g.patch.map((p) => p[0] * dx + p[1] * dy)) + Math.max(...g.patch.map((p) => -p[0] * dx - p[1] * dy));
    return [...items, group([x, y, -y, x, cx, cy], letterAndArrow(g.letter, reach(x, y), reach(-y, x), 1, fill))];
  }
  const [x, y] = g.up, side = Math.min(b.w, b.h), size = Math.min(9, side * 0.42, (side * 0.7) / (0.72 * g.letter.length)), a = size * 0.36;
  return [...items, group([y, -x, x, y, cx, cy], [text(0, -size * 0.62, size, g.letter, { anchor: "middle", bold: true, fill }), poly([[-a, size * 0.32], [a, size * 0.32], [0, size * 0.86]], { fill })])];
}
// What is printed on one face of a solid, in the face's own centred coordinates.
export function faceArt(part, face, glue = true) {
  const side = Object.keys(part.colors).find((k) => faceFor(part.solid, k) === face);
  const color = side ? part.colors[side] : part.color;
  const items = [poly(face.poly, { fill: color })];
  for (const d of part.draw) if (faceFor(part.solid, d.side) === face) items.push(...decoration(d, face.half));
  if (glue) for (const g of part.glue) if (g.face === face) items.push(...gluePatch(g));
  return { color, items: [group([1, 0, 0, 1, 0, 0], items, polyPath(face.poly))] };
}
export function flatArt(part, back) {
  const flip = back ? -1 : 1, b = bounds2(part.poly), cx = (b.x0 + b.x1) / 2, cy = (b.y0 + b.y1) / 2;
  const items = [poly(part.poly, { fill: part.color })];
  for (const d of part.draw) items.push(group([1, 0, 0, 1, cx, cy], decoration(d, [b.w / 2, b.h / 2])));
  return [group([flip, 0, 0, 1, 0, 0], [group([1, 0, 0, 1, 0, 0], items, polyPath(part.poly))])];
}

const CUT = { stroke: "#1d1d1f", w: 0.3 };
const foldLine = (color, valley) => ({ stroke: luminance(color) > 0.45 ? "#3a3d44" : "#e9ebef", w: 0.22, dash: valley ? [2.2, 0.9, 0.4, 0.9] : [1.6, 1.1] });

// The pieces to cut out. Each has its art, its outline box and, for the 3D view, its geometry.
export function makePieces(toy) {
  const pieces = [];
  for (const part of toy.parts) {
    if (part.flat) {
      if (!part.tab) continue;
      for (const back of [false, true]) {
        const s = back ? -1 : 1, [x0, x1] = back ? [-part.foot[1], -part.foot[0]] : part.foot, inset = Math.min(1.2, (x1 - x0) * 0.12);
        const tab = [[x1, 0], [x0, 0], [x0 + inset, -part.tab], [x1 - inset, -part.tab]];
        const outline = back ? part.poly.map(([x, y]) => [-x, y]).reverse() : part.poly;
        const ops = [poly(tab, { fill: part.color }), group([1, 0, 0, 1, (x0 + x1) / 2, -part.tab / 2], letterAndArrow(part.letter, x1 - x0 - 2 * inset, part.tab, s, luminance(part.color) > 0.45 ? "#3a3d44" : "#e9ebef")), ...flatArt(part, back)];
        const onBase = (p, q) => Math.abs(p[1]) < 1e-6 && Math.abs(q[1]) < 1e-6;
        outline.forEach((p, i) => { const q = outline[(i + 1) % outline.length]; if (!onBase(p, q)) ops.push(line(p, q, CUT)); });
        ops.push(path([["M", ...tab[1]], ["L", ...tab[2]], ["L", ...tab[3]], ["L", ...tab[0]]], CUT), line([x0, 0], [x1, 0], foldLine(part.color, true)));
        pieces.push({ part, back, sign: s, flat: true, tabPoly: tab, outline, ops, box: bounds2([...outline, ...tab]), label: `${part.letter}  ${part.name}, ${back ? "back" : "front"}`, short: `${part.letter} ${back ? "back" : "front"}` });
      }
      continue;
    }
    const net = part.net;
    if (!net) continue;
    const art = part.solid.faces.map((f) => faceArt(part, f));
    let joins = 0;
    net.roots.forEach((root, id) => {
      const mine = (i) => net.piece[i] === id, ops = [], lines = [];
      for (const tab of net.tabs) if (mine(tab.face)) {
        const [b, a, c, d] = tab.poly, h = Math.hypot(c[0] - a[0], c[1] - a[1]), k = Math.min(0.45, 1.5 / h);
        ops.push(poly(tab.poly, { fill: "#ffffff" }));
        const mix = (p, q) => [p[0] + (q[0] - p[0]) * k, p[1] + (q[1] - p[1]) * k];
        ops.push(poly([b, a, mix(a, c), mix(b, d)], { fill: art[tab.face].color })); // colour runs onto the tab so no white shows at the seam
        lines.push(path([["M", ...a], ["L", ...c], ["L", ...d], ["L", ...b]], CUT), line(a, b, foldLine(art[tab.face].color, tab.angle < 0)));
      }
      net.placed.forEach((placed, i) => {
        if (!mine(i)) return;
        const { c, s, p, b } = net.spin[i];
        ops.push(group([c, s, -s, c, b[0] - (c * p[0] - s * p[1]), b[1] - (s * p[0] + c * p[1])], art[i].items));
        const f = placed.length, own = new Set();
        net.tabs.forEach((t) => { if (t.face === i) own.add(edgeKey(t.poly[1], t.poly[0])); });
        net.hinge.forEach((x) => { if (x && x.parent === i) own.add(edgeKey(x.a, x.b)); });
        const h = net.hinge[i];
        if (h) { own.add(edgeKey(h.b, h.a)); lines.push(line(h.a, h.b, foldLine(art[i].color, h.angle < 0))); }
        for (let k = 0; k < f; k++) { const q = placed[(k + 1) % f]; if (!own.has(edgeKey(placed[k], q))) lines.push(line(placed[k], q, CUT)); }
      });
      pieces.push({ part, net, id, root, ops: [...ops, ...lines], box: net.boxes[id], label: `${part.letter}${net.roots.length > 1 ? id + 1 : ""}  ${part.name}` });
    });
    // Where a tab goes to another piece, the tab and its edge carry the same small number.
    const own = pieces.slice(-net.roots.length);
    if (own.length > 1) for (const tab of net.tabs) if (net.piece[tab.face] !== net.piece[tab.into]) {
      const n = String(++joins), [b, a] = tab.poly, h = tab.h, l = Math.hypot(b[0] - a[0], b[1] - a[1]), size = Math.min(2.8, h * 0.7);
      const out = [(b[1] - a[1]) / l, -(b[0] - a[0]) / l], c = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
      own[net.piece[tab.face]].ops.push(text(c[0] + out[0] * h * 0.58, c[1] + out[1] * h * 0.58 - size * 0.36, size, n, { anchor: "middle", bold: true, fill: "#5b6068" }));
      const f = net.placed[tab.into], p = f[tab.intoEdge], q = f[(tab.intoEdge + 1) % f.length], m = Math.hypot(q[0] - p[0], q[1] - p[1]);
      const e = [(p[0] + q[0]) / 2 - ((q[1] - p[1]) / m) * 2, (p[1] + q[1]) / 2 + ((q[0] - p[0]) / m) * 2];
      own[net.piece[tab.into]].ops.push(text(e[0], e[1] - 0.9, 2.5, n, { anchor: "middle", bold: true, fill: luminance(art[tab.into].color) > 0.45 ? "#1d1d1f" : "#ffffff" }));
    }
  }
  return pieces;
}
const edgeKey = (a, b) => [...a, ...b].map((n) => Math.round(n * 1000) || 0).join(",");
