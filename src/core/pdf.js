// Writes a vector PDF with no dependencies. Millimetres in, points out.
const PT = 72 / 25.4;
const n = (x) => { const s = x.toFixed(4).replace(/\.?0+$/, ""); return s === "-0" ? "0" : s; };
const rgb = (hex) => [1, 3, 5].map((i) => n(parseInt(hex.slice(i, i + 2), 16) / 255)).join(" ");
// Only characters that fit in one byte get through, so nothing can turn into a bracket when the file is written.
const latin = (s) => s.replace(/[^\x20-\x7e\xa0-\xff]/g, "");
const escape = (s) => latin(s).replace(/[\\()]/g, "\\$&");
const trace = (d) => d.map(([c, ...p]) => (c === "Z" ? "h" : `${p.map(n).join(" ")} ${{ M: "m", L: "l", C: "c" }[c]}`)).join("\n");

import { textWidth } from "./font.js";

function write(items, out, alphas) {
  const gs = (a, b) => { const key = `${n(a)} ${n(b)}`; let i = alphas.indexOf(key); if (i < 0) i = alphas.push(key) - 1; return `/A${i} gs`; };
  for (const o of items) {
    if (o.t === "group") {
      out.push("q", `${o.m.map(n).join(" ")} cm`);
      if (o.clip) out.push(trace(o.clip), "W n");
      write(o.items, out, alphas);
      out.push("Q");
    } else if (o.t === "path") {
      if (o.fill && o.alpha !== undefined && o.alpha < 0.004 && !o.stroke) continue;
      out.push("q");
      if (o.alpha !== undefined || o.strokeAlpha !== undefined) out.push(gs(o.alpha ?? 1, o.strokeAlpha ?? 1));
      if (o.fill) out.push(`${rgb(o.fill)} rg`);
      if (o.stroke) out.push(`${rgb(o.stroke)} RG ${n(o.w)} w 1 j 1 J`, o.dash ? `0 J [${o.dash.map(n).join(" ")}] 0 d` : "[] 0 d");
      out.push(trace(o.d), o.fill && o.stroke ? "B" : o.fill ? "f" : "S", "Q");
    } else {
      const x = o.x - (o.anchor === "middle" ? textWidth(latin(o.text), o.size, o.bold) / 2 : 0);
      out.push(`BT /${o.bold ? "B" : "R"} ${n(o.size)} Tf ${rgb(o.fill)} rg ${n(x)} ${n(o.y)} Td (${escape(o.text)}) Tj ET`);
    }
  }
}

export function toPdf({ pages, paper, title }) {
  const objects = [], alphas = [];
  const put = (s) => objects.push(s);
  const first = 6; // 1 catalog, 2 page tree, 3 and 4 fonts, 5 graphics states, then page + content pairs
  const streams = pages.map((p) => { const out = [`${n(PT)} 0 0 ${n(PT)} 0 0 cm`]; write(p.items, out, alphas); return out.join("\n"); });
  put("<< /Type /Catalog /Pages 2 0 R /ViewerPreferences << /PrintScaling /None >> >>");
  put(`<< /Type /Pages /Count ${pages.length} /Kids [${pages.map((_, i) => `${first + i * 2} 0 R`).join(" ")}] >>`);
  for (const f of ["Helvetica", "Helvetica-Bold"]) put(`<< /Type /Font /Subtype /Type1 /BaseFont /${f} /Encoding /WinAnsiEncoding >>`);
  put(`<< ${alphas.map((a, i) => { const [f, s] = a.split(" "); return `/A${i} << /ca ${f} /CA ${s} >>`; }).join(" ")} >>`);
  streams.forEach((s, i) => {
    put(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${n(paper.w * PT)} ${n(paper.h * PT)}] /Resources << /Font << /R 3 0 R /B 4 0 R >> /ExtGState 5 0 R >> /Contents ${first + i * 2 + 1} 0 R >>`);
    put(`<< /Length ${s.length} >>\nstream\n${s}\nendstream`);
  });
  put(`<< /Title (${escape(title)}) /Producer (snipfold) >>`);
  let file = "%PDF-1.4\n%\xe2\xe3\xcf\xd3\n";
  const offsets = objects.map((o, i) => { const at = file.length; file += `${i + 1} 0 obj\n${o}\nendobj\n`; return at; });
  const xref = file.length;
  file += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets.map((o) => `${String(o).padStart(10, "0")} 00000 n \n`).join("")}`;
  file += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R /Info ${objects.length} 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Uint8Array.from(file, (c) => c.charCodeAt(0)); // every character is below 256
}
