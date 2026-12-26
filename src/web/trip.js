// The trip to a chatbot and back: one tap out, one tap home, and nothing lost on the way.
// Everything is kept in this browser only. Private windows and blocked storage just forget.
const $ = (id) => document.getElementById(id);
const bare = (t) => String(t).replace(/[\u201c\u201d]/g, '"').replace(/\s+/g, "");
const flat = (t) => String(t).replace(/\s+/g, " ").trim();
let place = ""; // where a friend finds this page
export function shelfOf(app) {
  const home = document.querySelector("meta[name=home]")?.content; place = home ? `Open ${home}` : `Open ${app}.html in a browser (ask me for the file if you don't have it)`;
  let told = null; const name = `${app}:mine`, get = (k, or) => { try { return JSON.parse(localStorage.getItem(k)) ?? or; } catch { return or; } }, set = (k, v) => { try { v === null ? localStorage.removeItem(k) : localStorage.setItem(k, JSON.stringify(v)); } catch { /* the visitor's browser keeps nothing */ } };
  const list = () => { const l = get(name, []); return Array.isArray(l) ? l.filter((r) => r && typeof r === "object") : []; };
  return {
    list, keep(r) { const s = JSON.stringify(r); set(name, [r, ...list().filter((o) => JSON.stringify(o) !== s)].slice(0, 12)); },
    clear() { told = null; for (const k of ["mine", "wish", "away", "sent"]) set(`${app}:${k}`, null); },
    get wish() { const w = get(`${app}:wish`, ""); return typeof w === "string" ? w.slice(0, 600) : ""; }, set wish(v) { set(`${app}:wish`, v || null); },
    // How the last request starts, how long it is and how the example in it ends, so that it is never mistaken for the answer, even after a refresh.
    set sent(t) { const b = bare(t), all = flat(t), start = all.slice(0, 60); told = { start, size: all.length - all.lastIndexOf(start), end: b.slice(0, b.lastIndexOf("}") + 1).slice(-80) }; set(`${app}:sent`, told); },
    // Only what comes after the last copy of the request counts.
    // The request alone, or a copy of a chat in which no recipe comes after the request.
    isSent(t) {
      const s = told ?? get(`${app}:sent`, null), all = flat(t); if (!s || typeof s.start !== "string" || typeof s.end !== "string" || !s.start || !all.includes(s.start)) return false;
      const f = all.slice(all.lastIndexOf(s.start)), b = bare(f); if (f.length < s.size + 40) return true;
      const at = b.lastIndexOf(s.end); return !!s.end && at >= 0 && at === b.indexOf(s.end) && !b.slice(at + s.end.length).includes('{"');
    },
    // A trip is forgotten after an hour, so an old one never greets a new visit.
    get away() { return Date.now() - Number(get(`${app}:away`, 0)) < 36e5; }, set away(on) { set(`${app}:away`, on ? Date.now() : null); },
  };
}

// Copies during the tap itself. A new tab opens at once after it, and by then it would be too late.
export function copyNow(text) {
  const t = document.createElement("textarea"), was = document.activeElement; t.value = text; t.readOnly = true; t.style.cssText = "position:fixed;top:0;opacity:0;font-size:16px"; document.body.append(t); t.select(); t.setSelectionRange(0, text.length);
  let ok = false; try { ok = document.execCommand("copy"); } catch { /* tried below */ } t.remove(); was?.focus?.({ preventScroll: true });
  if (ok) return Promise.resolve(true); return navigator.clipboard ? navigator.clipboard.writeText(text).then(() => true, () => false) : Promise.resolve(false);
}

// still: the page says itself that it prints the old one.
export function chatTrip({ shelf, request, answer, say, still = false }) {
  let later, fix = null, bad = ""; const canPaste = !!navigator.clipboard?.readText, bar = $("welcome");
  const ask = document.querySelector(".ask"), usually = ask.textContent;
  const wait = (on) => { shelf.away = on; if (!on) { ask.textContent = usually; ask.classList.remove("told"); } document.body.classList.toggle("away", on); bar.hidden = !on; $("paste").hidden = !canPaste; };
  // While the bar is up on a phone, messages go inside it, so that nothing covers the page.
  const line = bar.querySelector("p"), usual = line.innerHTML, tell = (message) => { if (bar.hidden || innerWidth > 820) { say(message); return; } line.textContent = message; clearTimeout(later); later = setTimeout(() => { line.innerHTML = usual; }, 6000); };
  const tidy = () => { $("forget").hidden = !shelf.wish && !shelf.list().length; }; const list = $("trouble").querySelector(":scope > ul"); if (list) $("fix").before(list);
  const own = (text) => { if (!shelf.isSent(text)) { fix = null; return false; } tell("That's only your request. Send it to your AI, then copy what it says."); return true; };
  $("shelf")?.addEventListener("click", (e) => { if (!e.target.closest("#begin")) fix = null; }); $("forget").addEventListener("click", () => { fix = null; });
  // After "Copy a fix request" the chat buttons take the fix along, until the wish changes, an answer comes back or another example is opened.
  const wanted = () => (fix?.was === request() ? fix.text : request());
  const leave = async (text) => {
    const was = request(); fix = text === was ? null : { text, was };
    const ok = await copyNow(text); if (!ok) { say("Your browser didn't allow copying."); return; }
    wait(true); shelf.sent = text; ask.textContent = "Copied! Paste it into the chat and send it."; ask.classList.add("told");
    if (!$("trouble").hidden) { bad = $("answer").value; $("trouble").hidden = true; ask.scrollIntoView({ block: "center" }); }
  };
  document.querySelectorAll("[data-chat]").forEach((a) => a.addEventListener("click", () => leave(wanted())));
  $("copy").onclick = () => leave(wanted());
  $("wish").value = shelf.wish; $("wish").addEventListener("input", () => { shelf.wish = $("wish").value; tidy(); }); tidy();
  const byHand = (why) => { say(why); $("answer").scrollIntoView({ block: "center" }); $("answer").focus({ preventScroll: true }); };
  for (const b of document.querySelectorAll("[data-paste]")) b.onclick = async () => {
    if (!canPaste) { byHand("Hold your finger in the box, then choose Paste."); return; }
    let text; try { text = await navigator.clipboard.readText(); } catch { byHand("Paste it into this box."); return; }
    if (!text.trim()) { tell("Nothing is copied yet. Copy your AI's answer first."); return; }
    if (own(text)) return;
    answer(text);
  };
  // After "Forget" nothing of the visitor's stays on the screen either.
  const theirs = ["^=mine", "=blank", "=snow", "=hand", "=dice", "=draft"].map((k) => `:not([data-key${k}])`).join("");
  const clean = (changed = false) => { const box = $("answer").value.trim(); $("answer").value = ""; bad = ""; const shelf = $("shelf"), on = shelf?.querySelector(`[aria-current=true]${theirs}`); if (on && !changed && !box && $("trouble").hidden) return; const next = on ?? shelf?.querySelector(`[data-key]${theirs}`); (next?.querySelector("button") ?? next)?.click(); };
  // The examples can't be opened while a video is being made, so nothing is forgotten halfway.
  $("forget").addEventListener("click", (e) => { if (!$("film") || /^Save/.test($("film").textContent.trim())) return; e.stopImmediatePropagation(); say("Stop the video first. Then press Forget again."); }, true);
  // When the new answer has a mistake, the sheet that would be printed is still the old one.
  // An empty list of mistakes means the page has opened something that works since.
  for (const b of still ? [] : ["print", "printit", "now", "pdf", "save"].map($)) if (b?.tagName === "BUTTON") b.addEventListener("click", (e) => { const a = $("answer").value; if (!a.trim() || ($("trouble").hidden && (a !== bad || !$("trouble").querySelector("li")))) return; e.stopImmediatePropagation(); say($("trouble").hidden ? "Your new answer isn't fixed yet. Paste the fixed one first." : "Your new answer needs a fix first. See step 2."); }, true);
  $("later").onclick = () => wait(false);
  if (shelf.away) wait(true);
  // When an answer lands, the scene speaks for itself: no message covers it.
  return { home: (landed) => { wait(false); if (landed) fix = null; if (landed) { document.body.classList.add("landed"); addEventListener("click", () => { $("toast")?.classList.remove("on"); document.body.classList.remove("landed"); }, { capture: true, once: true }); /* what somebody taps next may answer */ setTimeout(() => document.body.classList.remove("landed"), 5000); } }, leave, own, clean };
}

// True where a tap can open the phone's own share menu.
const phone = () => !!navigator.share && matchMedia("(pointer: coarse)").matches;
for (const b of [$("share")]) if (b && phone() && /^Copy (a|the) link$/.test(b.textContent)) b.textContent = "Share";

// The phone's own share menu where there is one, and a copied link everywhere else.
export async function send({ title, url, text, copied, say }) {
  if (url && phone()) { try { await navigator.share({ title, url }); return; } catch (e) { if (e.name === "AbortError") return; } }
  // Without a link, say what this is and where it goes. The page finds its recipe in the middle of any text.
  say((await copyNow(url || `${title.replace(/[{}]/g, "")}\n${place}, then paste this whole message into step 2.\n\n${text}`)) ? copied : "Your browser didn't allow copying.");
}
