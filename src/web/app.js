import { build, pdfOf, pictureSvg } from "../core/index.js";
import { parseRecipe, RecipeError } from "../core/recipe.js";
import { chatPrompt, changePrompt, fixPrompt } from "../core/prompt.js";
import { createViewer } from "./viewer.js";
import { copyNow, send, shelfOf, chatTrip } from "./trip.js";
import { EXAMPLES } from "./examples.js";

const $ = (id) => document.getElementById(id);
const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
let current = null, problems = [], failed = null, playing = null, spinning = !calm;

let viewer = null;
try { viewer = createViewer($("stage")); } catch (e) { console.error(e); }
if (!viewer) { $("nogl").hidden = false; $("fold").hidden = true; }

function toast(message) {
  $("toast").textContent = message; $("toast").classList.add("on");
  clearTimeout(toast.timer); toast.timer = setTimeout(() => $("toast").classList.remove("on"), 3200);
}
const copy = async (value, done) => toast((await copyNow(value)) ? done : "Your browser didn't allow copying."), kept = shelfOf("snipfold");

function showTrouble(title, list, fixable = true) {
  const again = /^That isn/.test(title); if (again) list = ["This looks like ordinary chat. If your AI asked you something, answer it there first. Then copy its whole answer and paste it here. If it only chatted, send my request again."];
  $("fix").textContent = again ? "Copy my request again" : "Copy a fix request for my AI"; $("fix").dataset.again = again ? "1" : "";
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
    failed = link ? null : input;
    showTrouble(typeof input === "string" && !/\{\s*["\u201c\u201d]/.test(input) ? "That isn't a toy yet" : "Your AI slipped up. Send it this:", e instanceof RecipeError ? e.problems : ["snipfold couldn't build this toy. Ask your AI for a simpler version."], !link); // no fix request around text a stranger wrote
    return false;
  }
  current = { recipe, link, ...made }; failed = null;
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
const travel = chatTrip({ shelf: kept, say: toast, request: () => (mode() === "change" && current ? changePrompt($("wish").value, current.recipe) : chatPrompt($("wish").value)), answer: (t) => { $("answer").value = t; readAnswer(); if (!$("trouble").hidden) $("trouble").scrollIntoView({ block: "center" }); } });
$("fix").onclick = () => travel.leave($("fix").dataset.again ? chatPrompt($("wish").value) : fixPrompt(problems, failed ?? current?.recipe));
let typing;
function readAnswer() {
  const value = $("answer").value;
  if (!value.trim()) { showTrouble("", []); return; }
  if (travel.own(value)) return;
  if (open(value)) { travel.home(!problems.length); if (!problems.length) { kept.keep({ name: current.toy.name, text: value }); showMine("mine0"); } history.replaceState(null, "", location.pathname + location.search); if (!problems.length) { toast(`${current.toy.name} is ready to print.`); if (innerWidth <= 820) scrollTo({ top: 0, behavior: calm ? "auto" : "smooth" }); } }
}
$("answer").addEventListener("paste", () => setTimeout(readAnswer));
$("answer").addEventListener("input", (e) => { clearTimeout(typing); if (e.inputType !== "insertFromPaste") typing = setTimeout(readAnswer, 700); });

$("paper").onchange = () => { if (current && !failed) open(current.recipe, { play: false, link: current.link, shelf: [...$("shelf").children].find((b) => b.getAttribute("aria-current") === "true")?.dataset.key }); };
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
if (!online) $("share").textContent = "Copy this toy to send to a friend";
$("share").onclick = async () => {
  if (!current) return;
  if (!online) return send({ title: document.title, text: JSON.stringify(current.recipe, null, 2), copied: "Copied. Your friend can paste it into step 2.", say: toast });
  send({ title: document.title, url: `${location.origin}${location.pathname}#toy=${await pack(current.recipe)}`, copied: "Link copied. It opens with this toy.", say: toast });
};
async function fromLink() {
  const m = location.hash.match(/^#toy=([\w-]+)/);
  if (!m) return false;
  try { if (m[1].length > 60000) throw new Error("too long"); return open(await unpack(m[1]), { link: true }); } catch { showTrouble("This link is broken", ["Part of the link is missing. Ask for it again, or start a new toy."], false); return false; }
}
addEventListener("hashchange", fromLink);

// Your own come first. They are kept in this browser only.
function showMine(now = "") {
  $("shelf").querySelectorAll("[data-mine]").forEach((b) => b.remove()); $("forget").hidden = !kept.list().length && !kept.wish;
  const at = $("shelf").querySelector("button:not(#begin)"); if (now) for (const b of $("shelf").children) b.setAttribute("aria-current", "false");
  kept.list().filter((o) => typeof o.text === "string" && typeof o.name === "string").forEach((o, i) => {
    let art; try { art = pictureSvg(build(parseRecipe(o.text)).toy, 66, 60, { line: false }); } catch { return; }
    const b = document.createElement("button"), key = `mine${i}`; b.dataset.key = b.dataset.mine = key; b.title = o.name; b.innerHTML = art; b.append(Object.assign(document.createElement("small"), { textContent: o.name })); b.setAttribute("aria-current", String(key === now));
    b.onclick = () => { history.replaceState(null, "", location.pathname + location.search); $("answer").value = ""; open(o.text, { shelf: key }); }; $("shelf").insertBefore(b, at);
  });
}
$("forget").onclick = () => { kept.clear(); $("wish").value = ""; travel.home(); showMine(); travel.clean(); toast("Forgotten. Nothing of yours is kept here now."); };
for (const [key, recipe] of Object.entries(EXAMPLES)) {
  const b = document.createElement("button"); b.dataset.key = key;
  b.innerHTML = pictureSvg(build(recipe).toy, 66, 60, { line: false });
  b.append(recipe.short ?? recipe.name);
  b.onclick = () => { history.replaceState(null, "", location.pathname + location.search); $("answer").value = ""; open(recipe, { shelf: key }); };
  $("shelf").append(b);
}
// On a phone the first screen starts with a way to make your own.
{ const b = document.createElement("button"); b.id = "begin"; b.append(Object.assign(document.createElement("span"), { textContent: "+" }), "Make your own"); b.onclick = () => { $("wish").scrollIntoView({ block: "center" }); $("wish").focus({ preventScroll: true }); }; $("shelf").prepend(b); }
showMine();
if (/^en-(US|CA)$|^es-(MX|US)$|^fr-CA$/.test(navigator.language)) $("paper").value = "letter";
stopPlay(); insets();
const given = document.getElementById("toy-recipe"); // set when an AI agent saved this page with a toy inside
if (!(await fromLink())) { if (given) open(given.textContent); else { const [k, r] = Object.entries(EXAMPLES)[0]; open(r, { shelf: k }); } }
if (viewer) requestAnimationFrame(tick);
window.snipfold = { viewer, open, setProgress, stopPlay, still: () => { spinning = false; stopPlay(); } };
