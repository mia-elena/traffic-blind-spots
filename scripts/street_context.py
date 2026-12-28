"""Cache five small street-level examples for the offline demo, one per borough."""
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone
from pathlib import Path
import json

import requests
from shapely import set_precision
from shapely.geometry import shape, mapping

LAYERS = {"streets": ("inkn-q76z", "the_geom,stname_label"),
          "buildings": ("5zhs-2jue", "the_geom")}


def load(job):
    borough, lat, lon, layer = job
    source, fields = LAYERS[layer]
    w, e = round(lon-.005, 6), round(lon+.005, 6)
    s, n = round(lat-.0036, 6), round(lat+.0036, 6)
    ring = f"{w} {s},{e} {s},{e} {n},{w} {n},{w} {s}"
    params = {"$where": f"intersects(the_geom, 'POLYGON (({ring}))')",
              "$limit": 5000, "$select": fields}
    response = requests.get(f"https://data.cityofnewyork.us/resource/{source}.geojson",
                            params=params, timeout=(15, 90))
    response.raise_for_status()
    features = response.json()["features"]
    if not 0 < len(features) < 5000:
        raise ValueError(f"Check {borough} {layer} count: {len(features)}")
    for feature in features:
        feature["geometry"] = mapping(set_precision(shape(feature["geometry"]), .000001))
    print(borough, layer, len(features), flush=True)
    return borough, layer, {"type":"FeatureCollection", "features":features}, [s,w,n,e]


def main():
    data = json.loads(Path("app/data.json").read_text())
    jobs = []
    for borough in data["outlines"]:
        sites = (site for code, rows in data["sites"].items() if data["areas"][code]["b"] == borough
                 for site in rows)
        lat, lon, *_ = max(sites, key=lambda r: sum(r[2::2]))
        for layer in LAYERS:
            jobs.append((borough,lat,lon,layer))
    areas = {}
    with ThreadPoolExecutor(max_workers=3) as pool:
        for borough, layer, features, bounds in pool.map(load, jobs):
            areas.setdefault(borough, {"bounds":bounds})[layer] = features
    payload = dict(date=datetime.now(timezone.utc).date().isoformat(), areas=areas)
    Path("app/streets.json").write_text(json.dumps(payload, separators=(",",":")))


if __name__ == "__main__":
    main()
