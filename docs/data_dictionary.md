# Data dictionary

The crash table has one row per collision ID. NYC Open Data supplies eight fields from [Motor Vehicle Collisions](https://data.cityofnewyork.us/d/h9gi-nx95).

| Source | Local name | Meaning |
|---|---|---|
| collision_id | collision_id | Required text primary key. Preserve leading zeros. |
| crash_date | day | ISO local calendar date within 2023–2025. |
| crash_time | hour | Local hour 0–23. Minutes are discarded after parsing. |
| borough | reported | Recognized original borough in title case, otherwise null. |
| longitude, latitude | raw coordinates and rounded site groups | Geographic coordinates in degrees. Use original precision for the spatial join. |
| number_of_persons_injured | injured | Number of people injured, integer ≥ 0. |
| number_of_persons_killed | killed | Number of people killed, integer ≥ 0. |

[NYC Planning boundaries](https://data.cityofnewyork.us/d/9nt8-h7nd) supply the NTA code, name, type, borough and polygon. A residential NTA has type 0.

| Derived field | Definition |
|---|---|
| nta | NTA2020 identifier of exactly one containing polygon, otherwise null. |
| borough | Polygon borough on a unique match, otherwise reported borough. Nullable. |
| year | Calendar year. Only the sensitivity output uses 0 for the pooled period. |
| harm | 1 if injured > 0 or killed > 0, otherwise 0. One crash can contribute at most 1. |
| crashes | Number of reports in a group. |
| affected | Sum of harm, including fatal crashes even when no injuries are recorded. |
| share | Affected divided by crashes in the same group. Displayed as a percentage. |
| missing | Reports without a usable original borough. |
| mapped | Reports with a unique NTA match, including special areas. |
| recovered | Reports with missing original borough and a unique NTA match. |
| recovered_affected | Recovered reports involving injury or death. |
| disagreement | Unique geographic match with a different known reported borough. |
| unknown_borough | Reports with neither a unique NTA match nor a valid reported borough. |
| hours, months | Counts of affected crashes indexed 0–23 and 0–11 respectively. January is index 0. |

The web export contains annual summaries keyed by borough and NTA. The browser adds counts before computing pooled shares. An average of borough percentages would weight unequal groups equally.

## Street detail

In `app/data.json`, `sites` maps each NTA code to rows of the form `[latitude, longitude, total2023, affected2023, total2024, affected2024, total2025, affected2025]`. One row represents a coordinate pair rounded to five decimals within a uniquely matched NTA. Counts are integers. Some groups contain one report. The export omits collision IDs, exact dates, individual report times and person counts at this level.

In `app/streets.json`, each example contains a bounding rectangle in south, west, north, east order. Street lines include the display label `stname_label`. Building polygons provide visual context. Neither layer contributes to the counts.
