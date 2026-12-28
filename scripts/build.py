"""Validate raw files, assign geographic areas, build SQLite and publish aggregates."""
import hashlib
import json
from pathlib import Path
import sqlite3

from shapely import set_precision
from shapely.geometry import mapping
from shapely.ops import polylabel

import geopandas as gpd
import pandas as pd

OUT = Path("data/processed")


def read_snapshot():
    files = [p for p in sorted(Path("data/raw").glob("*/manifest.json"))
             if (p.parent / "areas.geojson").exists()]
    if not files:
        raise FileNotFoundError("Run scripts/extract.py first.")
    path = files[-1]
    info = json.loads(path.read_text())

    def checked(name, digest):
        data = (path.parent / name).read_bytes()
        if hashlib.sha256(data).hexdigest() != digest:
            raise ValueError(f"Checksum mismatch in {name}")
        return data

    areas = gpd.GeoDataFrame.from_features(
        json.loads(checked("areas.geojson", info["boundary_hash"])), crs=4326)
    raw = pd.DataFrame([row for name, digest in info["sha256"].items()
                        for row in json.loads(checked(name, digest))])
    if len(raw) != info["rows"] or not raw.collision_id.is_unique or raw.collision_id.isna().any():
        raise ValueError("Crash ID reconciliation failed")
    if not areas.nta2020.is_unique or areas.boroname.nunique() != 5:
        raise ValueError("Invalid boundaries")
    return info, raw, areas


def clean(raw, areas):
    day = pd.to_datetime(raw.crash_date).dt.strftime("%Y-%m-%d")
    hour = pd.to_datetime(raw.crash_time, format="%H:%M").dt.hour
    result = pd.DataFrame(dict(collision_id=raw.collision_id, day=day, hour=hour))
    for name in ("injured", "killed"):
        values = pd.to_numeric(raw[f"number_of_persons_{name}"])
        if not (values.ge(0) & values.mod(1).eq(0)).all():
            raise ValueError(f"Invalid {name} count")
        result[name] = values.astype(int)

    reported = raw.borough.str.strip().str.title()
    result["reported"] = reported.where(reported.isin(areas.boroname))
    x, y = (pd.to_numeric(raw[c], errors="coerce") for c in ("longitude", "latitude"))
    valid = x.between(-74.3, -73.65) & y.between(40.45, 40.95)
    points = gpd.GeoDataFrame(index=raw.index[valid], crs=4326,
                              geometry=gpd.points_from_xy(x[valid], y[valid]))
    matches = points.sjoin(areas, predicate="within")
    # Never duplicate crashes or make arbitrary choices for overlapping polygons.
    matches = matches[~matches.index.duplicated(keep=False)]
    result["nta"] = matches.nta2020
    result["borough"] = matches.boroname.reindex(result.index).fillna(result.reported)
    return result


def map_data(areas):
    """Use feet for simplification and output WGS84 GeoJSON for Leaflet."""
    projected = areas.to_crs(2263)
    boroughs = projected.dissolve(by="boroname").geometry.simplify(75).to_crs(4326)
    outlines = {b: mapping(set_precision(geom, 0.00001)) for b, geom in boroughs.items()}

    def anchor(geom):
        largest = max(geom.geoms, key=lambda p: p.area) if geom.geom_type == "MultiPolygon" else geom
        return polylabel(largest, tolerance=100)

    anchors = projected.geometry.apply(anchor).to_crs(4326)
    display = projected.geometry.simplify(75).to_crs(4326)
    shapes = {}
    for i, a in areas.iterrows():
        pt = anchors[i]
        shapes[a.nta2020] = dict(
            name=a.ntaname, b=a.boroname, residential=a.ntatype == "0",
            anchor=[round(pt.y, 5), round(pt.x, 5)],  # Leaflet markers use latitude first.
            geometry=mapping(set_precision(display[i], 0.00001))
        )
    return shapes, outlines


def analyze(df, con):
    """Compute the dashboard tables and verify each group against pandas."""
    con.executescript(Path("sql/01_schema.sql").read_text())
    df.to_sql("crashes", con, if_exists="append", index=False)

    def query(file):
        return pd.read_sql_query(Path("sql", file + ".sql").read_text(), con)

    audit = query("02_validation")
    stats = query("03_analysis")
    sensitivity = query("05_sensitivity")
    if set(audit.year) != {2023, 2024, 2025} or audit.records.sum() != len(df):
        raise ValueError("Study years or row count failed reconciliation")
    print(audit.to_string(index=False))
    print(query("04_rankings").to_string(index=False))
    # Check every geography/year aggregate against pandas before publishing.
    keys = ["year", "borough", "nta"]
    expected = (df.assign(year=df.day.str[:4].astype(int), affected=(df.injured + df.killed > 0),
                          missing=df.reported.isna(), crashes=1)
                .groupby(keys, dropna=False)[["crashes","affected","injured","killed","missing"]]
                .sum().reset_index())
    pd.testing.assert_frame_equal(stats.sort_values(keys).reset_index(drop=True),
                                  expected, check_dtype=False)
    rows = json.loads(stats.to_json(orient="records"))
    by_key = {(r["year"], r["borough"], r["nta"]): r for r in rows}
    for field, size in [("hour",24), ("CAST(substr(day,6,2) AS INTEGER)-1",12)]:
        label = "hours" if size == 24 else "months"
        for row in rows:
            row[label] = [0] * size
        for yr, b, n, i, value in con.execute(
                f"SELECT year, borough, nta, {field}, SUM(harm) FROM outcomes GROUP BY 1,2,3,4"):
            by_key[yr,b,n][label][i] = value
        if any(sum(row[label]) != row["affected"] for row in rows):
            raise ValueError("Time series failed reconciliation")
    return rows, audit, sensitivity


def summarize_sites(raw, df, rows):
    """Group matched points by NTA and coordinates, retaining only annual counts."""
    points = df.loc[df.nta.notna(), ["nta", "day", "injured", "killed"]].copy()
    for field in ("latitude", "longitude"):
        points[field] = pd.to_numeric(raw.loc[points.index, field]).round(5)
    points["year"] = points.day.str[:4].astype(int)
    points["harm"] = (points.injured + points.killed > 0).astype(int)
    groups = points.groupby(["nta", "latitude", "longitude", "year"]).harm
    counts = groups.agg(["size", "sum"]).unstack("year", fill_value=0)
    # [lat, lon, total23, harm23, total24, harm24, total25, harm25]
    columns = [(key, year) for year in (2023, 2024, 2025) for key in ("size", "sum")]
    counts = counts[columns]
    sites = {}
    for index, values in zip(counts.index, counts.to_numpy().tolist()):
        code, lat, lon = index
        sites.setdefault(code, []).append([lat, lon, *values])
    by_area = counts.groupby(level="nta").sum()
    for row in rows:
        if row["nta"] is None:
            continue
        for key, metric in [("size","crashes"), ("sum","affected")]:
            if by_area.at[row["nta"], (key, row["year"])] != row[metric]:
                raise ValueError("Street counts disagree with SQL")
    print(f"Mapped reports: {len(points):,}. Coordinate groups: {len(counts):,}.")
    return sites


def main():
    info, raw, areas = read_snapshot()
    df = clean(raw, areas)
    OUT.mkdir(parents=True, exist_ok=True)
    db = OUT / "build.tmp"
    db.unlink(missing_ok=True)
    con = sqlite3.connect(db)
    try:
        rows, audit, sensitivity = analyze(df, con)
    finally:
        con.close()
    shapes, outlines = map_data(areas)
    data = dict(sites=summarize_sites(raw, df, rows), date=info["completed"][:10], areas=shapes, outlines=outlines, rows=rows,
                sensitivity=json.loads(sensitivity.to_json(orient="records")),
                audit=json.loads(audit.to_json(orient="records")))
    db.replace(OUT / "crashes.sqlite")
    df.to_csv(OUT / "crashes.csv", index=False)
    sensitivity.to_csv("docs/sensitivity.csv", index=False)
    audit.to_csv("docs/validation.csv", index=False)
    Path("docs/source.json").write_text(json.dumps(info, indent=2))
    # The app reads a single file. Replace it only after the full build passes.
    temp = Path("app/data.tmp")
    temp.write_text(json.dumps(data, separators=(",", ":")) + "\n")
    temp.replace("app/data.json")


if __name__ == "__main__":
    main()
