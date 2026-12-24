/* Ready for El Niño: live weather effect over the hero.
   Reads the weather at Plantify's community garden (20097 Mission Blvd, Hayward) from the
   National Weather Service through ElNinoLive ("weather" feed in js/live.js), and shows it as
   rain, a thunderstorm glow, clouds, fog, sun or a starry night. When the Weather Service has a
   flood warning or advisory out for the area ("alerts" feed), the waves at the bottom of the hero rise.
   - A small line in the hero says what the weather is and links the official forecast.
   - Reduced motion: no falling, drifting or flashing; only the tint and the text line.
   - Preview any weather with ?weather=storm|heavy|rain|light|drizzle|chance|fog|cloudy|partly|sun|night
     and a flood with &flood=warning or &flood=advisory. */
(() => {
const hero = document.querySelector(".hero"), box = document.getElementById("heroWx"), now = document.getElementById("wxNow");
if (!hero || !box || !window.ElNinoLive) return;
const {t} = I18N;
const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
const phone = matchMedia("(max-width: 700px)").matches;
const q = new URLSearchParams(location.search), preview = q.get("weather"), previewFlood = q.get("flood");
const FORECAST = "https://forecast.weather.gov/MapClick.php?lat=37.6863&lon=-122.1026";

/* National Weather Service wording -> one of our weather kinds, plus a label we can translate */
function classify(text, day) {
  const s = (text || "").toLowerCase();
  if (/thunder|t-storm/.test(s)) return {kind: "storm", label: "Thunderstorms"};
  if (/heavy (rain|showers)/.test(s)) return {kind: "heavy", label: "Heavy rain"};
  if (/(slight )?chance|isolated|scattered/.test(s) && /rain|shower|drizzle/.test(s)) return {kind: "chance", label: "Chance of rain"};
  if (/drizzle/.test(s)) return {kind: "drizzle", label: "Drizzle"};
  if (/light (rain|showers)/.test(s)) return {kind: "light", label: "Light rain"};
  if (/showers/.test(s)) return {kind: "rain", label: "Showers"};
  if (/rain/.test(s)) return {kind: "rain", label: "Rain"};
  if (/fog|mist/.test(s)) return {kind: "fog", label: "Fog"};
  if (/haze|smoke/.test(s)) return {kind: "fog", label: "Haze"};
  if (/mostly cloudy|considerable cloud/.test(s)) return {kind: "cloudy", label: "Mostly cloudy"};
  if (/cloudy|overcast/.test(s) && !/partly/.test(s)) return {kind: "cloudy", label: "Cloudy"};
  if (/partly cloudy/.test(s)) return {kind: "partly", label: "Partly cloudy"};
  if (/partly sunny/.test(s)) return {kind: "partly", label: "Partly sunny"};
  if (/mostly sunny/.test(s)) return {kind: "sun", label: "Mostly sunny"};
  if (/mostly clear/.test(s)) return {kind: day ? "sun" : "night", label: "Mostly clear"};
  if (/sunny|clear|fair/.test(s)) return {kind: day ? "sun" : "night", label: day ? "Sunny" : "Clear skies"};
  if (/wind|breez/.test(s)) return {kind: "partly", label: "Windy"};
  return {kind: day ? "sun" : "night", label: null, raw: text};
}

/* Build the layers once per kind */
const rand = (a, b) => a + Math.random() * (b - a);
function drops(n, cls) {
  let h = "";
  for (let i = 0; i < n; i++) h += `<i class="${cls}" style="left:${rand(-5, 105).toFixed(1)}%;animation-delay:${rand(-2, 0).toFixed(2)}s;animation-duration:${rand(.55, .95).toFixed(2)}s;opacity:${rand(.35, .9).toFixed(2)}"></i>`;
  return h;
}
/* Clouds: soft, lumpy cloud pictures drawn once on a canvas from layered noise (no downloads),
   lit from above and shaded underneath. "puff" = a heaped cumulus cloud; "deck" = a wide grey layer
   for overcast and rainy skies. The tone (bright, grey, dark) follows the weather; nights are dimmer. */
const TONES = {
  bright: {hi: [252, 252, 254], lo: [176, 186, 202], a: .72},
  grey:   {hi: [226, 231, 238], lo: [132, 142, 158], a: .62},
  dark:   {hi: [168, 176, 190], lo: [70, 78, 94], a: .68}
};
const spriteCache = {};
function cloudSprite(type, toneName, seed, night) {
  const key = [type, toneName, seed, night].join();
  if (spriteCache[key]) return spriteCache[key];
  const W = type === "deck" ? 640 : 420, H = type === "deck" ? 200 : 220;
  const c = document.createElement("canvas"); c.width = W; c.height = H;
  const g = c.getContext("2d"), img = g.createImageData(W, H), px = img.data;
  let r = seed * 7919 + 13; const rnd = () => (r = (r * 16807) % 2147483647) / 2147483647;
  const G = 32, grid = new Float32Array(G * G); for (let i = 0; i < grid.length; i++) grid[i] = rnd();
  const sm = v => v * v * (3 - 2 * v);
  const vn = (x, y) => {   // smooth value noise that wraps every G cells
    const xi = Math.floor(x), yi = Math.floor(y), fx = sm(x - xi), fy = sm(y - yi);
    const a = (xi % G + G) % G, b = (yi % G + G) % G, a1 = (a + 1) % G, b1 = (b + 1) % G;
    const top = grid[b * G + a] + (grid[b * G + a1] - grid[b * G + a]) * fx, bot = grid[b1 * G + a] + (grid[b1 * G + a1] - grid[b1 * G + a]) * fx;
    return top + (bot - top) * fy;
  };
  const fbm = (x, y) => { let v = 0, amp = .5, fr = 1; for (let o = 0; o < 5; o++) { v += amp * vn(x * fr, y * fr); amp *= .5; fr *= 2.03; } return v; };
  // the cloud's outline: a few round heaps (puff) or one long soft band (deck)
  const heaps = [];
  if (type === "puff") { const n = 4 + Math.floor(rnd() * 3); for (let i = 0; i < n; i++) { const cx = .22 + rnd() * .56; heaps.push([cx, .5 + rnd() * .12 - (.5 - Math.abs(cx - .5)) * .25, .13 + rnd() * .12]); } }
  const t = TONES[toneName], dim = night ? .55 : 1;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const nx = x / W, ny = y / H, n = fbm(nx * (type === "deck" ? 9 : 6) + seed, ny * 3 + seed * .7);
    let shape;
    if (type === "deck") shape = Math.min(1, Math.sin(Math.PI * nx) * 1.4) * Math.exp(-Math.pow((ny - .45) / .3, 2));
    else {
      shape = 0;
      for (const [cx, cy, rr] of heaps) { const dx = (nx - cx) * (W / H), dy = ny - cy; shape = Math.max(shape, Math.exp(-(dx * dx + dy * dy) / (rr * rr * 2.2))); }
      if (ny > .62) shape *= Math.max(0, 1 - (ny - .62) / .12);   // flatter base, like real cumulus
    }
    const dens = Math.max(0, Math.min(1, (shape * 1.15 + (n - .5) * 1.1 - .3) * 2.1));
    if (!dens) continue;
    // light from above: brighter at the top of the cloud and in thin wisps, shaded where it's thick and low
    const lit = Math.max(0, Math.min(1, 1.05 - ny * .9 - dens * .25 + (n - .5) * .5));
    const i = (y * W + x) * 4;
    for (let k = 0; k < 3; k++) px[i + k] = (t.lo[k] + (t.hi[k] - t.lo[k]) * lit) * dim;
    px[i + 3] = 255 * t.a * Math.pow(dens, 1.3);
  }
  g.putImageData(img, 0, 0);
  return (spriteCache[key] = c.toDataURL("image/png"));
}
const TONE_FOR = {storm: "dark", heavy: "dark", rain: "grey", light: "grey", drizzle: "grey", chance: "grey", cloudy: "grey", partly: "bright"};
function clouds(n, kind, decks = 0) {
  const tone = TONE_FOR[kind] || "bright", night = lastWx ? lastWx.day === false : false;
  let h = "";
  for (let i = 0; i < decks; i++) {   // a slow grey layer across the top of the sky
    const d = rand(160, 220);
    h += `<i class="wx-cloud wx-deck" style="background-image:url(${cloudSprite("deck", tone, 1 + i, night)});top:${(-14 + i * 16).toFixed(0)}%;animation-duration:${d.toFixed(0)}s;animation-delay:${(-rand(0, d)).toFixed(0)}s"></i>`;
  }
  for (let i = 0; i < n; i++) {
    const w = rand(26, 46) * (phone ? 1.7 : 1), d = 200 - w * (phone ? 1.4 : 2.4);   // bigger clouds look closer, so they drift a bit faster
    h += `<i class="wx-cloud" style="--end:${(10000 / w + 5).toFixed(0)}%;background-image:url(${cloudSprite("puff", tone, 1 + i % 4, night)});top:${rand(-10, 32).toFixed(0)}%;width:${w.toFixed(0)}%;animation-duration:${d.toFixed(0)}s;animation-delay:${(-rand(0, d)).toFixed(0)}s"></i>`;
  }
  return h;
}
function stars(n) {
  let h = "";
  for (let i = 0; i < n; i++) h += `<i class="wx-star" style="left:${rand(2, 98).toFixed(1)}%;top:${rand(3, 55).toFixed(1)}%;animation-delay:${(-rand(0, 4)).toFixed(1)}s"></i>`;
  return h;
}
const scale = n => Math.round(n * (phone ? .5 : 1));
const LAYERS = {
  storm:   () => clouds(4, "storm", 2) + drops(scale(110), "wx-drop") + `<b class="wx-flash"></b>`,
  heavy:   () => clouds(4, "heavy", 2) + drops(scale(100), "wx-drop"),
  rain:    () => clouds(4, "rain", 1) + drops(scale(60), "wx-drop"),
  light:   () => clouds(4, "light", 1) + drops(scale(32), "wx-drop"),
  drizzle: () => clouds(4, "drizzle", 1) + drops(scale(26), "wx-drop wx-fine"),
  chance:  () => clouds(4, "chance") + drops(scale(8), "wx-drop wx-fine"),
  fog:     () => `<b class="wx-fog"></b><b class="wx-fog wx-fog2"></b>`,
  cloudy:  () => clouds(5, "cloudy", 1),
  partly:  () => `<b class="wx-sun"></b>` + clouds(3, "partly"),
  sun:     () => `<b class="wx-sun"></b><b class="wx-sun wx-sun2"></b>`,
  night:   () => `<b class="wx-moon"></b>` + stars(scale(46))
};

const setFall = () => box.style.setProperty("--fall", (hero.offsetHeight + 140) + "px");   // rain falls the whole height of the hero
addEventListener("resize", setFall);
let shown = null;
function show(kind) {
  if (kind === shown) return;
  shown = kind;
  hero.className = hero.className.replace(/\bsky-\S+/g, "").trim();
  box.classList.remove("on");
  box.innerHTML = LAYERS[kind] ? LAYERS[kind]() : "";
  setFall();
  hero.classList.add("sky-" + kind);
  setTimeout(() => box.classList.add("on"), 60);   // fade in on arrival
}

/* The flood rise follows the Weather Service's flood warnings and advisories for the area */
let floodEvent = null;
function setFlood(level, event) {
  hero.classList.toggle("wx-flood", !!level);
  hero.classList.toggle("wx-flood-warning", level === "warning");
  floodEvent = event || null;
}

const PREVIEW_LABEL = {storm: "Thunderstorms", heavy: "Heavy rain", rain: "Rain", light: "Light rain", drizzle: "Drizzle", chance: "Chance of rain", fog: "Fog", cloudy: "Cloudy", partly: "Partly cloudy", sun: "Sunny", night: "Clear skies"};
let lastWx = null;
function writeLine() {
  if (!now) return;
  let lead, cond = "";
  if (preview) { lead = t("Weather preview:"); cond = t(PREVIEW_LABEL[shown] || "Rain"); }
  else if (lastWx) {
    const c = classify(lastWx.text, lastWx.day);
    lead = lastWx.src === "obs" ? t("Now near Plantify's community garden:") : t("This hour near Plantify's community garden:");
    const label = c.label ? t(c.label) : (I18N.lang === "es" ? "" : c.raw);
    cond = [label, lastWx.temp != null ? lastWx.temp + "°F" : ""].filter(Boolean).join(", ");
  } else return;
  const flood = floodEvent ? ` · <span class="wx-flood-note">${t("{e} in effect", {e: t(floodEvent)})}</span>` : "";
  now.innerHTML = `<span class="wx-lead">${lead}</span> <b>${cond}</b>${flood} <span class="wx-ext" aria-hidden="true">↗</span>`;
  now.href = FORECAST;
  now.title = t("National Weather Service forecast");
  now.hidden = false;
}

/* Preview mode: show the asked-for weather and skip the live data */
if (preview) {
  const kinds = Object.keys(LAYERS);
  show(kinds.includes(preview) ? preview : "rain");
  if (previewFlood) setFlood(previewFlood === "advisory" ? "advisory" : "warning", previewFlood === "advisory" ? "Flood Advisory" : "Flood Warning");
  writeLine();
} else {
  // Return visits: show the last weather (if under 2 hours old) right away, while the Weather Service answers
  try {
    const c = JSON.parse(localStorage.getItem("en-wx") || "null");
    if (c && Date.now() - c.at < 2 * 3600 * 1000) { lastWx = c.w; show(classify(c.w.text, c.w.day).kind); writeLine(); }
  } catch (e) {}
  ElNinoLive.on("weather", (w, err) => {
    if (err || !w) return;           // no data: the hero stays as it is (or keeps the saved weather)
    lastWx = w; show(classify(w.text, w.day).kind); writeLine();
    try { localStorage.setItem("en-wx", JSON.stringify({w, at: Date.now()})); } catch (e) {}
  });
  ElNinoLive.on("alerts", (list, err) => {
    if (err || !list) return;
    const fl = list.map(f => f.properties.event || "").filter(e => /flood/i.test(e) && /warning|advisory/i.test(e));
    const warn = fl.find(e => /warning/i.test(e));
    setFlood(warn ? "warning" : fl.length ? "advisory" : null, warn || fl[0]);
    writeLine();
  });
}

/* Pause the animation while the hero is off screen */
if (!still && "IntersectionObserver" in window) new IntersectionObserver(es => es.forEach(e => hero.classList.toggle("wx-paused", !e.isIntersecting))).observe(hero);
})();
