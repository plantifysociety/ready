# Ready for El Niño: San Leandro–Hayward–Eden Area

A community guide from [Plantify](https://www.plantify.org/) for the 2026–27 El Niño winter in Hayward, San Leandro, San Lorenzo, Castro Valley and up Crow Canyon. It gathers emergency alerts, shelters and charging centers, sandbag sites, live conditions, prep tips and the nature-based work protecting our shoreline, all in one place.

- **Live site:** https://plantifysociety.github.io/ready/
- **On Plantify's website:** embedded on the [Hayward–Eden Shoreline page](https://www.plantify.org/hayward-eden-shoreline.html)

This page explains how to update the site without being a programmer. Most changes only mean editing one small text file.

> **The one big rule:** emergency information has to be right. Only add addresses, hours and phone numbers you've checked on an official page, and never remove a link without checking with the site's maintainer first.

---

## What's in this folder

| File or folder | What it is | Do you need to touch it? |
|---|---|---|
| `data/links.json` | Every link on the page, grouped into the three sections | **Yes**: to add or fix links |
| `data/places.json` | Charging centers, shelters and sandbag sites on the map | **Yes**: to add or fix places |
| `data/checklist.json` | The prep checklist items | Sometimes |
| `data/partners.json` | Partner logos and their links | Sometimes |
| `data/status.json` | Dated content: the El Niño status boxes, the hero wording, and (optionally) when the workshop recap ends | **Yes**: when NOAA posts an update |
| `index.html` | The page itself: headings, the El Niño status numbers, sandbag and road lists | Sometimes (see below) |
| `assets/` | Pictures, logos and the background video | When adding a logo |
| `css/`, `js/` | How the page looks and works | Usually not |
| `embed-snippet.html` | The code pasted into Weebly to show this page there. It opens the short "compact" view (`?view=compact`): "Find help near you" opens the map right there, and "See the full guide" opens the whole page in a new tab; delete that from the address to embed the full guide instead | Only if the Weebly embed breaks |
| `CLAUDE.md` | Technical notes for Claude (the AI assistant used to build this) and developers | No |

---

## Editing a data file

The files in `data/` are JSON, a simple text format. You can edit them right on GitHub: open the file, click the pencil icon, make your change and click **Commit changes**.

JSON is fussy about punctuation, so:

- **Copy an existing line and change it**, rather than typing a new one from scratch.
- Every entry ends with a **comma**, except the last one in its list.
- Text goes in **"straight double quotes"**. If your text needs a quote mark inside it, use an apostrophe ('), or write it as `\"`.
- Before saving, you can paste the whole file into [jsonlint.com](https://jsonlint.com/) to check it. If it says "Valid JSON," you're good.

If a JSON file has a mistake, that part of the page won't load (for example, the links area will show "The resource list couldn't load"). Fix the punctuation and it comes right back.

### Add a link

Open `data/links.json`. Find the section it belongs in (`emergency`, `prep` or `nature`) and copy a line from its `links` list:

```json
{"tag":"alerts","name":"AC Alert","about":"Register for Alameda County's emergency texts, calls and emails.","url":"https://www.alamedacountyca.gov/ready/connect.htm","urgent":true},
```

- `tag` is the small colored topic label on the card. Use one of: `alerts`, `live`, `roads`, `help`, `home`, `land`, `science`, `nature`.
- `name` is the title, and `about` is the one-sentence description.
- `url` is the full web address, starting with `https://`.
- `"urgent":true` (optional) gives it a red "Urgent" badge and keeps it visible in storm mode. Leave it off for everything else.

### Add a place to the map

Open `data/places.json` and copy a line:

```json
{"name":"Ashland Community Center","address":"1530 167th Ave, San Leandro, CA 94578","charging":true,"shelter":true,"lat":37.69382,"lng":-122.10728},
```

- Mark what it is with `"charging":true`, `"shelter":true` and/or `"sandbags":true`.
- `"note":"..."` (optional) adds a short note, such as who can use a sandbag site.
- **Finding `lat` and `lng`:** type the address into the [US Census geocoder](https://geocoding.geo.census.gov/geocoder/locations/onelineaddress?form). The result's "Coordinates" are X (that's `lng`, the negative number) and Y (that's `lat`).
- If you can't find coordinates, leave `lat` and `lng` out. The place still shows in the list with a "Find in maps" link, just without a pin.

### Add a checklist item

Open `data/checklist.json` and copy a line:

```json
{"id": "gutters", "text": "Clear gutters, downspouts and the storm drain nearest you"},
```

Give each new item its own short `id` (no spaces). People's ticks are saved by `id`, so you can add, remove or reorder items freely. If you only reword an item, keep its `id` so people's ticks stay.

### Add a partner logo

1. Upload the logo image into the `assets/` folder (PNG, SVG or WebP; a wide logo about 400–600 px wide works well).
2. In `data/partners.json`, copy a line and change the name, link and `"logo": "assets/your-file.png"`.
3. If the logo is white, add `"dark": true` so it gets a dark background.

### Update the El Niño status boxes (and let them expire)

Open `data/status.json`. Each box under `"items"` looks like this:

```json
{"big": "96%", "text": "NOAA odds of a very strong El Niño through January (Dec 10 update)", "until": "2027-01-14"},
```

- `big` is the large number or phrase, and `text` is the line under it.
- `until` is the **last day it shows** (year-month-day). After that, it hides itself. You can also add `"from": "2027-01-15"` so a box only appears starting that day, which is handy for lining up the next update ahead of time.
- When every box has expired, the whole status strip hides, so nothing out of date stays on the page.
- Update the `"asof"` line when you change the numbers.

The same file also controls:

- **`season`**: the hero headline and intro. Until `season.until` it says "Ready for El Niño"; after that it switches to the `after` wording ("Ready for storms"), so the site becomes an everyday emergency guide.
- **`workshop_until`**: not set, so the "Missed the workshop?" recap stays on for good. If you ever want it to go away on a date, add `"workshop_until": "YYYY-MM-DD"`; after that day the recap is removed and the hero's second button becomes "Find help near you."

**Preview a future date:** add `?today=2027-06-01` to the end of the page address (for example `https://plantifysociety.github.io/ready/?today=2027-06-01`) to see exactly what the page will look like that day.

The "Live now" tide box already shows the highest tide in the next 30 days straight from NOAA, so king tides are covered every year without anyone typing dates.

---

## Spanish (Español)

The whole page has a Spanish version. Visitors switch with the **Español / English** button at the top. Phones set to Spanish open in Spanish automatically, and the page remembers each person's choice.

- **Share a Spanish link:** add `?lang=es` to the address, for example `https://plantifysociety.github.io/ready/?lang=es`. This is handy for flyers and QR codes. `?lang=en` forces English.
- **Data files:** Spanish sits right beside the English, in fields that end in `_es`. When you add a link, add `name_es` and `about_es` too, and `url_es` if the site has its own Spanish page:

  ```json
  {"tag":"home","name":"Ready.gov: floods","name_es":"Ready.gov: inundaciones","about":"Before, during and after a flood.","about_es":"Antes, durante y después de una inundación.","url":"https://www.ready.gov/floods","url_es":"https://www.ready.gov/es/inundaciones"},
  ```

  The checklist uses `text_es`. The status boxes use `big_es` and `text_es`. Places use `name_es` and `note_es`. If a Spanish field is missing, the English shows instead, so nothing breaks.
- **Page text and messages** (headings, buttons, map labels, alert names): the Spanish is in `js/i18n.js`, listed next to the exact English. If you change English wording in `index.html`, change the matching line in `js/i18n.js` too, or that bit stays in English.
- **What stays in English:** official program and place names (AC Alert, community center names), and the Weather Service's own alert text, which it publishes in English. Alert *names* are shown in Spanish, using the Weather Service's official Spanish terms (Warning = Aviso, Watch = Vigilancia, Advisory = Advertencia).
- **Please have a native Spanish speaker review it.** The translation was written with an AI assistant. A note at the bottom of the Spanish page says it may contain errors.

---

## Editing `index.html`

A few things are still written directly in the page. Open `index.html` and use your browser's find (Ctrl+F or Cmd+F) to jump to them:

- **Sandbag sites list:** search for `id="sandbags"`. Each site is one `<div class="row">` line; copy one and edit it.
- **Roads that close first:** search for `id="roads"`, same pattern.
- **Storm mode phone numbers:** search for `class="sos"`.

Copy an existing line and change only the words between the tags (the parts between `>` and `<`).

---

## After changing styles or scripts: bump the version

If you (or a helper) change anything in `css/` or `js/`, also update the version tags in `index.html`. Search for `?v=` and change the code after it on all five lines (one CSS, four JS) to something new, for example today's date plus a letter: `?v=20270115a`. Otherwise, browsers that have seen the site before may keep showing the old version. Edits to the `data/` files don't need this.

---

## Seeing your changes

- **On the live site:** after you commit on GitHub, GitHub Pages usually updates within a minute or two. Refresh the page (on a phone, you may need to close and reopen the tab).
- **On your own computer (optional):** the page loads its data files, so it won't work by double-clicking `index.html`. Run a small local web server from this folder instead. On a Mac, open Terminal in the folder and run `ruby -run -e httpd . -p 8000` (or `python3 -m http.server 8000` if you have Python), then visit http://localhost:8000.

---

## The live parts of the page

The "Live now" strip and the map pull fresh public data while the page is open:

- **Weather alerts and radar:** National Weather Service / NOAA
- **Weather effect at the top of the page:** National Weather Service conditions at Plantify's community garden (rain, clouds, fog, sun or stars; the waves rise during a flood warning or advisory). To see how each one looks, add `?weather=rain` (or `storm`, `heavy`, `light`, `drizzle`, `chance`, `fog`, `cloudy`, `partly`, `sun`, `night`) to the page address, and `&flood=warning` to see the flood waves.
- **County road closures:** Alameda County Public Works (unincorporated county roads only, not city streets)
- **San Lorenzo Creek level:** U.S. Geological Survey stream gauge
- **Bay tides:** NOAA tide predictions (Alameda station)
- **Power outages:** PG&E's outage map
- **County emergency status:** the shelter, animal shelter, health, water and press release lines on the Alameda County Office of Emergency Services emergency page
- **Flood zones:** FEMA flood maps
- **Hazards at an address:** Cal OES MyHazards
- **Address lookup:** OpenStreetMap (addresses aren't saved)

If one of these services is down, its tile says "Unavailable" with a link to the source, and the rest of the page keeps working. No passwords or keys are needed for any of them.

---

## Questions

Plantify: [plantify.org/connect.html](https://www.plantify.org/connect.html)
