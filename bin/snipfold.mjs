#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";
import { parseRecipe, RecipeError } from "../src/core/recipe.js";
import { chatPrompt } from "../src/core/prompt.js";
import { saveToy, version } from "../src/node.js";

const HELP = `snipfold ${version}: ask any AI for a paper toy, then print it, cut it and fold it

  snipfold make toy.json     check a recipe and write the PDF and the 3D page
  snipfold prompt "a cat"    print the text to paste into any chatbot
  snipfold mcp               run as an MCP server, for apps that support it

Options for make
  --paper a4|letter          paper size (default a4)
  --out FOLDER               where to write the files (default: this folder)
  --json                     print the result as JSON, for scripts and agents

Use "-" instead of a file name to read the recipe from standard input.
Exit codes: 0 ready to print, 1 the recipe needs changes, 2 wrong command.`;

function wrong(message) { console.error(`${message}\nRun "snipfold help" to see what it can do.`); process.exit(2); }

const [command, ...rest] = process.argv.slice(2);
if (!command || ["help", "--help", "-h"].includes(command) || rest.includes("--help")) console.log(HELP);
else if (["--version", "-v", "version"].includes(command)) console.log(version);
else if (command === "prompt") console.log(chatPrompt(rest.join(" ")));
else if (command === "mcp") (await import("../src/mcp.js")).serve();
else if (command === "make") make(rest);
else wrong(`snipfold has no command called "${command}".`);

function make(args) {
  const options = { paper: "a4", folder: process.cwd(), parse: parseRecipe }, files = [];
  let json = false;
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a === "--json") json = true;
    else if (a === "--paper") { options.paper = args[++i]; if (!["a4", "letter"].includes(options.paper)) wrong("--paper should be a4 or letter."); }
    else if (a === "--out") { if (!args[i + 1]) wrong("--out needs a folder."); options.folder = path.resolve(args[++i]); }
    else if (a.startsWith("--")) wrong(`make has no option called "${a}".`);
    else files.push(a);
  }
  if (files.length !== 1) wrong("make needs one recipe file, for example: snipfold make toy.json");
  let text, result;
  try { text = fs.readFileSync(files[0] === "-" ? 0 : files[0], "utf8"); } catch (e) { wrong(e.code === "ENOENT" ? `There is no file called ${files[0]}.` : `Can't read ${files[0]}: ${e.message}`); }
  try { result = saveToy(text, options); } catch (e) {
    if (!(e instanceof RecipeError)) { if (["EACCES", "EPERM", "EEXIST", "ENOTDIR", "ENOSPC", "EROFS"].includes(e.code)) wrong(`Can't write to ${options.folder}: ${e.message}`); throw e; }
    result = { problems: e.problems, tips: [] };
  }
  if (json) console.log(JSON.stringify(result, null, 2));
  else if (result.problems.length) {
    console.log(`Not ready yet. Change the recipe and run this again:\n${result.problems.map((p) => `  - ${p}`).join("\n")}`);
    if (result.tips.length) console.log(`Also:\n${result.tips.map((p) => `  - ${p}`).join("\n")}`);
  } else {
    console.log(`${result.name} is ready: ${result.pieces} pieces on ${result.sheets} ${result.paper} sheet${result.sheets === 1 ? "" : "s"}, ${result.height} mm tall.`);
    if (result.tips.length) console.log(`Tips:\n${result.tips.map((t) => `  - ${t}`).join("\n")}`);
    console.log(`  Print this at 100%:    ${result.pdf}\n  Watch it fold in 3D:   ${result.html}`);
  }
  process.exitCode = result.problems.length ? 1 : 0;
}
