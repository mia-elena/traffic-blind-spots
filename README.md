# Traffic Blind Spots

[Crash explorer on GitHub Pages](https://mia-elena.github.io/traffic-blind-spots/) · [Presentation PDF](presentation/traffic-blind-spots.pdf) · [Validation results](docs/validation.csv)

**Mia Yabar · CUNY Tech Prep · NYC motor vehicle collisions, 2023–2025**

Where do reported crashes involving injury or death concentrate, and how much do missing locations change the answer?

A transportation analyst can use the map to shortlist areas for a corridor review. The report shows how the borough rankings change when coordinates supplement the original borough field. Comparing risk per trip would require traffic volumes.

![Reported crashes across the five boroughs, 2023–2025](docs/images/map.png)

## What the analysis found

**The location rule changes which borough leads by share.** Of 273,485 reports, 64,023 lacked a usable borough. Coordinates placed 50,661 of those in an NYC statistical area, including 22,990 crashes involving injury or death. The two highest shares switched places.

| Borough | Original borough field only | After mapping | Injury or fatal crashes after mapping | Total reports after mapping |
|---|---:|---:|---:|---:|
| Bronx | 43.44% | 44.36% | 17,960 | 40,489 |
| Brooklyn | 43.66% | 44.04% | 38,097 | 86,499 |
| Queens | 42.58% | 43.62% | 32,076 | 73,531 |
| Manhattan | 40.81% | 40.84% | 18,498 | 45,297 |
| Staten Island | 37.42% | 38.41% | 5,495 | 14,307 |

Both share columns divide crashes with at least one injury or death by all reports assigned to that borough under the same rule. A crash involving several injured people counts once. The gap between the Bronx and Brooklyn after mapping is only **0.31 percentage points**, calculated before rounding. A rank alone is a weak basis for allocating resources. [Compare both methods by year](docs/sensitivity.csv).

**Brooklyn had the greatest reported burden.** It accounted for 38,097 of the city's 118,128 injury or fatal crashes. Among residential Neighborhood Tabulation Areas (NTAs), Sunset Park (West) recorded 1,381 and Canarsie recorded 1,365. Start by reviewing corridors in both areas. Check whether high counts persist across years and collect pedestrian and vehicle volumes.

**The citywide peak was 5–6 p.m.** There were 7,989 injury or fatal crashes during that hour across three years. Check the local hourly profiles before scheduling field observations. Monthly totals pool calendar months across the selected years and do not adjust for the number of days.

![Hourly and monthly injury or fatal crash counts](docs/images/time.png)

## How to explore

Open [app/dist/index.html](app/dist/index.html) locally in a browser after downloading the repository. The analysis, crash markers and five street examples work offline. Other street and building detail loads from NYC Open Data when online.

1. The map opens with all five boroughs labeled by total reports. Use the top bar to choose a year, borough or measure. Click a borough to zoom in. Click it again to return to the city. Drag to pan, pinch or scroll to zoom, and use the layers control to toggle major roads and place names. The fit button restores the current selection.
2. Switch to **Injury or fatal crashes** and then **Injury or fatal crash share** to see how the comparison changes. Citywide totals include reports that could not be assigned to a borough.
3. For more detail, select **Neighborhoods**. Numbered markers show the leading areas where space permits. **Search neighborhoods** opens the full ranked list.
4. Choose **Explore crash sites** or zoom to street level. With the default filters, the map opens near Eastern Parkway and Buffalo Avenue in Brooklyn. Click a car to see reported crashes and how many involved injury or death. Zoom in to separate nearby locations.
5. Open **Analysis** to compare both location methods citywide and inspect the selected area's time profile. **About the data** explains coverage and exclusions. **Reset** restores the citywide map.

![Crash reports near Eastern Parkway and Buffalo Avenue, Brooklyn](docs/images/streets.png)

The map groups nearby reports under one car. Badges count crashes, regardless of the number or type of vehicles involved. The bottom count covers the visible map. The summary card covers the entire selection. Coordinates are approximate, so a marker over a building cannot establish that a crash occurred there.

[Compare borough shares](docs/images/boroughs.png) · [Explore neighborhood counts](docs/images/neighborhoods.png) · [Analysis report](docs/images/report.png) · [Mobile view](docs/images/mobile.png)

## From NYC Open Data to the browser

```mermaid
flowchart LR
  A[NYC crash API] --> C[Python extraction]
  B[NYC Planning NTAs] --> C
  C --> D[Raw pages and checksum manifest]
  D --> E[pandas and GeoPandas]
  E --> F[SQLite analysis]
  E --> G[pandas validation]
  F --> H{Totals match?}
  G --> H
  H -->|Yes| I[Aggregates and GeoJSON geometry]
  H -->|No| J[Stop build]
  I --> K[React and TypeScript app]
```

| Layer | Technology | Responsibility |
|---|---|---|
| Extraction | Python, requests, urllib3 | Request selected fields, retry transient failures, verify pages and unique IDs |
| Preparation | pandas, GeoPandas, Shapely, pyproj | Validate values, join coordinates to boundaries, project a display copy |
| Analysis | SQLite, SQL, JupyterLab | Store crash records locally, compare location rules, check aggregates |
| Web | React 19, TypeScript, Vite, Leaflet, CSS | Render the map and report from precomputed summaries |
| Hosting | Static files compatible with GitHub Pages | Serve the app without a backend or database credentials |

## Reproduce the analysis

### Frontend

The [React source](app/src/) separates the [typed data model](app/src/model.ts), [interactive Leaflet map](app/src/CrashMap.tsx), [analysis report](app/src/Report.tsx) and [dashboard controls](app/src/main.tsx). Vite bundles the summaries, React runtime, Lucide icons and CSS into one portable page. The checked-in build runs without Node. To develop or rebuild, use Node 24 and run the following from the project root.

```sh
cd app
npm ci
npm run build
npm test
npm run dev
```

The browser test requires Google Chrome. It checks the offline build, filter combinations, map interaction, search and mobile width. Run `npm test -- --screenshots` from the app directory to refresh the dashboard images. Stop the development server with Ctrl+C. After updating the data, run `npm run build` again inside `app/` to refresh the offline page.

### Data pipeline

Run from the repository root. The pipeline was tested with Python 3.14.5. The examples use macOS or Linux.

```sh
python3 -m venv .venv
source .venv/bin/activate
python -m pip install -r requirements.txt
python scripts/extract.py
python scripts/build.py
python -m unittest discover -s tests -v
```

Skip environment creation when reusing an existing environment. The API accepts an optional `SOCRATA_APP_TOKEN` environment variable. Keep credentials out of the repository. To rerun the notebooks, install `requirements-notebook.txt` and run `jupyter lab`. The optional dependencies file preserves earlier database and API ideas and is unused by this build.

- [Extraction](scripts/extract.py) downloads a new timestamped snapshot to `data/raw/`. An interrupted download has no completed manifest. The live source can change, so a fresh download may yield different figures.
- [Build](scripts/build.py) uses the newest completed snapshot with boundary data. Reuse it to work offline. It writes a local CSV and SQLite database in `data/processed/`, plus aggregate outputs in `docs/` and `app/data.json`.
- Optional after a data refresh, run `python scripts/street_context.py` to cache street names and building outlines around the most frequently reported coordinate in each borough. Rebuild the app to bundle the updated files.
- [Cleaning notebook](notebooks/02_cleaning.ipynb) compares raw and processed IDs. [Analysis notebook](notebooks/03_analysis.ipynb) independently checks the SQL results against the CSV.
- [SQL](sql/) includes schema constraints, coverage checks, counts, window rankings, sensitivity analysis and time profiles. To inspect the results with the SQLite CLI, run `sqlite3 -header -column data/processed/crashes.sqlite < sql/04_rankings.sql`.
- The committed bundle supports the [offline tests](tests/test_pipeline.py) without downloading raw data. The README, slides, notebook outputs and screenshots describe the December 28, 2026 snapshot. Refresh those artifacts after any new extraction.

## Coverage and limitations

The map assigned 254,646 reports to 2020 NTAs (93.1%). Another 5,477 had only a usable borough. The remaining 13,362 contribute to citywide counts. These differences explain why map totals can fall below city totals. The point-in-polygon rule also disagreed with 158 recorded boroughs. Neither source independently verifies the true crash site.

Reporting completeness varies by year. NTAs approximate neighborhoods and vary in area, road length and travel volume. The analysis describes reported crashes, cannot establish causes and does not estimate the probability of injury on a trip.

[Methods and checks](docs/methodology.md) · [Data dictionary](docs/data_dictionary.md) · [Extraction manifest](docs/source.json)

## Sources

- [NYC Open Data, Motor Vehicle Collisions — Crashes](https://data.cityofnewyork.us/d/h9gi-nx95)
- [NYC Department of City Planning, 2020 Neighborhood Tabulation Areas](https://data.cityofnewyork.us/d/9nt8-h7nd)
- [NYC Street Centerline](https://data.cityofnewyork.us/d/inkn-q76z) and [Building Footprints](https://data.cityofnewyork.us/d/5zhs-2jue) provide street-level context only.
- [U.S. Census Bureau, 2023 cartographic boundaries](https://www.census.gov/geographies/mapping-files/2023/geo/carto-boundary-file.html) for surrounding land only. The [optional context script](scripts/context_map.py) combines the county shapefile with [2023 TIGER/Line primary and secondary roads](https://www2.census.gov/geo/tiger/TIGER2023/PRISECROADS/) for New York and New Jersey. See the [Leaflet license](app/leaflet-license.txt).
- Inter Tight and IBM Plex Mono are bundled locally under the SIL Open Font License.
- Presentation technology marks from [Simple Icons](https://simpleicons.org/). Trademarks belong to their owners.

AI assistance supported pipeline implementation, frontend development, testing and documentation. The SQL, validation tables and notebooks make the analytical choices inspectable.
