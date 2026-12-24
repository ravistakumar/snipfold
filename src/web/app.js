import { build, pdfOf, pictureSvg } from "../core/index.js";
import { parseRecipe, RecipeError } from "../core/recipe.js";
import { chatPrompt, changePrompt, fixPrompt } from "../core/prompt.js";
import { createViewer } from "./viewer.js";
import { EXAMPLES } from "./examples.js";

const $ = (id) => document.getElementById(id);
const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
let current = null, problems = [], failedText = "", playing = null, spinning = !calm;

let viewer = null;
try { viewer = createViewer($("stage")); } catch (e) { console.error(e); }
if (!viewer) { $("nogl").hidden = false; $("fold").hidden = true; }

function toast(message) {
  $("toast").textContent = message; $("toast").classList.add("on");
  clearTimeout(toast.timer); toast.timer = setTimeout(() => $("toast").classList.remove("on"), 3200);
}
async function copy(value, done) {
  try { await navigator.clipboard.writeText(value); } catch {
    const t = document.createElement("textarea"); t.value = value; t.style.position = "fixed"; t.style.opacity = "0";
    document.body.append(t); t.select(); const ok = document.execCommand("copy"); t.remove();
    if (!ok) { toast("Your browser didn't allow copying."); return; }
  }
  toast(done);
}

function showTrouble(title, list, fixable = true) {
  problems = list; $("fix").hidden = !fixable;
  $("trouble").hidden = !list.length;
  $("trouble").querySelector("h3").textContent = title;
  $("trouble").querySelector("ul").replaceChildren(...list.map((p) => Object.assign(document.createElement("li"), { textContent: p })));
}

// Builds a toy from an object or a chatbot's answer. Returns false if it can't be read at all.
function open(input, { play = true, shelf = null, link = false } = {}) {
  let recipe, made;
  try { recipe = parseRecipe(input); made = build(recipe, { paper: $("paper").value }); } catch (e) {
    if (!(e instanceof RecipeError)) console.error(e);
    failedText = link ? "" : typeof input === "string" ? input : JSON.stringify(input);
    showTrouble("This recipe needs a fix first", e instanceof RecipeError ? e.problems : ["snipfold couldn't build this toy. Ask your AI for a simpler version."], !link); // no fix request around text a stranger wrote
    return false;
  }
  current = { recipe, ...made }; failedText = "";
  showTrouble("This toy won't go together yet", made.toy.problems);
  $("tips").replaceChildren(...made.toy.tips.map((t) => Object.assign(document.createElement("li"), { textContent: t })));
  const n = made.layout.pieces.length, s = made.layout.sheets.length;
  $("facts").textContent = `${made.toy.name}: ${n} pieces to cut out, on ${s} ${s === 1 ? "sheet" : "sheets"} plus building steps. Thick paper works best.`;
  $("pdf").textContent = made.toy.problems.length ? "Download the PDF anyway" : "Download the PDF";
  document.title = `${made.toy.name}, a paper toy from snipfold`;
  for (const b of $("shelf").children) b.setAttribute("aria-current", String(b.dataset.key === shelf));
  if (viewer) { viewer.load(made); if (play && !calm) startPlay(true); else setProgress(1); }
  return true;
}

// The slider and the folding film.
const PLAY = '<svg viewBox="0 0 20 20"><path d="M5 2.5v15l13-7.5z"/></svg>', PAUSE = '<svg viewBox="0 0 20 20"><path d="M4 3h4v14H4zM12 3h4v14h-4z"/></svg>';
function setProgress(p) { $("progress").value = Math.round(p * 1000); viewer.state.progress = p; viewer.state.dirty = true; }
function startPlay(fromStart) {
  if (!viewer) return;
  const from = fromStart || viewer.state.progress > 0.99 ? 0 : viewer.state.progress;
  playing = { from, at: performance.now() + (from ? 0 : 500) };
  setProgress(from); $("play").innerHTML = PAUSE; $("play").setAttribute("aria-label", "Pause the folding");
}
function stopPlay() { playing = null; $("play").innerHTML = PLAY; $("play").setAttribute("aria-label", "Play the folding"); }
$("play").onclick = () => (playing ? stopPlay() : startPlay(false));
$("progress").oninput = (e) => { stopPlay(); viewer.state.progress = e.target.value / 1000; viewer.state.dirty = true; };

function insets() {
  if (!viewer) return;
  const wide = innerWidth > 820, dock = $("dock").offsetHeight;
  viewer.state.inset = wide ? { left: 388, right: 0, top: 20, bottom: dock + 30 } : { left: 0, right: 0, top: 8, bottom: dock + 6 };
  viewer.state.dirty = true;
}
addEventListener("resize", insets);

let last = 0;
function tick(now) {
  const dt = Math.min(50, now - last); last = now;
  if (playing) {
    const p = playing.from + Math.max(0, now - playing.at) / 6500;
    setProgress(Math.min(1, p));
    if (p >= 1) stopPlay();
  }
  if (spinning && !drag && viewer.state.progress > 0.6) { viewer.state.yaw += dt * 0.00022; viewer.state.dirty = true; }
  if (viewer.state.dirty) viewer.frame();
  requestAnimationFrame(tick);
}

// Turning and zooming the toy.
let drag = null;
const touches = new Map();
const stage = $("stage");
stage.onpointerdown = (e) => { stage.setPointerCapture(e.pointerId); touches.set(e.pointerId, e); drag = { x: e.clientX, y: e.clientY }; spinning = false; };
stage.onpointermove = (e) => {
  if (!touches.has(e.pointerId) || !viewer) return;
  const s = viewer.state;
  if (touches.size === 2) {
    const other = [...touches.values()].find((t) => t.pointerId !== e.pointerId), was = touches.get(e.pointerId);
    s.zoom = Math.max(0.6, Math.min(3, (s.zoom * Math.hypot(e.clientX - other.clientX, e.clientY - other.clientY)) / Math.max(1, Math.hypot(was.clientX - other.clientX, was.clientY - other.clientY))));
  } else { s.yaw -= (e.clientX - drag.x) * 0.009; s.pitch = Math.max(-0.05, Math.min(1.5, s.pitch + (e.clientY - drag.y) * 0.007)); }
  touches.set(e.pointerId, e); drag = { x: e.clientX, y: e.clientY }; s.dirty = true;
};
stage.onpointerup = stage.onpointercancel = (e) => { touches.delete(e.pointerId); if (!touches.size) drag = null; };
stage.addEventListener("wheel", (e) => { if (!viewer || innerWidth <= 820) return; e.preventDefault(); viewer.state.zoom = Math.max(0.6, Math.min(3, viewer.state.zoom * Math.exp(-e.deltaY * 0.0012))); viewer.state.dirty = true; }, { passive: false });

// Making a toy.
const mode = () => document.querySelector("[name=mode]:checked").value;
document.querySelectorAll("[name=mode]").forEach((r) => (r.onchange = () => { $("wish").placeholder = mode() === "new" ? "Our dog Biscuit, a sausage dog in a red scarf" : "Give it a party hat and longer arms"; }));
$("copy").onclick = () => copy(mode() === "change" && current ? changePrompt($("wish").value, current.recipe) : chatPrompt($("wish").value), "Copied. Now paste it into your AI.");
$("fix").onclick = () => copy(fixPrompt(problems, failedText || current?.recipe), "Copied. Paste it into the same chat.");
let typing;
function readAnswer() {
  const value = $("answer").value;
  if (!value.trim()) { showTrouble("", []); return; }
  if (open(value)) { history.replaceState(null, "", location.pathname + location.search); if (!problems.length) { toast(`${current.toy.name} is ready to print.`); if (innerWidth <= 820) scrollTo({ top: 0, behavior: calm ? "auto" : "smooth" }); } }
}
$("answer").addEventListener("paste", () => setTimeout(readAnswer));
$("answer").addEventListener("input", (e) => { clearTimeout(typing); if (e.inputType !== "insertFromPaste") typing = setTimeout(readAnswer, 700); });

$("paper").onchange = () => { if (current) open(current.recipe, { play: false, shelf: [...$("shelf").children].find((b) => b.getAttribute("aria-current") === "true")?.dataset.key }); };
$("pdf").onclick = () => {
  if (!current) return;
  const a = document.createElement("a"), url = URL.createObjectURL(new Blob([pdfOf(current)], { type: "application/pdf" }));
  a.href = url; a.download = `${current.toy.name.toLowerCase().normalize("NFD").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "paper-toy"}.pdf`;
  document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 60000);
  toast("Print it at 100% (actual size).");
};

// A shared link holds the whole toy after the #, which browsers never send to a server.
const squeeze = async (stream, bytes) => new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(stream)).arrayBuffer());
async function pack(recipe) {
  const z = await squeeze(new CompressionStream("deflate-raw"), new TextEncoder().encode(JSON.stringify(recipe)));
  return btoa(String.fromCharCode(...z)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
async function unpack(s) {
  const bytes = Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
  // A small link can unpack into gigabytes, so stop as soon as it is longer than any recipe.
  const reader = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("deflate-raw")).getReader(), decoder = new TextDecoder();
  let out = "";
  for (let part; !(part = await reader.read()).done;) {
    out += decoder.decode(part.value, { stream: true });
    if (out.length > 200000) { reader.cancel(); throw new Error("too long"); }
  }
  return out + decoder.decode();
}
const online = location.protocol.startsWith("http");
$("share").textContent = online ? "Copy a link to this toy" : "Copy this toy to send to a friend";
$("share").onclick = async () => {
  if (!current) return;
  if (!online) return copy(JSON.stringify(current.recipe, null, 2), "Copied. Your friend can paste it into step 2.");
  copy(`${location.origin}${location.pathname}#toy=${await pack(current.recipe)}`, "Link copied. It opens with this toy.");
};
async function fromLink() {
  const m = location.hash.match(/^#toy=([\w-]+)/);
  if (!m) return false;
  try { if (m[1].length > 60000) throw new Error("too long"); return open(await unpack(m[1]), { link: true }); } catch { showTrouble("This link is broken", ["Part of the link is missing. Ask for it again, or start a new toy."], false); return false; }
}
addEventListener("hashchange", fromLink);

for (const [key, recipe] of Object.entries(EXAMPLES)) {
  const b = document.createElement("button"); b.dataset.key = key;
  b.innerHTML = pictureSvg(build(recipe).toy, 66, 60, { line: false });
  b.append(recipe.short ?? recipe.name);
  b.onclick = () => { history.replaceState(null, "", location.pathname + location.search); $("answer").value = ""; open(recipe, { shelf: key }); };
  $("shelf").append(b);
}
if (/^en-(US|CA)$|^es-(MX|US)$|^fr-CA$/.test(navigator.language)) $("paper").value = "letter";
stopPlay(); insets();
const given = document.getElementById("toy-recipe"); // set when an AI agent saved this page with a toy inside
if (!(await fromLink())) { if (given) open(given.textContent); else { const [k, r] = Object.entries(EXAMPLES)[0]; open(r, { shelf: k }); } }
if (viewer) requestAnimationFrame(tick);
window.snipfold = { viewer, open, setProgress, stopPlay, still: () => { spinning = false; stopPlay(); } };
