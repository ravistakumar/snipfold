// Writes drawing operations as SVG text.
const n = (x) => +x.toFixed(3);
const esc = (s) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const trace = (d) => d.map(([c, ...p]) => c + p.map(n).join(" ")).join("");
let clips = 0; // never reused, so several drawings can share one web page
export function toSvg(items, w, h, { background } = {}) {
  const draw = (o) => {
    if (o.t === "group") {
      const body = o.items.map(draw).join("");
      const id = o.clip ? `snip${clips++}` : "";
      return `<g transform="matrix(${o.m.map((x) => +x.toFixed(5)).join(" ")})">${id ? `<clipPath id="${id}"><path d="${trace(o.clip)}"/></clipPath><g clip-path="url(#${id})">${body}</g>` : body}</g>`;
    }
    if (o.t === "text") return `<text transform="matrix(1 0 0 -1 ${n(o.x)} ${n(o.y)})" font-size="${n(o.size)}" fill="${o.fill}"${o.bold ? ' font-weight="700"' : ""}${o.anchor === "middle" ? ' text-anchor="middle"' : ""}>${esc(o.text)}</text>`;
    return `<path d="${trace(o.d)}" fill="${o.fill ?? "none"}"${o.alpha !== undefined ? ` fill-opacity="${n(o.alpha)}"` : ""}${o.stroke ? ` stroke="${o.stroke}" stroke-width="${n(o.w)}" stroke-linejoin="round"${o.strokeAlpha !== undefined ? ` stroke-opacity="${o.strokeAlpha}"` : ""}${o.dash ? ` stroke-dasharray="${o.dash.join(" ")}"` : ""}` : ""}/>`;
  };
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${n(w)} ${n(h)}" font-family="Helvetica, Arial, sans-serif">${background ? `<rect width="100%" height="100%" fill="${background}"/>` : ""}<g transform="matrix(1 0 0 -1 0 ${n(h)})">${items.map(draw).join("")}</g></svg>`;
}
