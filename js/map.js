/* Ready for El Niño: map of charging centers, shelters, sandbags and live conditions.
   Places live in data/places.json. Live layers come from js/live.js. Uses Leaflet 1.9.4 from cdnjs.
   Exposes window.ElNinoMap for js/near.js ("What's near you?").
   Note: Leaflet's global is `L`, so nothing here may be named L. */
window.ElNinoMap = (() => {
/* Optional: paste a Mapbox PUBLIC token (starts with pk.) to use Mapbox's outdoors basemap.
   Leave empty to use the free OpenStreetMap basemap. Restrict the token to your GitHub Pages address. */
const MAPBOX_TOKEN = "";
const FLOOD_EXPORT = "https://hazards.fema.gov/arcgis/rest/services/public/NFHL/MapServer/export";
const FLOOD_MIN_ZOOM = 14;
const RADAR_WMS = "https://mapservices.weather.noaa.gov/eventdriven/services/radar/radar_base_reflectivity/MapServer/WMSServer";
const HOME = {center: [37.675, -122.085], zoom: 12};

/* ---------- Icons (white glyphs on a colored circle or pin) ---------- */
const G = {
  c: '<path d="M13.5 2 5 13.5h6.2L10 22l9-12h-6.4L13.5 2Z"/>',
  s: '<path d="M12 3 2.5 11.2H5V20h5.2v-5.6h3.6V20H19v-8.8h2.5L12 3Z"/>',
  b: '<rect x="2.5" y="13.5" width="9" height="6.5" rx="3.2"/><rect x="12.5" y="13.5" width="9" height="6.5" rx="3.2"/><rect x="7.5" y="6.5" width="9" height="6.5" rx="3.2"/>',
  outages: '<path d="M8.5 3v4.5M15.5 3v4.5M5.5 8h13v3a6.5 6.5 0 0 1-13 0V8ZM12 17.5V21" fill="none" stroke="#fff" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/><path d="M3.5 20.5 20.5 3.5" stroke="#fff" stroke-width="2.4" stroke-linecap="round"/>',
  closures: '<rect x="4.5" y="10.4" width="15" height="3.2" rx="1.6"/>',
  alerts: '<path d="M12 3.5 2.5 20.5h19L12 3.5Z"/><path d="M12 10v5M12 17.6v.2" style="stroke:var(--c)" stroke-width="2.3" stroke-linecap="round"/>',
  radar: '<circle cx="12" cy="12" r="2.6"/><path d="M12 5.5a6.5 6.5 0 1 1-6.5 6.5M12 2a10 10 0 1 1-10 10" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round"/>',
  flood: '<path d="M2.5 9.5c2.4-2 4.6-2 7 0s4.6 2 7 0 3.6-1.6 5 0M2.5 15.5c2.4-2 4.6-2 7 0s4.6 2 7 0 3.6-1.6 5 0" fill="none" stroke="#fff" stroke-width="2.3" stroke-linecap="round"/>',
  you: '<circle cx="12" cy="9" r="3.6"/><path d="M5 20.5a7 7 0 0 1 14 0Z"/>'
};
const COL = {c: "#2a8a64", s: "#3d64c8", b: "#d48a00", radar: "#2f8fd8", alerts: "#c3342a", closures: "#c3342a", outages: "#2b2b2b", flood: "#4a6fd0", you: "#1a2d5a"};
const glyph = k => `<svg viewBox="0 0 24 24" fill="#fff" aria-hidden="true">${G[k]}</svg>`;
const badge = (k, extra = "") => `<span class="ico-badge ${extra}" style="--c:${COL[k]}">${glyph(k)}</span>`;

const LY = [
  {k: "c", n: "Charging centers", on: 1},
  {k: "s", n: "Shelters", on: 1},
  {k: "b", n: "Sandbags", on: 0},
  {k: "radar", n: "Live radar", on: 1},
  {k: "alerts", n: "Weather alerts", on: 1},
  {k: "closures", n: "Road closures", on: 1},
  {k: "outages", n: "Power outages", on: 0},
  {k: "flood", n: "Flood zones", on: 0}
];
const t = I18N.t, f = I18N.f;
const st = {}; LY.forEach(l => st[l.k] = !!l.on);
const esc = s => String(s).replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"})[c]);
const $ = id => document.getElementById(id);
const lay = $("layers"), plist = $("plist"), msg = $("mapmsg"), alertsEl = $("alerts");

let P = [];   // places, from data/places.json
const kinds = p => [p.charging && t("Charging"), p.shelter && t("Shelter"), p.sandbags && t("Sandbags")].filter(Boolean).join(" · ");
const vis = p => (p.charging && st.c) || (p.shelter && st.s) || (p.sandbags && st.b);
const hasPin = p => typeof p.lat === "number" && typeof p.lng === "number";
/* Which icon a place gets, given the layers that are on (a center that's both shows as a shelter with a bolt) */
function look(p) {
  const c = p.charging && st.c, s = p.shelter && st.s;
  if (c && s) return {k: "s", combo: true};
  if (s) return {k: "s"};
  if (c) return {k: "c"};
  return {k: "b"};
}
const pinHTML = (k, combo) => `<div class="pin${combo ? " combo" : ""}" style="--c:${COL[k]}">${glyph(k)}${combo ? `<span class="pin-bolt">${glyph("c")}</span>` : ""}</div>`;
const pinIcon = (k, combo) => L.divIcon({className: "pin-wrap", html: pinHTML(k, combo), iconSize: [32, 32], iconAnchor: [16, 40], popupAnchor: [0, -36]});

lay.innerHTML = LY.map(l => `<button class="lyr" data-k="${l.k}" aria-pressed="${!!l.on}">${badge(l.k)}${t(l.n)}</button>`).join("");
/* Official pages that say which sites are open: shown with every place so people check before they go */
const OFFICIAL = {charging: "https://haywardrec.org/2068/Find-a-Charging-Center-During-Rolling-Bl", shelter: "https://haywardrec.org/2109/EmergencyDisaster-Shelters"};
const officialLinks = p => [p.charging && [OFFICIAL.charging, t("Official charging list")], p.shelter && [OFFICIAL.shelter, t("Official shelter list")], p.sandbags && p.source && [p.source, t("Official sandbag info")]]
  .filter(Boolean).map(([u, l]) => `<a href="${u}" target="_blank" rel="noopener">${l}</a>`).join(" · ");
const dirURL = a => "https://www.google.com/maps/dir/?api=1&destination=" + encodeURIComponent(a);
const popHTML = p => `<div class="pop"><b>${esc(f(p, "name"))}</b><span class="pop-k">${kinds(p)}</span>${esc(p.address)}${p.note ? `<br><small>${esc(f(p, "note"))}</small>` : ""}<small class="pop-off">${t("Not always open. Check before you go:")} ${officialLinks(p)}</small><a class="pop-go" href="${dirURL(p.address)}" target="_blank" rel="noopener">${t("Directions")}</a></div>`;
function drawList() {
  const n = P.length, c = document.getElementById("plistCount"); if (c) c.textContent = n === 1 ? t("1 place") : t("{n} places", {n});
  plist.innerHTML = P.map((p, i) => { const lk = p.charging && p.shelter ? {k: "s", combo: true} : {k: p.shelter ? "s" : p.charging ? "c" : "b"};
    return `<button class="pl-i" data-i="${i}">${badge(lk.k, lk.combo ? "combo" : "")}<div><b>${esc(f(p, "name"))}</b><span>${esc(p.address.replace(/, CA \d+$/, ""))} · ${kinds(p)}${hasPin(p) ? "" : " · " + t("Find in maps")}</span></div></button>`; }).join("");
}

let map = null, marks = [], radar, radarKey, flood, floodKey, showFloodKey = () => {}, alertLayer, closureLayer, outageLayer, youMark = null;
let readyResolve; const ready = new Promise(r => readyResolve = r);
function flyToPlace(i) {
  const p = P[i];
  if (!map || !hasPin(p)) { window.open("https://www.google.com/maps/search/?api=1&query=" + encodeURIComponent(p.address), "_blank"); return; }
  if (!vis(p)) { // turn its layer on so the pin shows
    const k = p.charging ? "c" : p.shelter ? "s" : "b"; st[k] = true;
    lay.querySelector(`[data-k="${k}"]`).setAttribute("aria-pressed", "true"); drawList(); apply();
  }
  map.flyTo([p.lat, p.lng], 15); marks[i].openPopup();
}
plist.addEventListener("click", e => { const b = e.target.closest(".pl-i"); if (b) flyToPlace(+b.dataset.i); });
lay.addEventListener("click", e => {
  const b = e.target.closest(".lyr"); if (!b) return; const k = b.dataset.k;
  st[k] = !st[k]; b.setAttribute("aria-pressed", st[k]); drawList(); apply();
});
function apply() {
  alertsEl.style.display = st.alerts ? "" : "none"; if (!map) return;
  P.forEach((p, i) => { const m = marks[i]; if (!m) return; if (vis(p)) { const lk = look(p); m.setIcon(pinIcon(lk.k, lk.combo)); m.addTo(map); } else m.remove(); });
  if (radarKey) st.radar ? radarKey.addTo(map) : radarKey.remove();
  showFloodKey(st.flood);
  [[radar, "radar"], [flood, "flood"], [alertLayer, "alerts"], [closureLayer, "closures"], [outageLayer, "outages"]].forEach(([l, k]) => { if (!l) return; st[k] ? l.addTo(map) : l.remove(); });
}

/* ---------- Live layers. Data comes from js/live.js (ElNinoLive) ---------- */
const when = t => new Date(t).toLocaleString(I18N.locale, {weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit"});

/* Weather alerts: list under the map, shapes on the map.
   Tap an alert to show only its area on the map, zoom to it, and read the Weather Service's full text. */
let lastAlerts = [], selAlert = null;
const zoneCache = new Map();
const tShort = t => new Date(t).toLocaleString(I18N.locale, {weekday: "short", hour: "numeric", minute: "2-digit"});
const paras = s => esc(s || "").split(/\n\s*\n/).map(p => `<p>${p.replace(/\n/g, " ")}</p>`).join("");
function groupAlerts() {
  const by = new Map();
  lastAlerts.forEach(f => { const p = f.properties, end = p.ends || p.expires;
    const g = by.get(p.event) || {event: p.event, feats: [], end: null};
    g.feats.push(f); if (end && (!g.end || new Date(end) > new Date(g.end))) g.end = end; by.set(p.event, g); });
  return [...by.values()];
}
function alertDetail(g) {
  return `<div class="al-detail" id="alDetail">${g.feats.map(f => { const p = f.properties; return `
    <div class="al-one"><b>${esc(p.headline || p.event)}</b>
     ${p.areaDesc ? `<p class="al-area"><span>${t("Where:")}</span> ${esc(p.areaDesc)}</p>` : ""}
     ${paras(p.description)}
     ${p.instruction ? `<div class="al-do"><span>${t("What to do")}</span>${paras(p.instruction)}</div>` : ""}
    </div>`; }).join("")}
    <p class="al-src">${esc(t("Official text from the National Weather Service, {s}.", {s: g.feats[0].properties.senderName || "San Francisco Bay Area"}))} <a href="https://www.weather.gov/mtr/" target="_blank" rel="noopener">weather.gov/mtr</a></p>
   </div>`;
}
function showAlerts(list, err, fit = false) {
  if (err) { alertsEl.innerHTML = `<div class="al ok">${t("Live weather alerts couldn't load just now. Check")} <a href="https://www.weather.gov/mtr/" target="_blank" rel="noopener">weather.gov/mtr</a>.</div>`; return; }
  if (list) lastAlerts = list;
  const groups = groupAlerts();
  if (selAlert && !groups.some(g => g.event === selAlert)) selAlert = null;
  alertsEl.innerHTML = groups.length
    ? `<p class="al-hint">${t("Tap an alert to see where it applies and what it says.")}</p>` + groups.map(g => {
        const on = g.event === selAlert;
        return `<button type="button" class="al${on ? " on" : ""}" data-ev="${esc(g.event)}" aria-expanded="${on}">${badge("alerts")}<b>${esc(t(g.event))}</b>${g.end ? `<small>${esc(t("until {t}", {t: tShort(g.end)}))}</small>` : ""}<span class="al-chev" aria-hidden="true">${t(on ? "Hide" : "Details")}</span></button>${on ? alertDetail(g) : ""}`;
      }).join("")
      + `<p class="al-more">${t("Weather alerts for the Eden Area from the")} <a href="https://www.weather.gov/mtr/" target="_blank" rel="noopener">${t("National Weather Service")}</a>.</p>`
    : `<div class="al ok">${t("No active weather alerts for the Eden Area right now. Checked {t}.", {t: new Date().toLocaleTimeString(I18N.locale, {hour: "numeric", minute: "2-digit"})})}</div>`;
  drawAlertShapes(fit);
}
alertsEl.addEventListener("click", e => {
  const b = e.target.closest("button.al"); if (!b) return;
  selAlert = selAlert === b.dataset.ev ? null : b.dataset.ev;
  if (!selAlert && map) map.flyTo(HOME.center, HOME.zoom, {duration: .8});
  if (selAlert && !st.alerts) { st.alerts = true; lay.querySelector('[data-k="alerts"]').setAttribute("aria-pressed", "true"); apply(); }
  showAlerts(null, null, true);
  alertsEl.querySelector("button.al.on")?.focus();
});
async function drawAlertShapes(fit) {
  if (!alertLayer) return;
  // One shape per forecast zone. With an alert selected, only its zones are drawn, strongly.
  const feats = [], zones = new Map();
  for (const f of lastAlerts) {
    const ev = f.properties.event;
    if (selAlert && ev !== selAlert) continue;
    if (f.geometry) { feats.push({...f, properties: {event: ev}}); continue; }
    for (const z of (f.properties.affectedZones || []).slice(0, 15)) {
      if (!zones.has(z)) zones.set(z, new Set());
      zones.get(z).add(ev);
    }
  }
  for (const [z, events] of zones) {
    if (!zoneCache.has(z)) { try { const r = await fetch(z); zoneCache.set(z, r.ok ? (await r.json()).geometry : null); } catch (e) { zoneCache.set(z, null); } }
    const g = zoneCache.get(z); if (g) feats.push({type: "Feature", geometry: g, properties: {event: [...events].join(", ")}});
  }
  alertLayer.clearLayers();
  alertLayer.options.style = selAlert ? {color: "#c3342a", weight: 3, dashArray: null, fillColor: "#e9604b", fillOpacity: .22} : {color: "#c3342a", weight: 2, dashArray: "4 4", fillOpacity: .05};
  feats.forEach(f => alertLayer.addData(f));
  if (fit && selAlert && feats.length && map) map.flyToBounds(alertLayer.getBounds().pad(0.05), {maxZoom: 12, duration: .8});
}
ElNinoLive.on("alerts", showAlerts);

/* County road closures and detours */
let lastClosures = null;
const closurePop = (p, kindEn) => { const kind = t(kindEn); return `<div class="pop"><b>${esc(p.street || kind)}</b><span class="pop-k" style="color:#c3342a">${kind}${p.reason ? " · " + esc(p.reason) : ""}${p.laneimpact ? " · " + esc(p.laneimpact) : ""}</span>${p.description ? esc(p.description) : ""}${p.endtime ? `<br><small>${esc(t("Until {t}", {t: when(p.endtime)}))}</small>` : ""}<small class="pop-src">${t("Source: Alameda County Public Works")}</small></div>`; };
function drawClosures() {
  if (!closureLayer || !lastClosures) return;
  closureLayer.clearLayers();
  L.geoJSON(lastClosures.detours, {style: {color: "#e8892b", weight: 4, dashArray: "6 6"}, onEachFeature: (f, l) => l.bindPopup(closurePop(f.properties, "Detour"))}).addTo(closureLayer);
  L.geoJSON(lastClosures.closures, {style: {color: "#c3342a", weight: 7, opacity: .9}, onEachFeature: (f, l) => l.bindPopup(closurePop(f.properties, "Closed"))}).addTo(closureLayer);
  // A "no entry" marker on each closure, since short closures are hard to see as lines
  lastClosures.closures.forEach(f => {
    const c = L.geoJSON(f).getBounds().getCenter();
    L.marker(c, {icon: L.divIcon({className: "pin-wrap", html: `<span class="ico-badge ico-lg" style="--c:${COL.closures}">${glyph("closures")}</span>`, iconSize: [26, 26]}), title: t("Road closed: {s}", {s: f.properties.street || ""})})
      .bindPopup(closurePop(f.properties, "Closed")).addTo(closureLayer);
  });
}
ElNinoLive.on("closures", (c, err) => { if (!err) { lastClosures = c; drawClosures(); } });

/* PG&E outages: PG&E's shaded outage area plus a dark badge (bigger for more customers).
   Outages under ElNinoLive.MAP_MIN_CUSTOMERS customers aren't drawn (they're still counted in "Live now"). */
let lastOutages = null, lastAreas = [];
const outagePop = p => `<div class="pop"><b>${t("Power outage")}</b><span class="pop-k">${t("{n} customers affected", {n: (+p.EST_CUSTOMERS || 0).toLocaleString(I18N.locale)})}</span>${p.OUTAGE_CAUSE ? esc(t("Cause: {s}", {s: p.OUTAGE_CAUSE.toLowerCase()})) + "<br>" : ""}${p.CREW_CURRENT_STATUS ? esc(p.CREW_CURRENT_STATUS) : ""}${p.CURRENT_ETOR ? `<br><small>${esc(t("Estimated back on: {t}", {t: when(p.CURRENT_ETOR)}))}</small>` : ""}<small class="pop-src">${esc(t("Source: PG&E outage map"))}</small></div>`;
function drawOutages() {
  if (!outageLayer || !lastOutages) return;
  outageLayer.clearLayers();
  L.geoJSON(lastAreas, {pane: "alertPane", style: {color: "#1f1f1f", weight: 1.5, dashArray: "3 3", fillColor: "#2b2b2b", fillOpacity: .28}, onEachFeature: (f, l) => l.bindPopup(outagePop(f.properties))}).addTo(outageLayer);
  L.geoJSON(lastOutages.filter(f => (+f.properties.EST_CUSTOMERS || 0) >= ElNinoLive.MAP_MIN_CUSTOMERS), {
    pointToLayer: (f, ll) => { const n = +f.properties.EST_CUSTOMERS || 1, s = Math.round(Math.min(40, 20 + Math.sqrt(n) * 1.3));
      return L.marker(ll, {icon: L.divIcon({className: "pin-wrap", html: `<span class="ico-badge outage" style="--c:${COL.outages};width:${s}px;height:${s}px">${glyph("outages")}</span>`, iconSize: [s, s]}), title: t("{n} customers without power", {n})}); },
    onEachFeature: (f, l) => l.bindPopup(outagePop(f.properties))
  }).addTo(outageLayer);
}
ElNinoLive.on("outages", (o, err) => { if (!err) { lastOutages = o; drawOutages(); } });
ElNinoLive.on("outageAreas", (a, err) => { if (!err) { lastAreas = a; drawOutages(); } });

/* "You are here" marker, used by js/near.js */
function showYou(lat, lng, label, fitTo = []) {
  if (!map) return;
  youMark?.remove();
  youMark = L.marker([lat, lng], {icon: L.divIcon({className: "pin-wrap", html: `<div class="pin you" style="--c:${COL.you}">${glyph("you")}</div>`, iconSize: [36, 36], iconAnchor: [18, 44], popupAnchor: [0, -40]}), zIndexOffset: 1000, title: t("You")})
    .bindPopup(`<div class="pop"><b>${esc(label)}</b></div>`).addTo(map);
  const b = L.latLngBounds([[lat, lng], ...fitTo]);
  map.flyToBounds(b.pad(0.25), {maxZoom: 15, duration: .8});
}
function clearYou() { youMark?.remove(); youMark = null; map?.flyTo(HOME.center, HOME.zoom); }

function initMap() {
  const css = document.createElement("link"); css.rel = "stylesheet"; css.href = "https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/leaflet.min.css"; document.head.appendChild(css);
  const js = document.createElement("script"); js.src = "https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/leaflet.min.js";
  js.onerror = () => { msg.textContent = t("The map couldn't load. The list beside it still works."); readyResolve(null); };
  js.onload = () => {
    msg.remove();
    const touch = matchMedia("(pointer:coarse)").matches;
    map = L.map("map", {scrollWheelZoom: false, dragging: !touch, tap: false, zoomControl: false}).setView(HOME.center, HOME.zoom);
    L.control.zoom({position: "topright"}).addTo(map);
    // "Whole area" button to get back after zooming in
    const home = L.control({position: "topright"});
    home.onAdd = () => { const b = L.DomUtil.create("button", "map-home"); b.type = "button"; b.title = t("Show the whole area"); b.setAttribute("aria-label", t("Show the whole area"));
      b.innerHTML = '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>';
      L.DomEvent.on(b, "click", e => { L.DomEvent.stop(e); map.flyTo(HOME.center, HOME.zoom); }); return b; };
    home.addTo(map);
    // Basemap in its own pane so CSS can soften it without touching radar or flood zones
    map.createPane("basePane").style.zIndex = 150;
    const base = MAPBOX_TOKEN.startsWith("pk.")
      ? L.tileLayer("https://api.mapbox.com/styles/v1/mapbox/outdoors-v12/tiles/{z}/{x}/{y}?access_token=" + MAPBOX_TOKEN, {pane: "basePane", tileSize: 512, zoomOffset: -1, maxZoom: 19, attribution: '© <a href="https://www.mapbox.com/about/maps/">Mapbox</a> © <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'})
      : L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {pane: "basePane", className: "osm-soft", maxZoom: 19, attribution: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'});
    base.addTo(map);
    map.attributionControl.setPrefix(false);
// FEMA flood zones (National Flood Hazard Layer, "Flood Hazard Zones" = layer 28), drawn by FEMA's REST export.
// FEMA only draws them from about zoom 14 in, so below that we show a "zoom in" button instead.
const FloodTiles = L.TileLayer.extend({getTileUrl(c) {
  const ts = this.getTileSize(), m = this._map;
  const a = L.CRS.EPSG3857.project(m.unproject([c.x * ts.x, c.y * ts.y], c.z)), b = L.CRS.EPSG3857.project(m.unproject([(c.x + 1) * ts.x, (c.y + 1) * ts.y], c.z));
  return `${FLOOD_EXPORT}?bbox=${a.x},${b.y},${b.x},${a.y}&bboxSR=3857&imageSR=3857&size=${ts.x},${ts.y}&layers=show:28&format=png32&transparent=true&f=image`;
}});
flood = new FloodTiles("", {tileSize: 512, minZoom: FLOOD_MIN_ZOOM, maxZoom: 19, opacity: .9, attribution: "Flood zones: FEMA"});
/* Map keys (radar, flood zones) fold into a small square button when tapped, and open again when the button is tapped.
   They start open; the choice is kept while the page is open, even when the layer is turned off and on. */
const keyFolded = {radar: false, flood: false};
const KEY_LABEL = {radar: ["Hide the radar key", "Show the radar key"], flood: ["Hide the flood zone key", "Show the flood zone key"]};
function decorateKey(d, kind) {
  d.querySelector(".key-min")?.remove(); d.querySelector(".key-ico")?.remove();
  d.insertAdjacentHTML("afterbegin", `<button type="button" class="key-min" aria-label="${t(KEY_LABEL[kind][0])}">–</button><button type="button" class="key-ico key-ico-${kind}" aria-label="${t(KEY_LABEL[kind][1])}"><i></i></button>`);
  d.classList.toggle("folded", keyFolded[kind]);
}
function foldableKey(d, kind) {
  d.classList.add("map-key");
  L.DomEvent.disableClickPropagation(d);
  d.addEventListener("click", e => {
    if (e.target.closest(".fk-zoom")) return;           // the "Zoom in" button does its own thing
    keyFolded[kind] = !d.classList.contains("folded");
    d.classList.toggle("folded", keyFolded[kind]);
    (keyFolded[kind] ? d.querySelector(".key-ico") : d.querySelector(".key-min"))?.focus({preventScroll: true});
  });
}
floodKey = L.control({position: "bottomleft"});
floodKey.onAdd = () => { const d = L.DomUtil.create("div", "flood-key"); foldableKey(d, "flood"); return d; };
const drawFloodKey = () => { const d = floodKey.getContainer(); if (!d || !st.flood) return;
  d.innerHTML = map.getZoom() < FLOOD_MIN_ZOOM
    ? `<button type="button" class="fk-zoom">${t("Zoom in to see flood zones")}</button>`
    : `<b><i class="fk-swatch"></i>${t("High risk: 1% or more chance of flooding a year")}</b><b><i class="fk-swatch fk-mod"></i>${t("Moderate risk: 0.2% chance a year")}</b><small>${t("FEMA flood zones. Labels show the zone (AE, VE = coastal waves) and flood elevation.")}</small>`;
  d.querySelector(".fk-zoom")?.addEventListener("click", () => map.setZoom(FLOOD_MIN_ZOOM));
  decorateKey(d, "flood"); };
map.on("zoomend", drawFloodKey);
showFloodKey = on => { if (on) { floodKey.addTo(map); drawFloodKey(); } else floodKey.remove(); };
    // Live radar straight from NOAA / National Weather Service (MRMS base reflectivity, updated every few minutes)
    radar = L.tileLayer.wms(RADAR_WMS, {layers: "1", format: "image/png", transparent: true, opacity: .7, attribution: "Radar: NOAA/NWS"});
    radarKey = L.control({position: "bottomleft"});
    radarKey.onAdd = () => { const d = L.DomUtil.create("div", "radar-key"); d.innerHTML = `<b>${t("Rain on radar")}</b><span class="rk-bar"></span><span class="rk-lbl"><i>${t("Light")}</i><i>${t("Heavy")}</i></span><small id="radarTime"></small>`; foldableKey(d, "radar"); decorateKey(d, "radar"); return d; };
    // Weather alert shapes sit in their own pane under the pins and closures, lightly tinted
    map.createPane("alertPane").style.zIndex = 350;
    alertLayer = L.geoJSON(null, {pane: "alertPane", style: {color: "#c3342a", weight: 2, dashArray: "4 4", fillOpacity: .05}, onEachFeature: (f, l) => l.bindPopup(`<div class="pop"><b>${esc(f.properties.event ? f.properties.event.split(", ").map(e => t(e)).join(", ") : t("Weather alert"))}</b><small class="pop-src">${t("Source: National Weather Service")}</small></div>`)});
    marks = P.map(p => hasPin(p) ? L.marker([p.lat, p.lng], {title: f(p, "name"), icon: pinIcon("c")}).bindPopup(popHTML(p)) : null);
    closureLayer = L.layerGroup(); outageLayer = L.layerGroup();
    apply(); drawAlertShapes(); drawClosures(); drawOutages();
    const stampRadar = () => { const rt = document.getElementById("radarTime"); if (rt) rt.textContent = t("Updated {t}. No color = no rain.", {t: new Date().toLocaleTimeString(I18N.locale, {hour: "numeric", minute: "2-digit"})}); };
    radar.on("load", stampRadar);
    setInterval(() => radar.setParams({t: Date.now()}), 5 * 60 * 1000);
    map.on("click focus", () => { map.scrollWheelZoom.enable(); map.dragging.enable(); });
    map.getContainer().addEventListener("mouseleave", () => map.scrollWheelZoom.disable());
    if (touch) { const h = L.control({position: "bottomleft"}); h.onAdd = () => { const d = L.DomUtil.create("div", "maphint"); d.textContent = t("Tap the map to move it"); return d; }; h.addTo(map); map.once("click", () => h.remove()); }
    readyResolve(map);
  };
  document.body.appendChild(js);
}

(window.ElNinoOpen || Promise.resolve()).then(() => fetch("data/places.json", {cache: "no-cache"})).then(r => r.json()).then(d => { P = d.places; drawList(); initMap(); })
  .catch(err => { console.error(err); msg.textContent = t("The map couldn't load. Try refreshing the page."); readyResolve(null); });

return {ready, places: () => P, hasPin, officialLinks, OFFICIAL, flyToPlace, showYou, clearYou, badge, glyph, COL, dirURL};
})();
