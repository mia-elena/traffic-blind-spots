"""Optional: rebuild the offline context from 2023 Census shapefiles.

Usage: python scripts/context_map.py counties.zip roads34.zip roads36.zip
Source URLs and file names are in docs/methodology.md. No crash counts use these layers.
"""
import json
from pathlib import Path
import sys

import geopandas as gpd
import pandas as pd
from shapely import box, set_precision
from shapely.geometry import mapping


def read(path):
    frame = gpd.read_file(path, bbox=(-75.1, 39.9, -72.8, 41.5))
    return frame.to_crs(2263)


def export(geom, tolerance):
    # Keep polygon and road simplification independent of the analytical data.
    series = gpd.GeoSeries([geom.simplify(tolerance)], crs=2263).to_crs(4326)
    return mapping(set_precision(series.iloc[0], 0.00001))


def main(counties_zip, nj_zip, ny_zip):
    nyc = {"36005", "36047", "36061", "36081", "36085"}
    counties = read(counties_zip)
    window = gpd.GeoSeries([box(-75, 39.95, -72.9, 41.45)], crs=4326).to_crs(2263).iloc[0]
    land = counties[~counties.GEOID.isin(nyc)].geometry.union_all().intersection(window)
    context = {"land": export(land, 90)}
    roads = pd.concat([read(nj_zip), read(ny_zip)])
    for code, key in [("S1100","primary"), ("S1200","secondary")]:
        lines = roads[roads.MTFCC == code].geometry.clip(window).simplify(85)
        context[key] = export(lines.union_all(), 70)
    Path("app/context.json").write_text(json.dumps(context, separators=(",", ":")))


if __name__ == "__main__":
    main(*sys.argv[1:])
