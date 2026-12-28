"""Download a verified snapshot. Run from the repository root."""
from datetime import datetime, timezone
import hashlib
import json
import os
from pathlib import Path

import requests
from requests.adapters import HTTPAdapter
from urllib3.util.retry import Retry

URL = "https://data.cityofnewyork.us/resource/h9gi-nx95.json"
WHERE = "crash_date >= '2023-01-01T00:00:00' AND crash_date < '2026-01-01T00:00:00'"
FIELDS = "collision_id,crash_date,crash_time,latitude,longitude,borough,number_of_persons_injured,number_of_persons_killed"
PAGE = 25000


def fetch(session, **params):
    response = session.get(URL, params={"$" + k: v for k, v in params.items()}, timeout=(10, 90))
    response.raise_for_status()
    rows = response.json()
    if not isinstance(rows, list):
        raise ValueError("Expected a list of records")
    return rows


def count(session):
    return int(fetch(session, select="count(*) as total", where=WHERE)[0]["total"])


def download_pages(session, folder, query):
    """Reject partial pages or repeated IDs instead of silently dropping records."""
    pages = {}
    seen = set()
    expected = count(session)
    print(f"Source rows: {expected:,}", flush=True)
    if expected < 1:
        raise ValueError("Empty source")
    size = query["limit"]
    for offset in range(0, expected, size):
        rows = fetch(session, **query, offset=offset)
        if len(rows) != min(size, expected - offset):
            raise ValueError(f"Unexpected page length at {offset}")
        for row in rows:
            key = row.get("collision_id")
            if not key or key in seen:
                raise ValueError(f"Missing or duplicate collision ID at offset {offset}")
            seen.add(key)
        page = folder / f"{offset:07}.json"
        payload = json.dumps(rows, separators=(",", ":")).encode()
        page.write_bytes(payload)
        pages[page.name] = hashlib.sha256(payload).hexdigest()
        print(f"{len(seen):,} / {expected:,}", flush=True)
    if count(session) != len(seen):
        raise ValueError("Source count changed during extraction. Retry.")
    return expected, pages


def main():
    start = datetime.now(timezone.utc)
    folder = Path("data/raw") / start.strftime("%Y%m%dT%H%M%SZ")
    folder.mkdir(parents=True)
    query = dict(select=FIELDS, where=WHERE, order="collision_id ASC", limit=PAGE)
    with requests.Session() as session:
        retry = Retry(total=4, backoff_factor=1, status_forcelist=[429, 500, 502, 503, 504])
        session.mount("https://", HTTPAdapter(max_retries=retry))
        if token := os.getenv("SOCRATA_APP_TOKEN"):
            session.headers["X-App-Token"] = token
        boundary_url = "https://data.cityofnewyork.us/resource/9nt8-h7nd.geojson"
        boundary = session.get(boundary_url, params={"$limit": 1000}, timeout=120)
        boundary.raise_for_status()
        if not 5 < len(boundary.json()["features"]) < 1000:
            raise ValueError("Unexpected NTA coverage")
        (folder / "areas.geojson").write_bytes(boundary.content)
        print("Boundaries downloaded", flush=True)
        expected, pages = download_pages(session, folder, query)
    # Only completed snapshots get a manifest, so failed runs cannot be published.
    manifest = dict(
        url=URL, boundaries=boundary.url,
        boundary_hash=hashlib.sha256(boundary.content).hexdigest(),
        query=query, started=start.isoformat(),
        completed=datetime.now(timezone.utc).isoformat(), rows=expected, sha256=pages
    )
    temp = folder / "manifest.tmp"
    temp.write_text(json.dumps(manifest, indent=2))
    temp.replace(folder / "manifest.json")
    print(folder)


if __name__ == "__main__":
    main()
