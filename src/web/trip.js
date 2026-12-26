// The trip to a chatbot and back: one tap out, one tap home, and nothing lost on the way.
// Everything is kept in this browser only. Private windows and blocked storage just forget.
const $ = (id) => document.getElementById(id);
const flat = (t) => String(t).replace(/\s+/g, " ").trim();
export function shelfOf(app) {
  const name = `${app}:mine`, get = (k, or) => { try { return JSON.parse(localStorage.getItem(k)) ?? or; } catch { return or; } }, set = (k, v) => { try { v === null ? localStorage.removeItem(k) : localStorage.setItem(k, JSON.stringify(v)); } catch { /* the visitor's browser keeps nothing */ } };
  const list = () => { const l = get(name, []); return Array.isArray(l) ? l.filter((r) => r && typeof r === "object") : []; };
  return {
    list, keep(r) { const s = JSON.stringify(r); set(name, [r, ...list().filter((o) => JSON.stringify(o) !== s)].slice(0, 12)); },
    clear() { for (const k of ["mine", "wish", "away", "sent"]) set(`${app}:${k}`, null); },
    get wish() { const w = get(`${app}:wish`, ""); return typeof w === "string" ? w.slice(0, 600) : ""; }, set wish(v) { set(`${app}:wish`, v || null); },
    // How the last request starts and how long it is, so that it is never mistaken for the answer, even after a refresh.
    // A copy of the whole chat starts the same way but is longer, and that one may hold the answer.
    set sent(t) { set(`${app}:sent`, { start: flat(t).slice(0, 60), size: flat(t).length }); },
    isSent(t) { const s = get(`${app}:sent`, null), f = flat(t); return !!s?.start && typeof s.start === "string" && f.startsWith(s.start) && f.length < s.size + 40; },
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

export function chatTrip({ shelf, request, answer, say }) {
  let later; const canPaste = !!navigator.clipboard?.readText, bar = $("welcome");
  const ask = document.querySelector(".ask"), usually = ask.textContent;
  const wait = (on) => { shelf.away = on; if (!on) { ask.textContent = usually; ask.classList.remove("told"); } document.body.classList.toggle("away", on); bar.hidden = !on; $("paste").hidden = !canPaste; };
  // While the bar is up on a phone, messages go inside it, so that nothing covers the page.
  const line = bar.querySelector("p"), usual = line.innerHTML, tell = (message) => { if (bar.hidden || innerWidth > 820) { say(message); return; } line.textContent = message; clearTimeout(later); later = setTimeout(() => { line.innerHTML = usual; }, 6000); };
  const tidy = () => { $("forget").hidden = !shelf.wish && !shelf.list().length; }; const list = $("trouble").querySelector(":scope > ul"); if (list) $("fix").before(list);
  const own = (text) => shelf.isSent(text) && (tell("That's your request, not the answer. Send it to your AI, then copy what it says."), true);
  const leave = async (text) => {
    const ok = await copyNow(text); if (!ok) { say("Your browser didn't allow copying."); return; }
    wait(true); shelf.sent = text; ask.textContent = "Copied! Paste it into the chat and send it."; ask.classList.add("told");
    if (!$("trouble").hidden) { $("trouble").hidden = true; ask.scrollIntoView({ block: "center" }); }
  };
  document.querySelectorAll("[data-chat]").forEach((a) => a.addEventListener("click", () => leave(request())));
  $("copy").onclick = () => leave(request());
  $("wish").value = shelf.wish; $("wish").addEventListener("input", () => { shelf.wish = $("wish").value; tidy(); }); tidy();
  const byHand = (why) => { say(why); $("answer").scrollIntoView({ block: "center" }); $("answer").focus({ preventScroll: true }); };
  for (const b of document.querySelectorAll("[data-paste]")) b.onclick = async () => {
    if (!canPaste) { byHand("Hold your finger in the box, then choose Paste."); return; }
    let text; try { text = await navigator.clipboard.readText(); } catch { byHand("Paste it into this box."); return; }
    if (!text.trim()) { tell("Nothing is copied yet. Copy your AI's answer first."); return; }
    if (own(text)) return;
    answer(text);
  };
  $("later").onclick = () => wait(false);
  if (shelf.away) wait(true);
  // When an answer lands, the scene speaks for itself: no message covers it.
  return { home: (landed) => { wait(false); if (landed) { document.body.classList.add("landed"); setTimeout(() => document.body.classList.remove("landed"), 5000); } }, leave, own };
}

// True where a tap can open the phone's own share menu.
const phone = () => !!navigator.share && matchMedia("(pointer: coarse)").matches;
for (const b of [$("share")]) if (b && phone() && /^Copy (a|the) link$/.test(b.textContent)) b.textContent = "Share";

// The phone's own share menu where there is one, and a copied link everywhere else.
export async function send({ title, url, text, copied, say }) {
  if (url && phone()) { try { await navigator.share({ title, url }); return; } catch (e) { if (e.name === "AbortError") return; } }
  say((await copyNow(url || text)) ? copied : "Your browser didn't allow copying.");
}
