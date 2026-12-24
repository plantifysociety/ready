/* Ready for El Niño: page behavior.
   Content lives in data/links.json and data/checklist.json; edit those, not this file. */
(() => {
const $ = id => document.getElementById(id);
const esc = s => String(s).replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"})[c]);
const getJSON = url => fetch(url, {cache: "no-cache"}).then(r => { if (!r.ok) throw new Error(url + " " + r.status); return r.json(); });
const inFrame = self !== top;
const t = I18N.t, f = I18N.f;

/* ---------- Workshop recap folds open; links to #workshop open it first ---------- */
const wsBox = $("wsBox");
document.addEventListener("click", e => { if (e.target.closest('a[href="#workshop"]') && wsBox) wsBox.open = true; }, true);
if (location.hash === "#workshop" && wsBox) wsBox.open = true;

/* ---------- Embedding in Weebly: report height and scroll targets to the parent page ---------- */
function scrollToY(y) { inFrame ? parent.postMessage({elnino: "scroll", y}, "*") : scrollTo({top: y, behavior: "smooth"}); }
if (inFrame) {
  document.documentElement.classList.add("framed");
  const send = () => parent.postMessage({elnino: "height", h: Math.ceil(document.body.getBoundingClientRect().height)}, "*");
  new ResizeObserver(send).observe(document.body);
  addEventListener("load", send);
  document.addEventListener("click", e => {
    const a = e.target.closest('a[href^="#"]'); if (!a) return;
    const t = document.querySelector(a.getAttribute("href")); if (!t) return;
    e.preventDefault(); scrollToY(t.getBoundingClientRect().top + scrollY);
  });
}

/* ---------- Hero video: reduced motion, data saver (the pause button was removed Dec 22, 2026) ---------- */
const hero = document.querySelector(".hero"), vid = document.querySelector(".hero-video"), vt = $("vidToggle");
if (vid) {
  const still = matchMedia("(prefers-reduced-motion: reduce)").matches || navigator.connection?.saveData;
  const setBtn = paused => { if (!vt) return; vt.textContent = t(paused ? "Play" : "Pause"); vt.setAttribute("aria-pressed", paused); vt.setAttribute("aria-label", t(paused ? "Play background video" : "Pause background video")); };
  if (still) { vid.removeAttribute("autoplay"); vid.pause(); setBtn(true); }
  vid.addEventListener("play", () => setBtn(false));
  vid.addEventListener("pause", () => setBtn(true));
  vt?.addEventListener("click", () => vid.paused ? vid.play() : vid.pause());
  const last = [...vid.querySelectorAll("source")].pop();
  last?.addEventListener("error", () => { hero.classList.add("novideo"); vid.remove(); });
}

/* ---------- Compact view (?view=compact, for the Weebly embed) ----------
   Shows only the header, "Live now", the 911 note, three buttons and the disclaimer.
   - "See the full guide" and "Emergency safety" open the full page (no ?view=compact) in a new tab.
   - "Find help near you" shows just the map section here in the frame (and loads the map then); tap again to hide it.
   - Links to other hidden parts of the page open the full guide in a new tab at that section. */
const root = document.documentElement;
if (root.classList.contains("compact")) {
  // No background video in the compact view
  if (vid) { vid.removeAttribute("autoplay"); vid.querySelectorAll("source").forEach(s => s.remove()); vid.load(); }
  const fullURL = hash => { const u = new URL(location.href); u.searchParams.delete("view"); u.hash = hash || ""; return u.href; };
  document.querySelectorAll("#compactBar [data-full]").forEach(l => { l.href = fullURL(l.dataset.full); });
  const mapBtn = $("cbMap"), mapSec = $("charging");
  const showMap = on => {
    root.classList.toggle("map-open", on);
    mapBtn.setAttribute("aria-expanded", on);
    mapBtn.innerHTML = on ? `${t("Hide the map")} <span aria-hidden="true">▴</span>` : t("Find help near you");
    if (on) {
      window.ElNinoOpened?.();
      window.ElNinoMap?.ready.then(m => m && m.invalidateSize());
      // In the iframe, grow the frame first so the host page can scroll down to the map
      if (inFrame) parent.postMessage({elnino: "height", h: Math.ceil(document.body.getBoundingClientRect().height)}, "*");
      scrollToY(mapSec.getBoundingClientRect().top + scrollY - (inFrame ? 0 : 12));
    }
  };
  mapBtn.addEventListener("click", () => showMap(!root.classList.contains("map-open")));
  document.addEventListener("click", e => {
    const l = e.target.closest('a[href^="#"]'); if (!l) return;
    const hash = l.getAttribute("href");
    if (hash === "#charging") { e.preventDefault(); e.stopImmediatePropagation(); showMap(true); return; }
    const el = document.querySelector(hash);
    if (el && !mapSec.contains(el)) { e.preventDefault(); e.stopImmediatePropagation(); window.open(fullURL(hash), "_blank", "noopener"); }
  }, true);
}

/* ---------- Storm mode ---------- */
const stBtn = $("storm");
function storm(on) {
  document.body.classList.toggle("storm", on);
  stBtn.setAttribute("aria-pressed", on);
  stBtn.textContent = t(on ? "Exit storm mode" : "Storm mode");
  try { localStorage.setItem("en-storm", on ? "1" : ""); } catch (e) {}
}
stBtn.addEventListener("click", () => { storm(!document.body.classList.contains("storm")); spy(); scrollToY(document.querySelector(".bar").offsetTop); });
try { if (localStorage.getItem("en-storm")) storm(true); } catch (e) {}

/* ---------- Link sections ---------- */
const box = $("sections"), chips = $("chips");
function renderLinks(data) {
  const T = (I18N.lang === "es" && data.tags_es) || data.tags;
  box.innerHTML = data.sections.map((s, i) => `
   <section class="sec${s.links.some(x => x.urgent) ? "" : " calm"}" id="${esc(s.id)}" data-sec="${esc(s.id)}">
    <div class="sec-head"><span class="num" aria-hidden="true">${i + 1}</span><div><h2>${esc(f(s, "title"))}</h2><p>${esc(f(s, "about"))}</p></div></div>
    <div class="grid">${s.links.map(x => x.button ? `
     <div class="card has-btn${x.urgent ? " urgent" : ""}" data-g="${esc(x.tag)}">
      <span class="tag">${esc(T[x.tag] || x.tag)}</span><h3><a class="card-link" href="${esc(f(x, "url"))}" target="_blank" rel="noopener">${esc(f(x, "name"))}</a></h3><p>${esc(f(x, "about"))}</p>
      <a class="card-btn" href="${esc(f(x.button, "url"))}" target="_blank" rel="noopener">${esc(f(x.button, "label"))} ↗</a>
      <small>${esc(new URL(f(x, "url")).hostname.replace(/^www\./, ""))}</small></div>` : `
     <a class="card${x.urgent ? " urgent" : ""}" href="${esc(f(x, "url"))}" target="_blank" rel="noopener" data-g="${esc(x.tag)}">
      <span class="tag">${esc(T[x.tag] || x.tag)}</span><h3>${esc(f(x, "name"))}</h3><p>${esc(f(x, "about"))}</p>
      <small>${esc(new URL(f(x, "url")).hostname.replace(/^www\./, ""))}</small></a>`).join("")}
    </div></section>`).join("");
  // Sandbags, roads and the map sit right after Emergency safety
  $("emergency")?.after($("local"));
  // The prep checklist sits between Preparedness and Nature
  $("nature")?.before($("checklist"));
}

/* ---------- Section bar: jump links that scroll below the sticky bar, and highlight where you are ---------- */
const barEl = document.querySelector(".bar"), jumps = [...chips.querySelectorAll("a.chip")];
const barH = () => (inFrame ? 0 : (barEl ? barEl.offsetHeight : 0));
chips.addEventListener("click", e => {
  const a = e.target.closest("a.chip"); if (!a || inFrame) return;   // inside the iframe the page-wide handler scrolls the parent
  const t = document.querySelector(a.getAttribute("href")); if (!t) return;
  e.preventDefault();
  scrollToY(t.getBoundingClientRect().top + scrollY - barH() - 8);
  history.replaceState(null, "", a.getAttribute("href"));
});
/* On phones the links fold into a "Jump to" dropdown (CSS shows the toggle only on narrow screens) */
const jt = $("jumpToggle");
const setMenu = open => { barEl.classList.toggle("menu-open", open); jt.setAttribute("aria-expanded", String(open)); };
jt.addEventListener("click", () => setMenu(!barEl.classList.contains("menu-open")));
chips.addEventListener("click", e => { if (e.target.closest("a.chip")) setMenu(false); });
document.addEventListener("click", e => { if (barEl.classList.contains("menu-open") && !barEl.contains(e.target)) setMenu(false); });
document.addEventListener("keydown", e => { if (e.key === "Escape" && barEl.classList.contains("menu-open")) { setMenu(false); jt.focus(); } });
let spyQueued = false;
function spy() {
  spyQueued = false;
  let cur = null; const stormOn = document.body.classList.contains("storm");
  jumps.forEach(a => {
    const t = document.querySelector(a.getAttribute("href"));
    a.hidden = !t || (stormOn && t.classList.contains("calm"));   // storm mode hides the quieter sections, so hide their links too
    if (t && !a.hidden && t.getBoundingClientRect().top - barH() - 40 <= 0) cur = a;
  });
  jumps.forEach(a => a === cur ? a.setAttribute("aria-current", "true") : a.removeAttribute("aria-current"));
  $("jumpCur").textContent = cur ? cur.textContent : t("a section");
}
if (!inFrame) addEventListener("scroll", () => { if (!spyQueued) { spyQueued = true; requestAnimationFrame(spy); } }, {passive: true});


/* ---------- Prep checklist (ticks saved in this browser, by item id) ---------- */
const ck = $("chks");
// Ticks saved before Dec 2026 were stored by position ("c0", "c1"…); this maps the old positions to ids.
const OLD_CHECK_IDS = ["ac-alert", null, "sandbags", "gutters", "charge", "go-bag", "contacts", "photos", "flood-risk", null, null, null, "radio"];
function loadChecks() {
  try {
    const now = localStorage.getItem("en-checks2"); if (now) return JSON.parse(now);
    const old = JSON.parse(localStorage.getItem("en-checks") || "{}"), o = {};
    Object.keys(old).forEach(k => { const id = OLD_CHECK_IDS[+k.slice(1)]; if (id) o[id] = 1; });
    return o;
  } catch (e) { return {}; }
}
function renderChecklist(items) {
  const saved = loadChecks();
  ck.innerHTML = items.map((c, i) => { const id = typeof c === "string" ? "item" + i : c.id, text = typeof c === "string" ? c : f(c, "text");
    return `<label class="chk"><input type="checkbox" id="chk-${esc(id)}" data-id="${esc(id)}"${saved[id] ? " checked" : ""}><span>${esc(text)}</span></label>`; }).join("");
  prog();
}
function prog() {
  const all = ck.querySelectorAll("input"), d = [...all].filter(x => x.checked).length;
  $("pbar").style.width = (all.length ? d / all.length * 100 : 0) + "%";
  $("pcount").textContent = t("{d} of {n} done", {d, n: all.length});
  const o = {}; all.forEach(x => { if (x.checked) o[x.dataset.id] = 1; });
  try { localStorage.setItem("en-checks2", JSON.stringify(o)); } catch (e) {}
}
ck.addEventListener("change", prog);
$("reset").addEventListener("click", () => { ck.querySelectorAll("input").forEach(x => x.checked = false); prog(); });

/* ---------- Lightbox (field guide) ----------
   Opens a <dialog> with page images. Inside the Weebly iframe a fixed dialog would land somewhere in the
   tall frame, so there the PDF opens in a new tab instead. */
document.querySelectorAll("[data-lightbox]").forEach(btn => btn.addEventListener("click", () => {
  const dlg = $(btn.dataset.lightbox); if (!dlg) return;
  if (inFrame || !dlg.showModal) { const dl = dlg.querySelector(".lb-dl"); if (dl) window.open(dl.href, "_blank", "noopener"); return; }
  dlg.showModal(); document.documentElement.classList.add("lb-open"); dlg.dispatchEvent(new Event("lb-opened"));
  dlg.querySelector(".lb-close").focus();
}));
document.querySelectorAll("dialog.lightbox").forEach(dlg => {
  const view = dlg.querySelector(".lb-view"), tabs = [...dlg.querySelectorAll("[data-page]")], zoom = dlg.querySelector(".lb-zoom");
  let imgs = [...view.querySelectorAll("img")], cur = 0, count = imgs.length;
  // Paged guides (data-pages): one <img> that loads p1.jpg, p2.jpg ... from data-dir (data-dir-es on the Spanish page).
  const paged = dlg.dataset.pages ? +dlg.dataset.pages : 0;
  const es = I18N.lang === "es", dir = (es && dlg.dataset.dirEs) || dlg.dataset.dir;
  if (es) dlg.querySelectorAll("[data-href-es]").forEach(a => a.href = a.dataset.hrefEs);
  if (paged) count = paged;
  const src = i => `${dir}p${i + 1}.jpg`;
  const setZoom = on => { dlg.classList.toggle("zoomed", on); zoom.setAttribute("aria-pressed", on); zoom.textContent = t(on ? "Fit to screen" : "Zoom in"); };
  const show = i => {
    cur = (i + count) % count;
    if (paged) {
      const im = imgs[0]; im.src = src(cur); im.alt = t("Page {n} of {total}", {n: cur + 1, total: count});
      dlg.querySelector(".lb-count").textContent = t("Page {n} of {total}", {n: cur + 1, total: count});
      if (cur + 1 < count) new Image().src = src(cur + 1);   // get the next page ready
    } else imgs.forEach((im, k) => im.hidden = k !== cur);
    tabs.forEach((b, k) => b.setAttribute("aria-selected", k === cur));
    setZoom(false); view.scrollTo(0, 0);
  };
  tabs.forEach((b, i) => b.onclick = () => show(i));
  if (paged) {
    dlg.querySelector(".lb-prev").onclick = () => show(cur - 1);
    dlg.querySelector(".lb-next").onclick = () => show(cur + 1);
    dlg.addEventListener("lb-opened", () => { if (!imgs[0].getAttribute("src")) show(0); });
  }
  zoom.onclick = () => setZoom(!dlg.classList.contains("zoomed"));
  imgs.forEach(im => im.addEventListener("click", e => {   // tap the picture to zoom in on that spot
    if (dlg.classList.contains("zoomed")) return;
    const r = im.getBoundingClientRect(), fx = (e.clientX - r.left) / r.width, fy = (e.clientY - r.top) / r.height;
    setZoom(true); requestAnimationFrame(() => view.scrollTo(fx * im.offsetWidth - view.clientWidth / 2, fy * im.offsetHeight - view.clientHeight / 2));
  }));
  dlg.querySelectorAll("[data-close]").forEach(c => c.addEventListener("click", () => dlg.close()));
  dlg.addEventListener("click", e => { if (e.target === dlg) dlg.close(); });   // tap outside the box
  dlg.addEventListener("close", () => { document.documentElement.classList.remove("lb-open"); setZoom(false); });
  document.addEventListener("keydown", e => { if (dlg.open && (e.key === "ArrowRight" || e.key === "ArrowLeft")) show(cur + (e.key === "ArrowRight" ? 1 : -1)); });
});

/* ---------- Dated content (data/status.json) ----------
   Status boxes show from "from" through "until", then hide. After season.until the hero
   switches to the evergreen wording; after workshop_until the workshop recap hides.
   Add ?today=YYYY-MM-DD to the address to preview another date. */
const todayParam = new URLSearchParams(location.search).get("today");
const TODAY = /^\d{4}-\d{2}-\d{2}$/.test(todayParam || "") ? todayParam : (() => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; })();
const onOrBefore = day => !day || TODAY <= day;   // YYYY-MM-DD strings compare in date order
const onOrAfter = day => !day || TODAY >= day;
function applyDated(d) {
  // Hero wording
  const inSeason = onOrBefore(d.season?.until), words = inSeason ? d.season?.during : d.season?.after;
  if (words) {
    const ht = document.querySelector("#heroTitle .ht-main"), l = $("heroLede");
    if (ht && words.title) ht.textContent = f(words, "title").replace(/ (\S+)$/, "\u00a0$1");
    if (l && words.lede) l.textContent = f(words, "lede");
    if (words.pageTitle) document.title = f(words, "pageTitle");
  }
  // Workshop recap
  if (!onOrBefore(d.workshop_until)) {
    $("workshop")?.remove();
    const c2 = $("heroCta2"); if (c2) { c2.textContent = t("Find help near you"); c2.setAttribute("href", "#charging"); }
  }
  // Status strip
  const items = (d.status?.items || []).filter(x => onOrAfter(x.from) && onOrBefore(x.until));
  const sec = $("status"), grid = $("statusGrid");
  if (!sec || !grid) return;
  if (!items.length) { sec.hidden = true; return; }
  grid.innerHTML = items.map(x => `<div><b>${esc(f(x, "big"))}</b><span>${esc(f(x, "text"))}</span></div>`).join("") + (d.status.asof ? `<p class="asof">${esc(f(d.status, "asof"))}</p>` : "");
  sec.hidden = false;
}
getJSON("data/status.json").then(applyDated).catch(err => console.error(err));

/* ---------- Load data ---------- */
getJSON("data/links.json").then(renderLinks).then(spy).catch(err => {
  console.error(err);
  box.innerHTML = `<p class="loading">${t("The resource list couldn't load. Try refreshing the page. If you're opening this file directly from your computer, run a small local web server instead.")}</p>`;
});
getJSON("data/checklist.json").then(d => renderChecklist(d.items)).catch(err => console.error(err));
getJSON("data/partners.json").then(d => {
  $("logos").innerHTML = d.partners.map(p => `<li><a href="${esc(p.url)}" target="_blank" rel="noopener"${p.dark ? ' class="dark"' : ""}>
    <img src="${esc(p.logo)}" alt="" loading="lazy"><span>${esc(p.name)}</span></a></li>`).join("");
}).catch(err => { console.error(err); $("partners").classList.add("hide"); });
})();
