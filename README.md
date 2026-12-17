# DealScore – Car Deal Analyzer for avto.net

A Chrome/Edge extension that tells you whether a used car on [avto.net](https://www.avto.net) is a good deal and what to check before you buy it.

> [!WARNING]
> **DealScore is a guide, not advice.** It doesn't recommend buying or avoiding any car, and its scores, price estimates and known issues can be wrong. Always inspect the car, check its history and decide for yourself. See the [disclaimer](#disclaimer).

![DealScore on a real avto.net listing](Assets/screenshots/captur-overview.png)

## Features

| | |
|---|---|
| **0–100 deal score** | Weighted from six categories: price vs market, mileage, history & owners, model reliability, age & condition, and resale & parts. Choose a profile (Balanced, Bargain hunter, Reliability first, Resale value). |
| **EU market comparison** | Looks up comparable cars on AutoScout24 in DE, AT, IT, FR, NL, BE, ES and LU: same model, fuel and gearbox, ±1 year, similar km and power, and every listing re-checked for engine size (±3%). Searches where AutoScout24 doesn't recognise the model are discarded instead of comparing against the whole brand. Shows the typical EU price for that year and mileage, with a link to the listings. |
| **Market price estimate** | Blends EU listings, avto.net prices learned while you browse search results, and rough reference data. The confidence label (low/medium/high) shows how much data it's based on. |
| **From the listing** | Shows what the listing actually says: the seller's ticked condition boxes, quotes from their comment, warranty, inspection date and notable equipment. Each is quoted in Slovene with its English meaning. |
| **Known issues** | A curated database of documented problems covering 860+ avto.net models across 40+ brands (PureTech wet belt, 1.5 BlueHDi 7 mm camshaft chain, BMW N47 timing chain, VW DQ200 DSG, Renault 1.2 TCe oil burning, Ingenium oil dilution, Subaru boxer-diesel crankshaft…). Each is matched to the car's **year, fuel, engine size and gearbox** and marked *likely* or *possible*, with repair cost and what to check. Shared engines are recognised across brands (e.g. BMW's N47 in Toyotas, Renault's 1.5 dCi in Mercedes, PSA's 1.6 diesel in Volvo/Ford/Mazda), so models not listed by name still get their engine's problems. Measured against avto.net's full make → model catalog (`npm run coverage`): 50% of all models have their own entry and another 22% get engine-family matching; the rest are mostly classics, supercars and brand-new models without a documented track record. On 700 live listings, 98% got known-issue data. Engines revised during production are split by year: each problem says when it was fixed (e.g. *1.2 TCe: fixed in early 2016 with revised pistons and software*), and cars built after the fix get a positive note instead of the warning (e.g. the 1.5 BlueHDi's stronger 8 mm chain from 2023, the chain on 2023+ PureTech hybrids, the 1.0 EcoBoost's chain from 2019). New cars, whose listings have no registration year, are treated as this year's car. When nothing documented matches, the panel says so instead of showing generic filler. |
| **Red-flag detection** | Reads the Slovene listing text for accidents, faults, paperwork problems and imports. It understands negation ("vozilo **ni bilo** karambolirano" is a positive), matches whole words only ("istočasno" is not "toča"), and ignores dealer service ads. Serious flags cap the score; scratches and dents are a minor note. |
| **Inspection checklist** | Tailored to fuel type, gearbox, mileage and known issues. Your ticks are saved per listing. |
| **Ask the seller** | A ready-to-send message in Slovene with the right questions for this car, plus an English translation. |
| **Negotiation plan** | Opening offer, target and walk-away price, with each argument priced in €, including EU prices when they're lower. |
| **Running costs** | Yearly fuel, insurance, registration, maintenance and value loss for your km/year. Petrol and diesel prices are read daily from [AMZS](https://www.amzs.si/na-poti/cene-goriv-po-evropi) (source and date shown in the panel); LPG and electricity are yours to set. Plug-in hybrids are costed as petrol plus electricity, weighted by your share of electric driving (default 40%). |
| **My car** | Enter the car you drive now with your real insurance premium, casco and consumption. Every listing's insurance and fuel estimate is calibrated to it (factors limited to 0.6–1.6 and 0.7–1.5), and the Costs tab shows **Vs my car**: the yearly and monthly difference per cost line, what your car is worth, and the net cost of switching after 1 and 3 years. Compare adds a 3-year total cost for each car and yours. |
| **Results badges** | Every listing in search results, promoted ones included, gets a score badge with a hover breakdown, plus *Sort by score*, *Jump to best* and *Hide < 60*. |
| **Watchlist & price tracking** | Save cars with ☆. DealScore records price changes each time you see them again and shows drops with sparklines. |
| **Compare** | Up to three saved cars side by side, with the best value in each row highlighted. |
| **Quality of life** | Dark/light/auto theme, draggable panel, minimise to a pill, `Alt+Shift+D` toggle, toolbar badge with the score, JSON backup/restore (settings, My car, watchlist, checklist ticks, recently viewed). |

## Screenshots

Taken on real avto.net listings (October 2026). Seller names, phone numbers, e-mails and addresses are blurred.

**Listing panel.** A 2016 Peugeot 308 1.2 PureTech: the engine's known wet-belt problem is flagged as *likely*, the price matches 40 comparable EU listings, and the negotiation plan uses both.

| Known issues | Negotiation |
|---|---|
| ![Known issues](Assets/screenshots/p308-issues.png) | ![Negotiation](Assets/screenshots/p308-negotiate.png) |
| **Checklist** | **Running costs** |
| ![Checklist](Assets/screenshots/p308-checklist.png) | ![Costs](Assets/screenshots/p308-costs.png) |

**From the listing.** The seller's own condition boxes and equipment, translated (2023 Renault Captur, 15% below the EU median).

![From the listing](Assets/screenshots/captur-listing.png)

**Search results.** Score badges with a hover breakdown, and the toolbar for sorting and filtering.

| Badges | Sorted by score |
|---|---|
| ![Results](Assets/screenshots/results-top.png) | ![Sorted](Assets/screenshots/results-sorted.png) |

**Popup.** Watchlist, compare and settings. The notes and price history in the watchlist are example data.

| Watchlist | Compare | Settings |
|---|---|---|
| ![Watchlist](Assets/screenshots/popup-saved.png) | ![Compare](Assets/screenshots/popup-compare.png) | ![Settings](Assets/screenshots/popup-settings.png) |

## Install and run

DealScore isn't on the Chrome Web Store yet, so you load it yourself. It works in Chrome, Edge, Brave and other Chromium browsers.

**1. Get the files**

- On this page click **Code → Download ZIP** and unzip it somewhere you'll keep it, e.g. `Documents\DealScore`. Chrome runs the extension from that folder, so don't delete it afterwards.
- Or clone it: `git clone https://github.com/kevinm124/Car-deal-score-extension.git`

**2. Load it into the browser**

1. Open `chrome://extensions` (Edge: `edge://extensions`).
2. Turn on **Developer mode** (top right).
3. Click **Load unpacked**.
4. Select the folder that contains `manifest.json`. After unzipping, that's usually the inner `Car-deal-score-extension-main` folder.
5. DealScore appears in the list. Pin it with the puzzle-piece icon in the toolbar to keep it handy.

**3. Use it**

- Open any car listing on [avto.net](https://www.avto.net). The DealScore panel opens on the right with the score, market price, known issues, checklist and negotiation tips.
- Search results get a score badge on every car, plus a toolbar at the bottom to sort by score.
- Click the DealScore icon in the toolbar for your saved cars, the side-by-side comparison and settings. **Alt+Shift+D** shows or hides the panel.
- Optional: open the **My car** tab in the popup and enter the car you drive now, with your real insurance premium, casco and consumption. From then on every listing's Costs tab is calibrated to what you actually pay and shows how the car compares with yours.

**Updating**

Unpacked extensions don't update by themselves.

1. Get the new files: download the ZIP again and replace the folder's contents, or run `git pull`.
2. Click **↻ Reload** on DealScore's card in `chrome://extensions`. The card shows the version number.

Keep the same folder: removing the extension and loading a new folder resets your saved cars and settings.

**If it doesn't load**

- **"Manifest file is missing"**: you picked the outer folder. Choose the one with `manifest.json` in it.
- **Nothing shows on avto.net**: reload the avto.net tab after installing, and check that the switch in the popup is on.

## How scoring works

Each category scores 0–100. The overall score is their weighted average:

| Category | Balanced weight | What it looks at |
|---|---|---|
| Price vs market | 30% | Asking price vs estimate (pulled toward neutral when the estimate is uncertain). |
| Mileage | 20% | km/year for the age, total km, odometer-rollback hints, diesel short-trip use. |
| History & owners | 15% | Owner count, service book, warranty, imports, damage wording. |
| Model reliability | 15% | Curated known issues weighted by severity, and whether they match this engine. |
| Age & condition | 10% | Age, technical inspection validity, Euro class, garage-kept, rust mentions. |
| Resale & parts | 10% | How many are registered in Slovenia (parts, mechanics, resale speed). |

Caps: accident/damage wording caps the score at 45, "faulty / not drivable" at 35. A likely engine-threatening known issue limits the score to 82 until the seller proves it was fixed.

Verdicts: **Great deal** 85+, **Good deal** 72+, **Fair** 58+, **Caution** 42+, **Risky** below 42.

### Market estimate

Three sources are blended, each comparable adjusted to the car's year and mileage:

1. **EU listings (AutoScout24).** Up to 40 comparable cars, found by the background worker and cached for 12 hours. Filters loosen step by step (power, then km, then gearbox) until at least 5 matches are found.
2. **Learned avto.net prices.** Every search-results page you view is remembered locally as comparables for that model.
3. **Reference data** (`marketPrices.json`). A rough price per model on a depreciation curve. Only a weak fallback, always *low* confidence.

The more comparables, the higher the confidence and the narrower the fair-price range. A price far below a well-supported estimate caps the score at 70 (possible scam or hidden damage).

## How running costs work

The Costs tab estimates a year of ownership at your km/year (default 15,000):

| Line | How it's estimated |
|---|---|
| Fuel / charging | Listing's consumption (or a default for the fuel type) × km × price. Petrol 95 and diesel prices come from AMZS, read once a day; LPG and electricity are set in Settings. If AMZS can't be read, the last prices it gave are used for up to a week, then your own. |
| Plug-in hybrid | Costed as two cars: electricity at 18 kWh/100 km for your electric share (Settings, default 40%) and petrol at 6.5 l/100 km for the rest. The official combined figure is ignored because it assumes a charged battery. |
| Insurance | Liability by power, plus casco as a share of the car's value. Without My car, casco is assumed for cars under 5 years old. |
| Registration + vignette | Registration fees, road-use tax by power and the yearly vignette. |
| Maintenance & repairs | Grows with age and mileage, higher for premium brands, plus an allowance for matched known issues. |
| Value loss | Expected drop in market value over the next year. |

### My car

My car is stored in `chrome.storage.sync` and used in three ways:

1. **Calibration.** DealScore runs its own formulas on your car and compares them with what you entered. *Insurance factor* = your premium ÷ the formula's premium (limited to 0.6–1.6); *consumption factor* = your real consumption ÷ the default for your fuel (limited to 0.7–1.5). Both factors are applied to every listing, and the hint under each line says when a figure is calibrated. Your casco choice applies to every listing too, unless you pick *Casco on listings: Under 5 years* in Settings.
2. **Vs my car** (panel, Costs tab). The difference per cost line per year and per month, your car's value (learned avto.net prices and reference data, plus AutoScout24 if you press *Check EU prices* in the popup), and the net cost of switching: asking price − your car's value, plus the yearly cost difference after 1 and 3 years.
3. **Compare** (popup). A *Total cost, 3 years* row for each car: 3 years of fuel, insurance, registration and maintenance, plus the value lost between the asking price and the expected value in 3 years. The same figure for your car (its value instead of a price) is shown under the table, and each car shows the difference.

## Project layout

```
manifest.json            MV3 manifest
src/lib/                 shared logic (also runs in Node for tests)
  util.js data.js        helpers, DB loading and make/model matching
  market.js              price estimate
  scoring.js             categories, text rules, verdicts
  insights.js            checklist, negotiation, costs (+ My car calibration), seller message
  fuel.js                AMZS fuel-price parsing and merging into settings
  mycar.js               My car: valuation, calibrated costs, listing comparison, 3-year cost
  parser.js              avto.net detail + results page parsing
  eu.js                  AutoScout24 search URLs + result parsing (EU comparison)
  store.js               chrome.storage (settings, watchlist, comps, history)
src/data/knownIssues.js  curated engine/year-aware problem database
src/content/             details.js (panel), results.js (badges)
src/ui/                  panel.css (shadow DOM), results.css
src/popup/               watchlist, compare, recent, my car, settings, welcome
src/background.js        toolbar badge, keyboard command, EU lookup + cache, AMZS fuel prices
issues.json              generic fallback issue list
marketPrices.json        reference prices
popularity.json          registered cars per model in Slovenia (built from carDB/)
tests/                   unit tests + HTML fixtures mirroring avto.net markup
```

## Development

```bash
npm install   # test-only dependency (linkedom); not part of the extension
npm test
```

- `tests/fixtures/details.html` and `tests/fixtures/results.html` mirror avto.net's markup and load the content scripts with a stubbed `chrome` API; `tests/fixtures/popup.html` does the same for the popup. Serve the repo root (`python -m http.server`) or open them in a browser started with `--allow-file-access-from-files` to work on the UI without hitting avto.net. To start with data, set `localStorage.dealscoreSeed` (see `chrome-stub.js`) and reload.
- `tests/fixtures/amzs.html` is a saved copy of the AMZS fuel-price page; if AMZS changes its layout, save the new page there and fix `src/lib/fuel.js` until `npm test` passes.
- `npm run build:popularity` rebuilds `popularity.json` from `carDB/slovenia_car_db_final.json`. The old `sloveniaPopularity.json` lost every model with digits in its name.
- To add a known problem, edit `src/data/knownIssues.js`. Filter it with `y`, `fuel`, `gear`, `eng`/`ccm` so it only matches the affected cars. If it was fixed later, add `fixed: { year, text, note }`; if a revised engine still has a (smaller) problem, add it as a separate entry and list it in `COMPANIONS` so every model that names the original gets it too.

## Ideas for next versions

- Support more sites (bolha.com, mobile.de, willhaben.at) by adding a parser per site.
- VIN lookup links (carVertical/Autodna) prefilled from the listing.
- Price-drop notifications for saved cars, using a periodic background check.
- Photo checks (stock photos, number plates hidden, photos reused across listings).
- Leasing/credit calculator next to the negotiation plan.

## Privacy

Settings, My car, watchlist, checklist ticks and learned prices are stored only in your browser (`chrome.storage`). My car and settings use `chrome.storage.sync`, so they follow your browser profile if you have browser sync on.

DealScore makes two kinds of network request, and neither includes anything about you:

- **EU market comparison**: a search on autoscout24.com with the car's make, model, year range, km range, fuel, gearbox and power (for a listing, or for My car when you press *Check EU prices*). It can be switched off in Settings.
- **Fuel prices**: a plain request for the public AMZS page [Cene goriv po Evropi](https://www.amzs.si/na-poti/cene-goriv-po-evropi), at most once a day (the result is cached for 24 hours). No parameters are sent. Switch off *Fuel prices from AMZS* in Settings to use your own prices instead.

## Disclaimer

DealScore is an informational tool only. It does not recommend, encourage or discourage buying any vehicle, and nothing it shows is professional, mechanical, legal or financial advice.

- **Scores are heuristics.** The deal score, verdicts and "good deal" labels are automated estimates built from the listing text and general rules. They are not an assessment of any specific car.
- **Prices are estimates.** Market values come from other asking prices (avto.net, AutoScout24) and reference data. They can be incomplete, out of date or wrong for a particular car.
- **Known issues are general.** They describe problems reported for a model or engine in general. A specific car may have none of them, or may have problems that aren't listed.
- **Running costs are rough.** Insurance, registration and maintenance come from simple formulas, and fuel prices are national averages. Calibrating with My car makes them closer to what you pay, but they are not quotes.
- **Listing data comes from the seller.** DealScore only reads what the listing says. It can't verify mileage, damage, service history or ownership.

Before you buy, inspect the car in person, have an independent mechanic do a pre-purchase inspection and check the vehicle's history and documents. Any decision to buy, and its consequences, is yours alone. The software is provided "as is", without warranty of any kind, and the author is not liable for any loss or damage arising from its use.

DealScore is not affiliated with or endorsed by avto.net, AutoScout24 or AMZS.
