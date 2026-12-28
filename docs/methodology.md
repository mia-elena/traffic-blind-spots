# Methodology and validation

## Study definition

The stakeholder is an NYC transportation safety analyst deciding which areas and time windows deserve a closer look. The unit is a unique crash report. The scope covers local crash dates from January 1, 2023 inclusive to January 1, 2026 exclusive. The upper bound includes all of December 31, 2025 without assuming how timestamps represent the end of a day.

## 1. Extraction

[The extractor](../scripts/extract.py) requests eight fields from NYC Open Data via Socrata. It obtains an initial source count using the same date filter as the page requests. Sorting on the unique collision ID gives the pages a consistent order for a fixed dataset. IDs remain text. The December 28 snapshot comprised ten pages of 25,000 reports and a final page of 23,485.

The client retries selected 429 and 5xx failures with backoff. HTTP errors, a short page, an empty result, missing or repeated IDs and a changed final count stop extraction. Each timestamped folder contains selected source values serialized to compact JSON, plus the original boundary response. The extractor writes the completion manifest last. SHA-256 checksums detect local changes to those files. They cannot prove upstream accuracy.

Offset pagination has no transactional snapshot guarantee. A source edit that leaves the row count unchanged may escape detection. Archive the exact snapshot when exact replay matters. The public artifact contains the [query and checksums](source.json), aggregates and simplified map boundaries. It excludes row-level files.

## 2. Cleaning and geographic assignment

1. Parse day and hour from NYC local fields. Require nonnegative integer counts for injuries and deaths. SQLite constraints reject missing keys, invalid hours and out-of-period days. Any failed constraint stops the build.
2. Normalize the reported borough to title case. Keep only one of the five recognized names. Retain the original normalized field separately from the resolved borough.
3. Convert coordinates to numeric. Consider points within a broad NYC bounding box of longitude −74.30 to −73.65 and latitude 40.45 to 40.95. Missing or out-of-range coordinates skip the spatial join. The source had 15,099 missing values in each coordinate field.
4. Create points in longitude, latitude order (EPSG:4326). Join them to the full-resolution NYC Planning NTA polygons in the same coordinate system. Require a unique strict interior match. A point exactly on a boundary or within multiple polygons receives no NTA, avoiding arbitrary assignments and duplicate rows.
5. Use the polygon borough on a unique match. Otherwise fall back to a valid reported borough. Keep all other records for citywide metrics. This prioritizes consistent nesting of areas within boroughs. It can propagate errors in the supplied coordinates.
6. For rendering only, project a copy to New York Long Island State Plane (EPSG:2263), simplify with a 75 US survey foot tolerance and return the map polygons to EPSG:4326 for Leaflet. GeoJSON uses longitude then latitude. Marker positions use latitude then longitude. The display is unsuitable for street-level measurements.

## 3. Reconciliation

| Check | December 28, 2026 snapshot |
|---|---:|
| Source count before and after, unique IDs, cleaned records | 273,485 each |
| Reports lacking an original borough | 64,023 |
| Missing borough recovered through a unique NTA match | 50,661 |
| Borough still unknown | 13,362 |
| Polygon and reported borough disagree | 158 |
| Matched to any NTA | 254,646 |
| Borough only | 5,477 |
| Injury or fatal crashes without an NTA | 8,072 |

The two partitions answer different questions. Missing original boroughs split into recovered and unknown. All reports split into NTA, borough only and unknown. The [annual audit](validation.csv) shows how completeness changed. Year-to-year comparisons require caution.

## 4. Analysis

[SQL](../sql/03_analysis.sql) groups by year, resolved borough and NTA, retaining null groups. An independent pandas aggregation of the same cleaned records uses `dropna=False`. Every group must agree on crash counts, affected crashes, people injured, people killed and missing original borough counts. Each hourly and monthly array must sum to the group's affected total. This validates aggregation logic. It cannot identify a mistake shared by both calculations during cleaning.

[The sensitivity query](../sql/05_sensitivity.sql) compares the original borough field to the resolved field using identical crash definitions. Year 0 denotes the pooled period. A crash can contribute once to each rule. Never sum across rules or combine year 0 with individual years. The original rule omits 64,023 reports from borough comparisons. The resolved rule omits 13,362 and assigns the 158 conflicts by coordinates.

Neighborhood rankings include the 197 residential NTAs of the 262 polygons in this snapshot. Special areas remain in broader totals. The share ranking requires at least 100 reports, a display rule to limit small-denominator swings. It is not a statistical significance test. Map shades vary continuously over the eligible comparison range. The scale changes with filters. Compare exact values across views.

## 5. What comes next

Review the high-count areas using street segments and local traffic volumes. Test whether the ranking holds with other minimum counts and after auditing coordinate disagreements. Investigate changes in reporting before attributing annual differences to transportation policy.

## Optional offline context layer

The [context builder](../scripts/context_map.py) uses 2023 Census Bureau files for visual orientation. These layers play no role in assigning boroughs, joining crashes or computing totals. The repository includes the prepared context so rebuilding the analytical pipeline does not require these downloads.

To regenerate it, download the [county boundaries](https://www2.census.gov/geo/tiger/GENZ2023/shp/cb_2023_us_county_500k.zip), [New Jersey roads](https://www2.census.gov/geo/tiger/TIGER2023/PRISECROADS/tl_2023_34_prisecroads.zip) and [New York roads](https://www2.census.gov/geo/tiger/TIGER2023/PRISECROADS/tl_2023_36_prisecroads.zip) to data/raw. Run from the repository root.

```sh
python scripts/context_map.py data/raw/cb_2023_us_county_500k.zip data/raw/tl_2023_34_prisecroads.zip data/raw/tl_2023_36_prisecroads.zip
cd app
npm run build
```

The overview includes simplified primary and secondary roads and a few manually positioned place labels.

## Street detail and marker counts

The build assigns an NTA before rounding coordinates. The 254,646 uniquely matched reports form 110,009 groups by NTA and coordinate pair rounded to five decimals. The build compares total and affected counts for each NTA and year against SQL. The 18,839 unmatched reports remain in citywide totals. Of these, 5,477 also count toward a borough.

**Explore crash sites** opens the coordinate with the highest matching count in the selected geography and period. The injury or fatal crash measure uses affected reports. Both total and share views use total reports for the street markers to avoid ranking sites by percentages with small denominators.

At zoom level 17 and above, Leaflet groups visible coordinates into 48 by 42 pixel cells and places the icon at the busiest coordinate in each cell. A single car with no badge represents one matching report. Nearby reports can separate when zooming or panning. These visual groups change with the screen and cannot serve as intersection rankings. A marker may appear over a building due to coordinate uncertainty. The symbol does not identify the vehicle type.

The [street context script](../scripts/street_context.py) stores a small area around each borough's most frequent coordinate across all three years. For other views, the [street layer](../app/src/streetLayer.ts) requests street names and building outlines from NYC Open Data for the visible rectangle. The requests contain no crash records. A 12-second timeout or a response at the 5,000-feature limit triggers a coverage notice. Crash counts remain available offline. Street and building geometry may have changed since a crash occurred.
