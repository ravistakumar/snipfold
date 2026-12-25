// A small MCP server over standard input and output: one JSON message per line.
// It speaks the stateless 2026-07-28 revision and the older ones that start with "initialize".
import os from "node:os";
import path from "node:path";
import readline from "node:readline";
import { parseRecipe, RecipeError } from "./core/recipe.js";
import { GUIDE, EXAMPLE } from "./core/prompt.js";
import { saveToy, version } from "./node.js";

const MODERN = ["2026-07-28"], LEGACY = ["2025-11-25", "2025-06-18", "2025-03-26", "2024-11-05"];
const KEY = "io.modelcontextprotocol/";
const serverInfo = { name: "snipfold", version };
const instructions = "Makes paper toys the user can print, cut out and fold. Call paper_toy_guide once to learn the recipe format, write a recipe, then call make_paper_toy. If it lists problems, fix the recipe and call it again.";
const DAY = 86400000;

export const TOOLS = [
  {
    name: "paper_toy_guide", title: "How to write a paper toy recipe",
    description: "Returns the recipe format for make_paper_toy, with an example. Read it before writing the first recipe.",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
    annotations: { readOnlyHint: true, openWorldHint: false },
  },
  {
    name: "make_paper_toy", title: "Make a paper toy",
    description: "Turns a recipe into a paper toy: checks that it can really be built, then saves a true-to-size PDF to print and an HTML page that shows it folding in 3D. Returns the file paths, or a list of problems to fix. Never replaces an existing file.",
    inputSchema: {
      type: "object",
      properties: {
        recipe: { type: "object", description: "The recipe: { name, parts: [...] }. See paper_toy_guide.", properties: { name: { type: "string" }, parts: { type: "array", items: { type: "object" } } }, required: ["parts"] },
        paper: { type: "string", enum: ["a4", "letter"], description: "Paper size. Use letter in the US and Canada. Default a4." },
        folder: { type: "string", description: "Absolute path of the folder to save in. Default: a folder called snipfold in the user's home folder." },
      },
      required: ["recipe"], additionalProperties: false,
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
  },
];

const say = (text, isError = false) => ({ content: [{ type: "text", text }], isError });
function call(name, args = {}) {
  if (name === "paper_toy_guide") return say(`${GUIDE}\n\nEXAMPLE\n${EXAMPLE}`);
  const paper = args.paper ?? "a4", folder = args.folder ?? path.join(os.homedir(), "snipfold");
  if (!["a4", "letter"].includes(paper)) return say('"paper" should be "a4" or "letter".', true);
  if (/^[\\/]{2}/.test(folder)) return say('"folder" should be on this computer, not a network address.', true); // on Windows, opening one signs in to that server
  if (typeof folder !== "string" || !path.isAbsolute(folder)) return say('"folder" should be an absolute path.', true);
  try {
    const r = saveToy(args.recipe, { paper, folder, parse: parseRecipe }), list = (l) => l.map((x) => `- ${x}`).join("\n");
    if (r.problems.length) return say(`This toy can't be built yet. Fix the recipe and call make_paper_toy again:\n${list([...r.problems, ...r.tips])}`, true);
    return say(`${r.name} is ready: ${r.pieces} pieces on ${r.sheets} ${r.paper} sheet(s), ${r.height} mm tall.\nPDF to print at 100% (actual size), on thick paper: ${r.pdf}\nPage that shows it folding in 3D: ${r.html}${r.tips.length ? `\nWorth improving:\n${list(r.tips)}` : ""}`);
  } catch (e) {
    if (e instanceof RecipeError) return say(`The recipe has mistakes. Fix them and call make_paper_toy again:\n${e.problems.map((p) => `- ${p}`).join("\n")}`, true);
    if (e.code) return say(`The files couldn't be saved in ${folder}: ${e.message}`, true);
    throw e;
  }
}

// Returns the reply to one message, or null when none is due.
export function handle(m) {
  const id = m?.id, fail = (code, message, data) => ({ jsonrpc: "2.0", id: id ?? null, error: { code, message, ...(data && { data }) } });
  if (!m || typeof m !== "object" || Array.isArray(m) || m.jsonrpc !== "2.0") return fail(-32600, "Invalid request");
  if (typeof m.method !== "string" || id === undefined) return null; // a notification, or a reply we never asked for
  const asked = m.params?._meta?.[`${KEY}protocolVersion`], modern = asked !== undefined || m.method === "server/discover";
  if (modern && !MODERN.includes(asked)) {
    return asked === undefined ? fail(-32602, `Missing _meta["${KEY}protocolVersion"]`) : fail(-32022, "Unsupported protocol version", { supported: [...MODERN, ...LEGACY], requested: asked });
  }
  if (modern && typeof m.params._meta[`${KEY}clientCapabilities`] !== "object") return fail(-32602, `Missing _meta["${KEY}clientCapabilities"]`);
  const reply = (result, cache) => ({ jsonrpc: "2.0", id, result: modern ? { resultType: "complete", ...result, ...(cache && { ttlMs: DAY, cacheScope: "public" }), _meta: { [`${KEY}serverInfo`]: serverInfo } } : result });
  switch (m.method) {
    case "server/discover": return reply({ supportedVersions: [...MODERN, ...LEGACY], capabilities: { tools: {} }, instructions }, true);
    case "initialize": return reply({ protocolVersion: LEGACY.includes(m.params?.protocolVersion) ? m.params.protocolVersion : LEGACY[0], capabilities: { tools: {} }, serverInfo, instructions });
    case "ping": return reply({});
    case "tools/list": return reply({ tools: TOOLS }, true);
    case "tools/call":
      if (!TOOLS.some((t) => t.name === m.params?.name)) return fail(-32602, `Unknown tool: ${m.params?.name}`);
      try { return reply(call(m.params.name, m.params.arguments)); } catch (e) { console.error(e); return fail(-32603, "snipfold failed on this recipe. Try a simpler one."); }
    default: return fail(-32601, `Unknown method: ${m.method}`);
  }
}

export function serve() {
  readline.createInterface({ input: process.stdin }).on("line", (line) => {
    if (!line.trim()) return;
    let message;
    try { message = JSON.parse(line); } catch { process.stdout.write('{"jsonrpc":"2.0","id":null,"error":{"code":-32700,"message":"Parse error"}}\n'); return; }
    const reply = handle(message);
    if (reply) process.stdout.write(`${JSON.stringify(reply)}\n`);
  });
}
