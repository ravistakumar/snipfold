import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { handle } from "../src/mcp.js";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), ".."), bin = path.join(root, "bin/snipfold.mjs");
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "snipfold-"));
test.after(() => fs.rmSync(dir, { recursive: true }));
const run = (args, input) => spawnSync(process.execPath, [bin, ...args], { input, encoding: "utf8", cwd: dir });
const robot = path.join(root, "examples/robot.json"), toy = { name: "Cube </script>", parts: [{ name: "a", size: [30, 30, 30] }] };

test("the built page and skill match the sources", () => {
  const r = spawnSync(process.execPath, [path.join(root, "scripts/build.mjs"), "--check"], { encoding: "utf8" });
  assert.equal(r.status, 0, r.stderr);
});
test("the page loads nothing from the network", () => {
  const page = fs.readFileSync(path.join(root, "snipfold.html"), "utf8");
  assert.doesNotMatch(page, /<(script|link|img|iframe)[^>]+(src|href)="?(https?:)?\/\//);
  assert.doesNotMatch(page, /\bfetch\(|XMLHttpRequest|sendBeacon|WebSocket/);
});
test("make writes both files, and never replaces one", () => {
  const a = run(["make", robot]), b = run(["make", robot, "--json", "--paper", "letter"]);
  assert.equal(a.status, 0, a.stderr); assert.match(a.stdout, /Bolt the Robot is ready: 10 pieces/);
  assert.equal(JSON.parse(b.stdout).pdf, path.join(fs.realpathSync(dir), "bolt-the-robot-2.pdf"));
  assert.ok(fs.existsSync(path.join(dir, "bolt-the-robot.html")));
});
test("a name can't break out of the page or the folder", () => {
  const r = JSON.parse(run(["make", "-", "--json"], JSON.stringify({ ...toy, name: "../../Cube </script><script>alert(1)" })).stdout);
  assert.equal(path.dirname(r.html), fs.realpathSync(dir));
  assert.doesNotMatch(fs.readFileSync(r.html, "utf8"), /<script>alert/);
});
test("clear exit codes: 1 for a recipe to fix, 2 for a wrong command", () => {
  const bad = run(["make", "-"], '{"parts":[{"name":"a","size":[1,1,1]}]}');
  assert.equal(bad.status, 1); assert.match(bad.stdout, /Not ready yet/);
  for (const args of [["make"], ["make", "nope.json"], ["fly"], ["make", robot, "--paper", "a5"], ["make", robot, "--shiny"]]) { const r = run(args); assert.equal(r.status, 2, args.join(" ")); assert.ok(r.stderr); assert.doesNotMatch(r.stderr, /at .*\.js/); }
});

const meta = (v = "2026-07-28") => ({ _meta: { "io.modelcontextprotocol/protocolVersion": v, "io.modelcontextprotocol/clientCapabilities": {} } });
const ask = (method, params) => handle({ jsonrpc: "2.0", id: 1, method, params });
test("MCP: apps on the 2026-07-28 revision", () => {
  const d = ask("server/discover", meta()).result;
  assert.deepEqual([d.resultType, d.supportedVersions[0], d.cacheScope], ["complete", "2026-07-28", "public"]);
  const list = ask("tools/list", meta()).result;
  assert.ok(list.ttlMs > 0); assert.deepEqual(list.tools.map((t) => t.name), ["paper_toy_guide", "make_paper_toy"]);
  assert.equal(ask("server/discover", meta("1900-01-01")).error.code, -32022);
  assert.equal(ask("server/discover", {}).error.code, -32602);
});
test("MCP: older apps that start with initialize", () => {
  assert.equal(ask("initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: {} }).result.protocolVersion, "2025-06-18");
  assert.equal(handle({ jsonrpc: "2.0", method: "notifications/initialized" }), null);
  assert.equal(ask("tools/list").result.resultType, undefined);
  assert.equal(ask("nope").error.code, -32601);
});
test("MCP: makes a toy, and explains what to fix", () => {
  const good = ask("tools/call", { name: "make_paper_toy", arguments: { recipe: toy, folder: dir } }).result;
  assert.equal(good.isError, false); assert.ok(fs.existsSync(good.content[0].text.match(/thick paper: (.*)/)[1]));
  const bad = ask("tools/call", { name: "make_paper_toy", arguments: { recipe: { parts: [{ name: "a" }] }, folder: dir } }).result;
  assert.equal(bad.isError, true); assert.match(bad.content[0].text, /needs a "size"/);
  for (const args of [undefined, {}, { recipe: "x" }, { recipe: toy, folder: "here" }, { recipe: toy, paper: "a5" }]) assert.equal(ask("tools/call", { name: "make_paper_toy", arguments: args }).result.isError, true);
  for (const folder of ["\\\\server\\share", "//server/share", "\\\\?\\UNC\\server\\share", "/\\server\\share"]) assert.match(ask("tools/call", { name: "make_paper_toy", arguments: { recipe: toy, folder } }).result.content[0].text, /not a network address/, folder);
  assert.equal(ask("tools/call", { name: "x" }).error.code, -32602);
});
test("MCP: answers over standard input and output, one line each", () => {
  const r = run(["mcp"], `{"jsonrpc":"2.0","id":1,"method":"ping"}\nnot json\n`);
  assert.deepEqual(r.stdout.trim().split("\n").map((l) => JSON.parse(l).error?.code ?? "ok"), ["ok", -32700]);
});
