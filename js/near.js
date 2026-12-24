/* Ready for El Niño: "What's near you?"
   Type an address (or use your location) to see the closest charging centers, shelters and
   sandbags, weather alerts at that spot, mapped hazards (Cal OES MyHazards layers),
   county road closures and PG&E outages nearby.
   The address goes only to OpenStreetMap's Nominatim geocoder (Photon as a backup). Nothing is stored. */
(() => {
const $ = id => document.getElementById(id);
const form = $("nearForm"), q = $("nearQ"), out = $("near"), meBtn = $("nearMe");
if (!form) return;
const esc = s => String(s).replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"})[c]);
const getJSON = (url, opt) => fetch(url, opt).then(r => { if (!r.ok) throw new Error(r.status + " " + url); return r.json(); });
const M = window.ElNinoMap;
const t = I18N.t, f = I18N.f;
const AREA_CENTER = [37.675, -122.085];
const MYHAZ = "https://services.arcgis.com/BLN4oKB0N1YSgvY8/arcgis/rest/services/MyHazards_Hazard_Areas/FeatureServer";
const CHARGING_NOTE = t("Centers open only when activated. Check AC Alert or call 510-881-6700 to see which are open.");

/* distance in miles */
function miles(a, b) {
  const R = 3958.8, r = x => x * Math.PI / 180, dLat = r(b[0] - a[0]), dLng = r(b[1] - a[1]);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(r(a[0])) * Math.cos(r(b[0])) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}
/* Scroll to the map; inside the Weebly iframe, ask the parent page to scroll (see embed-snippet.html) */
function toMap() {
  const el = document.getElementById("near").hidden ? document.getElementById("map") : document.getElementById("near");
  if (self !== top) parent.postMessage({elnino: "scroll", y: el.getBoundingClientRect().top + scrollY - 20}, "*");
  else { const bar = document.querySelector(".bar"); scrollTo({top: el.getBoundingClientRect().top + scrollY - (bar ? bar.offsetHeight : 0) - 12, behavior: "smooth"}); }
}
/* Fold the results down to the summary line (map shows right below), or open them again */
function setFold(folded) {
  const out = document.getElementById("near"), b = document.getElementById("nearFold");
  if (!out || !b) return;
  out.classList.toggle("folded", folded);
  document.getElementById("nearBody").hidden = folded;
  b.setAttribute("aria-expanded", String(!folded));
  b.innerHTML = folded ? `${t("Show details")} <span aria-hidden="true">▼</span>` : `${t("Hide details")} <span aria-hidden="true">▲</span>`;
}
const fmtMi = d => d < 0.1 ? t("right here") : d < 10 ? d.toFixed(1) + " mi" : Math.round(d) + " mi";

/* ---------- Finding the address ----------
   1. OpenStreetMap Nominatim. OSM often has the street but not house numbers (common in the hills and
      unincorporated areas), and then puts the pin at one end of the street.
   2. So when a house number was typed but OSM didn't match it, ask Esri's public World Geocoder
      (no key, results not stored), which also forgives small typos.
   3. Photon (OSM data) only if both fail. If no service matched the house number, the result is
      marked approx and the page says the pin is near the street, not the exact address. */
const ESRI_GEOCODE = "https://geocode.arcgis.com/arcgis/rest/services/World/GeocodeServer/findAddressCandidates";
const AREA_BOX = "-122.35,37.85,-121.80,37.55"; // west, north, east, south
async function nominatim(s) {
  const j = await getJSON(`https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&addressdetails=1&countrycodes=us&viewbox=${AREA_BOX}&q=` + encodeURIComponent(s), {headers: {"Accept-Language": "en"}});
  if (!j[0]) return null;
  const a = j[0].address || {};
  const street = [a.house_number, a.road].filter(Boolean).join(" "), town = a.city || a.town || a.village || a.hamlet || a.suburb || a.county;
  return {lat: +j[0].lat, lng: +j[0].lon, exact: !!a.house_number, label: [street || j[0].name, town].filter(Boolean).join(", ") || j[0].display_name.split(", ").slice(0, 3).join(", ")};
}
async function esri(s) {
  const j = await getJSON(`${ESRI_GEOCODE}?f=json&maxLocations=1&outFields=Addr_type&countryCode=USA&searchExtent=-122.35,37.55,-121.80,37.85&SingleLine=` + encodeURIComponent(s));
  const c = j.candidates?.[0];
  if (!c || c.score < 85 || !/^(PointAddress|StreetAddress|Subaddress)$/.test(c.attributes?.Addr_type || "")) return null;
  return {lat: c.location.y, lng: c.location.x, exact: true, label: c.address.replace(/, California(, \d{5})?$/, "")};
}
async function photon(s) {
  const j = await getJSON("https://photon.komoot.io/api/?limit=1&lat=37.67&lon=-122.08&q=" + encodeURIComponent(s));
  const f = j.features?.[0]; if (!f) return null;
  const p = f.properties;
  return {lat: f.geometry.coordinates[1], lng: f.geometry.coordinates[0], exact: !!p.housenumber, label: [p.housenumber && p.street ? p.housenumber + " " + p.street : p.name || p.street, p.city].filter(Boolean).join(", ")};
}
async function geocode(text) {
  const s = /\b(CA|California)\b/i.test(text) ? text : text + ", CA";
  const wantsNumber = /^\s*\d+/.test(text);
  let best = null;
  try { best = await nominatim(s); } catch (e) { console.warn("Nominatim failed", e); }
  if (wantsNumber && !best?.exact) {
    try { const e = await esri(s); if (e) return e; } catch (e) { console.warn("Esri geocoder failed", e); }
  }
  if (!best) { try { best = await photon(s); } catch (e) { console.warn("Photon failed", e); } }
  if (best) best.approx = wantsNumber && !best.exact;
  return best;
}

/* ---------- What's at / near the spot ---------- */
async function alertsAt(lat, lng) {
  const j = await getJSON(`https://api.weather.gov/alerts/active?point=${lat.toFixed(4)},${lng.toFixed(4)}`, {headers: {Accept: "application/geo+json"}});
  const seen = new Map(); (j.features || []).forEach(f => { const p = f.properties, end = p.ends || p.expires; if (!seen.has(p.event) || (end && new Date(end) > new Date(seen.get(p.event)))) seen.set(p.event, end); });
  return [...seen];
}
async function hazardsAt(lat, lng) {
  const qy = l => getJSON(`${MYHAZ}/${l}/query?geometry=${lng},${lat}&geometryType=esriGeometryPoint&inSR=4326&spatialRel=esriSpatialRelIntersects&outFields=*&returnGeometry=false&f=json`).then(j => j.features || [], () => null);
  const [flood, dam, slr, slide] = await Promise.all([qy(10), qy(7), qy(4), qy(0)]);
  const H = [];
  if (flood === null && dam === null && slr === null && slide === null) return null;
  if (flood?.length) H.push({t: t("Flood zone"), d: t("Inside FEMA's high-risk flood area: {s}. Flood insurance is worth a look.", {s: (flood[0].attributes.potential_severity || "1% annual chance flood hazard").toLowerCase()})});
  if (dam?.length) { const names = [...new Set(dam.map(f => f.attributes.DamName).filter(Boolean))]; H.push({t: t("Dam failure area"), d: t("Inside the state's planning map of what would flood if {s} failed. It's a planning map, not a prediction.", {s: names.length ? names.map(n => t("{s} Dam", {s: n})).join(t(" or ")) : t("a nearby dam")})}); }
  if (slr?.length) H.push({t: t("Sea level rise"), d: t("In an area mapped as flooding with {s} of sea level rise (mapped by Point Blue Conservation Science and USGS).", {s: (slr[0].attributes.hazard_description || "sea level rise").replace(/^Sea Level Rise /, "").toLowerCase()})});
  if (slide?.length) H.push({t: t("Landslide zone"), d: t("In a state-mapped landslide hazard zone. Watch for cracks, leaning trees or mud on slopes after heavy rain.")});
  return H;
}
function closuresNear(lat, lng, maxMi) {
  const c = ElNinoLive.get("closures"); if (!c) return null;
  return c.closures.map(f => {
    const g = f.geometry, pts = g.type === "LineString" ? g.coordinates : g.type === "MultiLineString" ? g.coordinates.flat() : g.type === "Point" ? [g.coordinates] : [];
    const d = Math.min(...pts.map(p => miles([lat, lng], [p[1], p[0]])));
    return {street: f.properties.street, reason: f.properties.reason, end: f.properties.endtime, d};
  }).filter(x => x.d <= maxMi).sort((a, b) => a.d - b.d);
}
function outagesNear(lat, lng, maxMi) {
  const o = ElNinoLive.get("outages"); if (!o) return null;
  const near = o.filter(f => miles([lat, lng], [f.geometry.coordinates[1], f.geometry.coordinates[0]]) <= maxMi);
  return {n: near.length, people: near.reduce((s, f) => s + (+f.properties.EST_CUSTOMERS || 0), 0)};
}

/* ---------- Showing results ---------- */
function placeRows(list, kind) {
  return list.map(({p, i, d}) => `<li><button type="button" class="near-place" data-i="${i}">${M.badge(kind)}<span><b>${esc(f(p, "name"))}</b><small>${esc(p.address.replace(/, CA \d+$/, ""))}${p.note ? " · " + esc(f(p, "note")) : ""}</small></span><em>${fmtMi(d)}</em></button><a class="near-dir" href="${M.dirURL(p.address)}" target="_blank" rel="noopener" aria-label="${esc(t("Directions to {s}", {s: f(p, "name")}))}">${t("Directions")}</a></li>`).join("");
}
const card = (cls, title, body) => `<div class="near-card ${cls}"><h3>${t(title)}</h3>${body}</div>`;
const loadingCard = (cls, title) => card(cls + " is-loading", title, `<p class="near-wait">${t("Checking…")}</p>`);
const when = t => new Date(t).toLocaleString(I18N.locale, {weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit"});

async function show(spot) {
  const {lat, lng, label, approx} = spot, here = [lat, lng];
  const P = M.places().map((p, i) => ({p, i})).filter(x => M.hasPin(x.p)).map(x => ({...x, d: miles(here, [x.p.lat, x.p.lng])})).sort((a, b) => a.d - b.d);
  const charging = P.filter(x => x.p.charging).slice(0, 2), shelters = P.filter(x => x.p.shelter).slice(0, 2), bags = P.filter(x => x.p.sandbags).slice(0, 3);
  const far = miles(here, AREA_CENTER) > 12;

  status("");
  out.hidden = false;
  out.innerHTML = `
<div class="near-top">
 <button type="button" class="near-sum" id="nearSum" aria-controls="nearBody">
  <span class="near-k">${t("Near")}</span><b class="near-where">${esc(label)}</b>
  <span class="near-dists">${[["c", "Charging", charging[0]], ["s", "Shelter", shelters[0]], ["b", "Sandbags", bags[0]]].filter(x => x[2]).map(([k, lbl, x]) => `<span class="near-dist">${M.badge(k)}${t(lbl)} <b>${fmtMi(x.d)}</b></span>`).join("")}</span>
 </button>
 <div class="near-btns"><button type="button" class="near-fold" id="nearFold" aria-controls="nearBody" aria-expanded="true">${t("Hide details")} <span aria-hidden="true">▲</span></button><button type="button" class="near-tomap" id="nearToMap">${t("See on map")}</button><button type="button" class="near-clear" id="nearClear">${t("Clear")}</button></div>
</div>
<div class="near-body" id="nearBody">
   ${approx ? `<p class="near-far">${t("We found the street but not that house number, so the pin may be off by a mile or more. Check the spelling, or tap <b>Use my location</b> when you're at home.")}</p>` : ""}
   ${far ? `<p class="near-far">${t("This spot is outside the San Leandro–Hayward–Eden Area this guide covers, so the closest places below may be far away.")}</p>` : ""}
   <div class="near-grid">
    ${card("c-charging", "Closest charging centers", `<ul class="near-list">${placeRows(charging, "c")}</ul><p class="near-note">${CHARGING_NOTE}</p><p class="near-off">${t("Check the official list before you go:")} <a href="${M.OFFICIAL.charging}" target="_blank" rel="noopener">${t("HARD charging centers")}</a></p>`)}
    ${card("c-shelter", "Closest shelters", `<ul class="near-list">${placeRows(shelters, "s")}</ul><p class="near-note">${t("Shelters open in a major emergency. Watch AC Alert or call 211 to find out which are open.")}</p><p class="near-off">${t("Check the official list before you go:")} <a href="${M.OFFICIAL.shelter}" target="_blank" rel="noopener">${t("HARD shelters")}</a></p>`)}
    ${card("c-bags", "Closest sandbags", `<ul class="near-list">${placeRows(bags, "b")}</ul><p class="near-note">${t("Bring a shovel. Some sites are only for certain residents; check before you go. The county Public Works yard at 951 Turner Ct, Hayward, also has sandbags for unincorporated residents.")}</p><p class="near-off">${t("Official sandbag info:")} <a href="https://www.acpwa.org/prepare-for-winter-storms" target="_blank" rel="noopener">${t("Alameda County")}</a> · <a href="https://hayward-ca.gov/services/city-services/free-sand-bags-inclement-weather" target="_blank" rel="noopener">${t("City of Hayward")}</a></p>`)}
    ${loadingCard("c-alerts", "Weather alerts here")}
    ${loadingCard("c-haz", "Hazards mapped at this spot")}
    ${card("c-zone", "Your evacuation zone", `<p>${t("Alameda County uses evacuation zones. Look up the zone for this spot, and any active evacuation orders, on the county's evacuation map.")}</p><p><a class="near-zone-btn" href="https://www.genasysprotect.com/search?latlon=${lat.toFixed(5)}%2C${lng.toFixed(5)}&z=15" target="_blank" rel="noopener">${t("Open the evacuation map")} ↗</a></p><p class="near-note">${t("The map is run by Genasys Protect for the")} <a href="https://oes.alamedacountyca.gov/emergency/" target="_blank" rel="noopener">${t("Alameda County Office of Emergency Services")}</a>. ${t("Opening it shares this spot with Genasys.")}</p>`)}
    <div class="near-card c-live"><h3>${t("Roads and power nearby")}</h3><div id="nearLive"></div></div>
${card("c-radio", "Emergency radio for your area", `<ul class="near-radio">
  <li><b>KCBS 740 AM</b><span>${t("Main emergency station for the Bay Area")}</span></li>
  <li><b>KQED 88.5 FM</b><span>${t("Backup emergency station")}</span></li>
  <li><b>NOAA Weather Radio</b><span>${t("162.400, 162.425 or 162.550 MHz (use the clearest). Weather radios that ask for a county code: Alameda County is 006001.")}</span></li>
 </ul><p class="near-note">${t("For when power and cell service are out: keep a battery or hand-crank radio with your go-bag. Stations from the")} <a href="https://www.caloes.ca.gov/wp-content/uploads/Warning-Center/Documents/04-SF-Bay-Comp-Public.pdf" target="_blank" rel="noopener">${t("Bay Area Emergency Alert System plan")}</a> ${t("and")} <a href="https://www.weather.gov/nwr/county_coverage?State=CA" target="_blank" rel="noopener">${t("NOAA Weather Radio coverage")}</a>.</p>`)}
   </div>
   </div>`;
  setFold(false);
  $("nearFold").onclick = () => setFold(!out.classList.contains("folded"));
  $("nearSum").onclick = () => setFold(!out.classList.contains("folded"));
  $("nearToMap").onclick = () => { setFold(true); toMap(); };
  $("nearClear").onclick = () => { out.hidden = true; out.innerHTML = ""; out.classList.remove("folded"); q.value = ""; status(""); M.clearYou(); };
  out.querySelectorAll(".near-place").forEach(b => b.onclick = () => { setFold(true); M.flyToPlace(+b.dataset.i); toMap(); });

  await M.ready;
  M.showYou(lat, lng, label, [...charging, ...shelters].slice(0, 3).map(x => [x.p.lat, x.p.lng]));

  // Roads and power, from the live feeds already loaded
  const liveBox = () => {
    const el = $("nearLive"); if (!el) return;
    const cl = closuresNear(lat, lng, 2), ou = outagesNear(lat, lng, 1);
    el.innerHTML = `<p>${M.badge("closures")}<span>${cl === null ? t("Road closures couldn't load.") : cl.length ? `<b>${cl.length === 1 ? t("1 county road closure within 2 mi:") : t("{n} county road closures within 2 mi:", {n: cl.length})}</b> ${cl.slice(0, 3).map(c => `${esc(c.street)} (${fmtMi(c.d)}${c.end ? esc(t(", until {t}", {t: when(c.end)})) : ""})`).join("; ")}` : t("No county road closures within 2 miles. City streets aren't included.")}</span></p>
      <p>${M.badge("outages")}<span>${ou === null ? t("Power outage data couldn't load.") : ou.n ? `<b>${t("{n} customers without power within 1 mile", {n: ou.people.toLocaleString(I18N.locale)})}</b> ${ou.n === 1 ? t("(1 outage).") : t("({n} outages).", {n: ou.n})}` : esc(t("No PG&E outages reported within 1 mile."))}</span></p>
      <p class="near-note"><a href="https://pgealerts.alerts.pge.com/outage-tools/outage-map/" target="_blank" rel="noopener">${esc(t("PG&E outage map"))}</a> · <a href="https://quickmap.dot.ca.gov/" target="_blank" rel="noopener">Caltrans QuickMap</a> ${t("for highways")}</p>`;
  };
  liveBox(); ElNinoLive.on("closures", liveBox); ElNinoLive.on("outages", liveBox);

  // Weather alerts for this exact point
  alertsAt(lat, lng).then(list => {
    const el = out.querySelector(".c-alerts"); if (!el) return;
    el.classList.remove("is-loading"); el.classList.toggle("hot", list.length > 0);
    el.innerHTML = `<h3>${t("Weather alerts here")}</h3>` + (list.length
      ? `<ul class="near-alerts">${list.map(([ev, end]) => `<li>${M.badge("alerts")}<span><b>${esc(t(ev))}</b>${end ? `<small>${esc(t("until {t}", {t: when(end)}))}</small>` : ""}</span></li>`).join("")}</ul><p class="near-note"><a href="https://forecast.weather.gov/MapClick.php?lat=${lat.toFixed(4)}&lon=${lng.toFixed(4)}" target="_blank" rel="noopener">${t("Full forecast and alert details")}</a></p>`
      : `<p>${t("No weather warnings or advisories at this spot right now.")}</p><p class="near-note"><a href="https://forecast.weather.gov/MapClick.php?lat=${lat.toFixed(4)}&lon=${lng.toFixed(4)}" target="_blank" rel="noopener">${t("Forecast for this spot")}</a></p>`);
  }).catch(() => { const el = out.querySelector(".c-alerts"); if (el) { el.classList.remove("is-loading"); el.innerHTML = `<h3>${t("Weather alerts here")}</h3><p>${t("Couldn't reach the Weather Service.")} <a href="https://www.weather.gov/mtr/" target="_blank" rel="noopener">${t("Check weather.gov")}</a>.</p>`; } });

  // Mapped hazards (Cal OES MyHazards)
  hazardsAt(lat, lng).then(H => {
    const el = out.querySelector(".c-haz"); if (!el) return;
    el.classList.remove("is-loading");
    const more = `<p class="near-note">${t("From Cal OES")} <a href="https://myhazards.caloes.ca.gov/" target="_blank" rel="noopener">MyHazards</a>${t(", which also covers earthquake and fire risk.")}</p>`;
    el.innerHTML = `<h3>${t("Hazards mapped at this spot")}</h3>` + (H === null ? `<p>${t("Couldn't reach the hazard maps right now.")}</p>${more}`
      : H.length ? `<ul class="near-haz">${H.map(h => `<li><b>${esc(h.t)}</b>${esc(h.d)}</li>`).join("")}</ul>${more}`
      : `<p>${t("Not in a mapped flood, dam failure, sea level rise or landslide area. Heavy rain can still flood streets and low spots.")}</p>${more}`);
  });
}

/* ---------- Form and "use my location" ---------- */
const statusEl = $("nearStatus");
function status(html) { statusEl.hidden = !html; statusEl.innerHTML = html || ""; }
form.addEventListener("submit", async e => {
  e.preventDefault();
  const text = q.value.trim(); if (!text) { q.focus(); return; }
  status(t("Finding that address…"));
  try {
    const spot = await geocode(text);
    if (!spot) return status(t("Couldn't find “{s}”. Try adding the city, like “22325 N 3rd St, Hayward”.", {s: esc(text)}));
    show(spot);
  } catch (err) { console.error(err); status(t("The address search isn't responding right now. Try again in a minute, or use the map and list below.")); }
});
meBtn.addEventListener("click", () => {
  if (!navigator.geolocation) return status(t("This browser can't share your location. Type your address instead."));
  status(t("Finding your location…"));
  navigator.geolocation.getCurrentPosition(
    pos => show({lat: pos.coords.latitude, lng: pos.coords.longitude, label: t("Your location")}),
    () => status(t("Couldn't get your location (it may be turned off for this site). Type your address instead.")),
    {enableHighAccuracy: false, timeout: 12000, maximumAge: 300000});
});
})();
