// Shared by the command line and the MCP server: turn a recipe into files on disk.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { build, pdfOf } from "./core/index.js";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
export const version = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8")).version;
export const fileName = (name) => name.toLowerCase().normalize("NFD").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "paper-toy";

export function toyPage(recipe) {
  const page = fs.readFileSync(path.join(root, "snipfold.html"), "utf8");
  const data = `<script type="application/json" id="toy-recipe">${JSON.stringify(recipe).replace(/</g, "\\u003c")}</script>\n`;
  const at = page.lastIndexOf('<script type="module">');
  return page.slice(0, at) + data + page.slice(at);
}

// Writes <name>.pdf and <name>.html. An existing file is never replaced: the next toy with
// the same name gets a number.
export function saveToy(input, { paper, folder, parse }) {
  const recipe = parse(input), made = build(recipe, { paper });
  const report = { name: made.toy.name, problems: made.toy.problems, tips: made.toy.tips, pieces: made.layout.pieces.length, sheets: made.layout.sheets.length, height: Math.round(toyHeight(made.toy)), paper: made.toy.paper.name };
  if (report.problems.length) return report;
  fs.mkdirSync(folder, { recursive: true });
  const base = path.join(folder, fileName(made.toy.name)), page = toyPage(recipe);
  let stem = base;
  for (let i = 2; fs.existsSync(`${stem}.html`) || fs.existsSync(`${stem}.pdf`); i++) stem = `${base}-${i}`;
  fs.writeFileSync(`${stem}.pdf`, pdfOf(made));
  fs.writeFileSync(`${stem}.html`, page);
  return { ...report, pdf: `${stem}.pdf`, html: `${stem}.html` };
}
const toyHeight = (toy) => { const y = toy.parts.flatMap((p) => p.verts.map((v) => v[1])); return Math.max(...y) - Math.min(...y); };
