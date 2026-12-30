# From Sparks · GreenLanes

Personal green lane finder for planning **legal** green laning drives in England and Wales by 4x4.

## Use it

Double-click `web/index.html` – it opens in your browser. Zoom into an area (zoom level 11+) and lanes load from OpenStreetMap.

If the page stays blank when opened that way, run it as a tiny local website instead:

```
npm run serve
```

then open http://localhost:8080

## Add the council data (once, then monthly)

This is what lets lanes show green. It downloads the byway data that 149 councils publish openly (via rowmaps.com) and turns it into map files in `web/data/official/`.

1. You need Node.js on Windows: in a terminal type `node -v`. If that fails, install the LTS version from https://nodejs.org
2. In the project folder run: `node data-pipeline/build-official.mjs`
   (If you use `npm`, type `npm.cmd` instead of `npm` – Windows PowerShell blocks plain `npm`.)
3. It takes a few minutes the first time. It also pins TROs to their council routes, so afterwards rebuild the app with `npx.cmd mix --production` (run `npm.cmd install` once first if you haven't). Refresh the app afterwards. Run it again monthly (add `--refresh` to force fresh downloads).

## Using it

- **Search** (top bar): a village, a lane name, an OS grid ref, coordinates, a Google Maps link, or paste a GPX/KML route. Use the GPX button to open a file.
- **Chips** under the search: ✓ Legal only, show/hide each status, hide boring lanes, avoid scratchy lanes, saved only.
- **Tap a lane** for its legal status, what to check, Plan / Save / Google / Waze buttons, satellite and Street View links, TROs and your notes.
- **Lanes** lists every lane in view, nearest first. **Saved** has your lanes and drives. **Settings** has your vehicle width, lane speed and backups.
- **Plan**: add a lane (Plan button), set a start (My location or Pick on map), choose your time, then Auto-fill with similar legal lanes nearby and Build route. You get the total time, a check-list for any amber lanes, Google/Waze buttons for each leg, GPX download and Save drive.

## What the colours mean

- **Green, solid** – a BOAT in official council data, data less than 2 years old, and no TRO found for a 4x4 on the day.
- **Amber, dashed** – unconfirmed. Check the council map, TROs and signs before driving.
- **Red, dotted** – not for vehicles or closed to you (restricted byway, bridleway, TRO, too narrow, no recorded rights).

A lane with no TRO listed is **not** proof it's open. The TRO list is a seed of 180 entries from national park and council pages and has not been checked line by line yet.

## Make changes (same steps as eddieandmatt)

1. `npm install`
2. `npx mix watch` while editing, or `npx mix --production` to build
3. `npm test` runs the logic tests (legal status, parsing, lane estimates, saved lanes)

## Where things are

- `src/js/lib/` – the rules: `legal.js` (status), `parse.js` (paste box), `attributes.js` (boring / paint risk), `overpass.js` (loading lanes), `storage.js` (saved lanes), `geo.js`
- `src/js/components/` – map, lane panel, paste box, saved lanes, filters, settings
- `src/js/data/tros.json` – TRO list used by the app (copy of `data-pipeline/tro-seed.json`)
- `src/scss/` – styles, split like eddieandmatt (`_settings`, `_variables`, `_mixins`, `_utilities`, `chrome/`, `components/`)
- `web/` – the page and built files
- `docs/` – design, build plan and brand notes
- `data-pipeline/` – TRO research and (next) the council data scripts

## Data and credits

Map data © OpenStreetMap contributors (ODbL). Base maps: OpenFreeMap, OpenTopoMap. Place search: Nominatim. TRO sources are listed in `data-pipeline/tro-sources.md`.

## Put it on your phone (free GitHub Pages site)

Phones can't open the app from your laptop's folder, so it needs a web address. This publishes only the app; your saved lanes and drives stay on each device. Personal notes (`docs/`, `PROJECT-PROMPT.md`, `OVERNIGHT-SUMMARY.md`) are excluded by `.gitignore`.

1. On github.com (sign in or create a free account): **New repository** → name it `greenlanes` → **Public** → don't add a README → **Create repository**.
2. In the project folder terminal:
   ```
   git init
   git add .
   git commit -m "GreenLanes: legal lane map, drive planner and live track" -m "Map-first green lane finder for England and Wales with council rights-of-way data, TROs, 2-hour drive planner with Google/Waze legs and GPX, live track recording with learned lane times, installable and offline-ready."
   git branch -M main
   git remote add origin https://github.com/YOUR-USERNAME/greenlanes.git
   git push -u origin main
   ```
3. Before pushing (step 2): make a folder `.github\workflows` in the project folder and move `setup\pages.yml` into it. (Windows File Explorer won't let you type a name starting with a dot – in the terminal run `mkdir .github\workflows` then `move setup\pages.yml .github\workflows\`.)
   Then on GitHub: the repository's **Settings → Pages → Source: GitHub Actions**.
4. Open the **Actions** tab and wait for **Publish GreenLanes** to go green (about 5 minutes – it downloads the council data itself). It re-runs on the 1st of every month to refresh the data.
5. Your app is at `https://YOUR-USERNAME.github.io/greenlanes/`. On an iPhone: open it in Safari → Share → **Add to Home Screen**. On Android: Chrome ⋮ → **Install app**.
6. Before a drive with no signal: build the drive, then press **Download maps for this drive**.

## Lanes Journal (public trip write-ups)

The journal is at `journal.html` on the site (✎ Journal in the app's top bar).

To write a post: build a drive in **Plan**, press **Write journal post**, add a title, write-up and photos, then **Download post file**. Put the file in `web/posts/`, run `node data-pipeline/build-journal.mjs` (updates the list of posts), then commit and push. Posts are public: only include lanes you've driven legally and nothing private.

## Terms of use

Visitors must accept the terms (src/js/components/terms.js) before using the map. Changing `TERMS_VERSION` makes everyone accept again.
