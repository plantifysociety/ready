/* Ready for El Niño: live data feeds.
   Fetches each public feed once, refreshes it on a timer, and shares it with the
   "Live now" strip (below) and the map (js/map.js, via ElNinoLive.on).
   Every feed here allows browser requests (CORS), so no server is needed.
   Sources checked Dec 21, 2026; see CLAUDE.md "Live data sources". */
window.ElNinoLive = (() => {
const AREA = {w: -122.20, s: 37.60, e: -121.90, n: 37.78};            // Eden Area + Crow Canyon
const NWS_POINTS = ["37.67,-122.09", "37.70,-122.07", "37.75,-122.00"]; // Hayward, Castro Valley, Crow Canyon
const USGS_SITE = "11181040";                                            // San Lorenzo Creek at San Lorenzo
const TIDE_STATION = "9414750";                                          // Alameda
const COUNTY = "https://services5.arcgis.com/ROBnTHSNjoZ2Wm1P/arcgis/rest/services/Road_Closures_public/FeatureServer";
const PGE = "https://ags.pge.esriemcs.com/arcgis/rest/services/43/outages/MapServer/4"; // unofficial: what PG&E's own map uses
const MAP_MIN_CUSTOMERS = 8;                                             // smaller outages are counted but not drawn on the map
const GARDEN = "37.6863,-122.1026";                                     // Plantify's community garden, 20097 Mission Blvd, Hayward (Esri geocoder)
const WX_STATIONS = ["KHWD", "KOAK"];                                    // Hayward airport, then Oakland airport
let wxHourly = "https://api.weather.gov/gridpoints/MTR/95,99/forecast/hourly"; // the garden's hourly forecast (from /points/37.6863,-122.1026; looked up again if it ever stops working)

const data = {}, subs = {}, errs = {};
const emit = k => (subs[k] || []).forEach(cb => cb(data[k], errs[k]));
function on(k, cb) { (subs[k] = subs[k] || []).push(cb); if (k in data || k in errs) cb(data[k], errs[k]); }
const getJSON = (url, opt) => fetch(url, opt).then(r => { if (!r.ok) throw new Error(r.status + " " + url); return r.json(); });
const bbox = `geometry=${AREA.w},${AREA.s},${AREA.e},${AREA.n}&geometryType=esriGeometryEnvelope&inSR=4326&spatialRel=esriSpatialRelIntersects`;
const notOver = f => !f.properties.endtime || f.properties.endtime > Date.now();

const feeds = {
  /* National Weather Service alerts for three points across the area, deduplicated */
  alerts: {every: 10, load: async () => {
    const seen = new Map();   // the three points are asked at the same time
    const all = await Promise.all(NWS_POINTS.map(pt => getJSON("https://api.weather.gov/alerts/active?point=" + pt, {headers: {Accept: "application/geo+json"}})));
    all.forEach(j => (j.features || []).forEach(f => seen.set(f.id, f)));
    return [...seen.values()];
  }},
  /* Weather at Plantify's garden, for the hero's weather effect (js/weather.js).
     Uses a station reading from the last 90 minutes when there is one, else the forecast for this hour. */
  weather: {every: 15, load: async () => {
    const geo = {headers: {Accept: "application/geo+json"}};
    const quick = () => ({...geo, signal: window.AbortSignal && AbortSignal.timeout ? AbortSignal.timeout(8000) : undefined});   // give up on a slow station after 8 s
    const forecast = async () => {
      try { return await getJSON(wxHourly, geo); }
      catch (e) { wxHourly = (await getJSON("https://api.weather.gov/points/" + GARDEN, geo)).properties.forecastHourly; return getJSON(wxHourly, geo); }
    };
    // Ask for the forecast and both stations at the same time (the Weather Service can take many seconds per request)
    const [fc, ...obs] = await Promise.allSettled([forecast(), ...WX_STATIONS.map(st => getJSON(`https://api.weather.gov/stations/${st}/observations/latest`, quick()))]);
    if (fc.status !== "fulfilled") throw fc.reason;
    const per = fc.value.properties.periods || [];
    const now = Date.now(), p = per.find(x => new Date(x.endTime) > now) || per[0];
    if (!p) throw new Error("no forecast");
    const out = {text: p.shortForecast, temp: p.temperature, day: p.isDaytime, src: "forecast", t: new Date(p.startTime)};
    obs.some((r, i) => {
      const o = r.status === "fulfilled" && r.value.properties;
      if (!o || !o.textDescription || now - new Date(o.timestamp) > 90 * 60 * 1000) return false;
      out.text = o.textDescription; out.src = "obs"; out.station = WX_STATIONS[i]; out.t = new Date(o.timestamp);
      if (o.temperature && o.temperature.value != null) out.temp = Math.round(o.temperature.value * 9 / 5 + 32);
      return true;
    });
    return out;
  }},
  /* Alameda County OES emergency page: the status lines county staff post for shelters, animal shelters,
     health and water alerts, and press releases ("No active incident at this time." when quiet).
     Read through the site's public WordPress API, which allows browser requests. It is typed text, not a
     data feed: if the page is rebuilt and the lines can't be found, the tile says so and links the page. */
  county: {every: 10, load: async () => {
    const j = await getJSON("https://oes.alamedacountyca.gov/wp-json/wp/v2/pages?slug=emergency&_fields=modified_gmt,content");
    const text = new DOMParser().parseFromString(j[0].content.rendered, "text/html").body.textContent;
    const items = [], re = /\[et_pb_accordion_item title=["\u201d\u2033](.*?)["\u201d\u2033][^\]]*\]([\s\S]*?)\[\/et_pb_accordion_item\]/g;
    let m;
    while ((m = re.exec(text))) {
      const title = m[1].trim(), body = m[2].replace(/\s+/g, " ").trim();
      if (!/shelter|health|water|press/i.test(title)) continue;
      items.push({title, text: body, quiet: !body || /^(no active incident|there are no current)/i.test(body)});
    }
    if (!items.length) throw new Error("county status lines not found");
    return {items, modified: new Date(j[0].modified_gmt + "Z")};
  }},
  /* San Lorenzo Creek: latest gage height and flow, plus the trend over the last hour */
  creek: {every: 15, load: async () => {
    const j = await getJSON(`https://waterservices.usgs.gov/nwis/iv/?format=json&sites=${USGS_SITE}&parameterCd=00060,00065&period=PT3H`);
    const out = {};
    for (const ts of j.value.timeSeries) {
      const v = ts.values[0].value.filter(x => x.value !== "" && +x.value > -999);
      if (!v.length) continue;
      const last = v[v.length - 1], t = new Date(last.dateTime);
      const hourAgo = [...v].reverse().find(x => t - new Date(x.dateTime) >= 55 * 60 * 1000);
      const key = ts.variable.variableCode[0].value === "00065" ? "height" : "flow";
      out[key] = {v: +last.value, t, prev: hourAgo ? +hourAgo.value : null};
    }
    if (!out.height && !out.flow) throw new Error("no creek readings");
    return out;
  }},
  /* Tide predictions: next high and low, plus the highest tide in the next 30 days (times requested in GMT, shown in local time) */
  tide: {every: 60, load: async () => {
    const d = new Date(), ymd = d.toISOString().slice(0, 10).replace(/-/g, "");
    const j = await getJSON(`https://api.tidesandcurrents.noaa.gov/api/prod/datagetter?station=${TIDE_STATION}&product=predictions&datum=MLLW&time_zone=gmt&units=english&interval=hilo&format=json&application=PlantifyElNinoGuide&begin_date=${ymd}&range=720`);
    const p = (j.predictions || []).map(x => ({t: new Date(x.t.replace(" ", "T") + ":00Z"), v: +x.v, type: x.type})).filter(x => x.t > Date.now());
    const peak = p.filter(x => x.type === "H").reduce((a, x) => (!a || x.v > a.v ? x : a), null);
    return {high: p.find(x => x.type === "H"), low: p.find(x => x.type === "L"), peak};
  }},
  /* Alameda County Public Works: active closures and detours on county (unincorporated) roads */
  closures: {every: 10, load: async () => {
    const q = l => getJSON(`${COUNTY}/${l}/query?where=activeincid%3D%27Yes%27&outFields=*&outSR=4326&f=geojson`);
    const [cl, dt] = await Promise.all([q(1), q(2).catch(() => ({features: []}))]);
    return {closures: cl.features.filter(notOver), detours: dt.features.filter(notOver)};
  }},
  /* PG&E outages inside the area */
  outages: {every: 10, load: async () => {
    const j = await getJSON(`${PGE}/query?where=1%3D1&${bbox}&outFields=EST_CUSTOMERS,OUTAGE_CAUSE,CURRENT_ETOR,CREW_CURRENT_STATUS,OUTAGE_START&returnGeometry=true&outSR=4326&f=geojson`);
    return j.features || [];
  }},
  /* PG&E outage areas (shaded shapes), only for outages of MAP_MIN_CUSTOMERS or more */
  outageAreas: {every: 10, load: async () => {
    const j = await getJSON(`${PGE.replace(/\/4$/, "/8")}/query?where=EST_CUSTOMERS%3E%3D${MAP_MIN_CUSTOMERS}&${bbox}&outFields=OUTAGE_ID,EST_CUSTOMERS,OUTAGE_CAUSE,CURRENT_ETOR,CREW_CURRENT_STATUS&returnGeometry=true&outSR=4326&f=geojson`);
    const seen = new Set();   // PG&E sometimes lists the same area twice
    return (j.features || []).filter(f => { const id = f.properties.OUTAGE_ID; if (seen.has(id)) return false; seen.add(id); return true; });
  }}
};

function run(k) {
  feeds[k].load().then(v => { data[k] = v; delete errs[k]; }, e => { console.warn("Live feed failed:", k, e); errs[k] = e; })
    .finally(() => { emit(k); emit("_any"); });
}
Object.keys(feeds).forEach(k => { run(k); setInterval(() => run(k), feeds[k].every * 60 * 1000); });

/* ---------- "Live now" strip ---------- */
const t = I18N.t, f = I18N.f;
const esc = s => String(s).replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"})[c]);
const time = t => new Date(t).toLocaleTimeString(I18N.locale, {hour: "numeric", minute: "2-digit"});
const day = ts => { const d = new Date(ts), now = new Date(); const tm = new Date(now); tm.setDate(now.getDate() + 1);
  return d.toDateString() === now.toDateString() ? t("today") : d.toDateString() === tm.toDateString() ? t("tomorrow") : d.toLocaleDateString(I18N.locale, {weekday: "short"}); };
const strip = document.getElementById("live");
function tile(k, html) { const el = strip?.querySelector(`[data-live="${k}"]`); if (el) { el.querySelector(".lv-body").innerHTML = html; el.classList.remove("is-loading"); } }
function fail(k, label, url) { tile(k, `<b class="lv-big lv-na">${t("Unavailable")}</b><span>${esc(t("Couldn't reach {s}.", {s: t(label)}))} <a href="${url}" target="_blank" rel="noopener">${t("Check it here")}</a>.</span>`); }

if (strip) {
  on("alerts", (list, err) => {
    const el = strip.querySelector('[data-live="alerts"]');
    if (err) return fail("alerts", "the Weather Service", "https://www.weather.gov/mtr/");
    el.classList.toggle("lv-hot", list.length > 0);
    const names = [...new Set(list.map(f => f.properties.event))];
    tile("alerts", list.length
      ? `<b class="lv-big">${list.length === 1 ? t("1 active") : t("{n} active", {n: list.length})}</b><span>${names.slice(0, 3).map(n => esc(t(n))).join(", ")}${names.length > 3 ? "…" : ""}</span>`
      : `<b class="lv-big">${t("None now")}</b><span>${t("No weather warnings or advisories for the Eden Area.")}</span>`);
  });
  on("creek", (c, err) => {
    if (err) return fail("creek", "the USGS gauge", `https://waterdata.usgs.gov/monitoring-location/${USGS_SITE}/`);
    const h = c.height, f = c.flow;
    let trend = "";
    if (h && h.prev != null) { const d = h.v - h.prev; trend = d > 0.05 ? "rising" : d < -0.05 ? "falling" : "steady"; }
    strip.querySelector('[data-live="creek"]').classList.toggle("lv-warm", trend === "rising");
    tile("creek", `<b class="lv-big">${h ? t("{h} ft", {h: h.v.toFixed(2)}) : t("{n} cfs", {n: f.v})}${trend ? ` <em class="lv-trend lv-${trend}">${trend === "rising" ? "▲" : trend === "falling" ? "▼" : "●"} ${t(trend)}</em>` : ""}</b>
      <span>${h && f ? t("Flowing {n} cubic ft/sec.", {n: f.v.toLocaleString(I18N.locale)}) + " " : ""}${t("Reading at {t}.", {t: time((h || f).t)})}</span>`);
  });
  on("tide", (td, err) => { const tr = t;
    if (err || !td.high) return fail("tide", "NOAA tides", `https://tidesandcurrents.noaa.gov/stationhome.html?id=${TIDE_STATION}`);
    tile("tide", `<b class="lv-big">${tr("{h} ft at {t}", {h: td.high.v.toFixed(1), t: time(td.high.t)})}</b><span>${tr("Next high tide, {d}", {d: day(td.high.t)})}${td.low ? ". " + tr("Low {h} ft at {t} {d}", {h: td.low.v.toFixed(1), t: time(td.low.t), d: day(td.low.t)}) : ""}.${td.peak ? " " + tr("Highest in the next 30 days: {h} ft, {d}.", {h: td.peak.v.toFixed(1), d: td.peak.t.toLocaleDateString(I18N.locale, {weekday: "short", month: "short", day: "numeric"})}) : ""}</span>`);
  });
  on("closures", (c, err) => {
    if (err) return fail("closures", "the county closures map", "https://gap.acgov.org/oes_road_closures_conditions/");
    const n = c.closures.length, streets = [...new Set(c.closures.map(f => f.properties.street).filter(Boolean))];
    strip.querySelector('[data-live="closures"]').classList.toggle("lv-warm", n > 0);
    tile("closures", n ? `<b class="lv-big">${n === 1 ? t("1 closed") : t("{n} closed", {n})}</b><span>${streets.slice(0, 3).map(esc).join(", ")}${streets.length > 3 ? "…" : ""}${c.detours.length ? ". " + (c.detours.length === 1 ? t("1 detour") : t("{n} detours", {n: c.detours.length})) : ""}.</span>`
      : `<b class="lv-big">${t("None listed")}</b><span>${t("No active closures on county roads right now.")}</span>`);
  });
  on("outages", (list, err) => {
    if (err) return fail("outages", "PG&E's outage map", "https://pgealerts.alerts.pge.com/outage-tools/outage-map/");
    const people = list.reduce((s, f) => s + (+f.properties.EST_CUSTOMERS || 0), 0);
    strip.querySelector('[data-live="outages"]').classList.toggle("lv-warm", people >= 500);
    tile("outages", list.length ? `<b class="lv-big">${t("{n} out", {n: people.toLocaleString(I18N.locale)})}</b><span>${list.length === 1 ? t("Homes and businesses without power, across 1 outage.") : t("Homes and businesses without power, across {n} outages.", {n: list.length})}</span>`
      : `<b class="lv-big">${t("None")}</b><span>${esc(t("No PG&E outages reported in the area."))}</span>`);
  });
  on("county", (c, err) => {
    if (err) return fail("county", "the county emergency page", "https://oes.alamedacountyca.gov/emergency/");
    const active = c.items.filter(x => !x.quiet), cut = s => s.length > 130 ? s.slice(0, 127).replace(/\s+\S*$/, "") + "…" : s;
    strip.querySelector('[data-live="county"]').classList.toggle("lv-warm", active.length > 0);
    tile("county", active.length
      ? `<b class="lv-big">${active.length === 1 ? t("1 update") : t("{n} updates", {n: active.length})}</b><span>${active.slice(0, 3).map(x => `<b>${esc(t(x.title))}:</b> ${esc(cut(x.text))}`).join(" ")}</span>`
      : `<b class="lv-big">${t("No active incidents")}</b><span>${t("Shelters, animal shelters, health and water alerts from the county Office of Emergency Services.")}</span>`);
  });
  on("_any", () => { const s = document.getElementById("liveTime"); if (s) s.textContent = t("Updated {t}", {t: time(Date.now())}); });
}

return {on, get: k => data[k], AREA, MAP_MIN_CUSTOMERS};
})();
