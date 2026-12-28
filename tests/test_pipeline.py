"""Offline checks. Run from the repo root with python -m unittest discover -s tests."""
import hashlib
import json
from pathlib import Path
import sqlite3
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import Mock, patch

import geopandas as gpd
import pandas as pd
from shapely.geometry import box, Point, shape

from scripts import extract, build


class ExtractionTests(unittest.TestCase):
    def simulate(self, responses):
        """Use a two-row page size so one short final page is easy to inspect."""
        session = Mock()
        replies = []
        for rows in responses:
            reply = Mock()
            reply.json.return_value = rows
            replies.append(reply)
        session.get.side_effect = replies
        with TemporaryDirectory() as folder:
            total, pages = extract.download_pages(session, Path(folder), {
                "limit": 2, "order": "collision_id ASC", "where": extract.WHERE
            })
            for name, digest in pages.items():
                self.assertEqual(hashlib.sha256((Path(folder) / name).read_bytes()).hexdigest(), digest)
        return total, [call.kwargs["params"] for call in session.get.call_args_list]

    def setUp(self):
        self.count = [{"total": "3"}]
        self.page = [{"collision_id": "001"}, {"collision_id": "002"}]

    def test_final_partial_page_and_consistent_filters(self):
        total, calls = self.simulate([self.count, self.page, [{"collision_id":"003"}], self.count])
        self.assertEqual(total, 3)
        self.assertEqual([c["$offset"] for c in calls[1:-1]], [0, 2])
        self.assertTrue(all(c["$where"] == extract.WHERE for c in calls))

    def test_duplicate_across_pages(self):
        with self.assertRaisesRegex(ValueError, "duplicate"):
            self.simulate([self.count, self.page, [self.page[0]], self.count])

    def test_short_first_page(self):
        with self.assertRaisesRegex(ValueError, "page length"):
            self.simulate([self.count, self.page[:1]])

    def test_count_drift(self):
        with self.assertRaisesRegex(ValueError, "changed"):
            self.simulate([self.count, self.page, [{"collision_id":"003"}], [{"total":"4"}]])

    def test_empty_extract(self):
        with self.assertRaisesRegex(ValueError, "Empty"):
            self.simulate([[{"total":"0"}]])


class GeographyTests(unittest.TestCase):
    def setUp(self):
        self.areas = gpd.GeoDataFrame({
            "nta2020":["A","B"], "boroname":["Queens","Brooklyn"],
            "geometry":[box(-74,40.6,-73.9,40.8),box(-73.95,40.6,-73.8,40.8)]
        }, crs=4326)
        self.raw = pd.DataFrame({
            "collision_id":["01","02","03","04","05"],
            "borough":[None,"BROOKLYN","QUEENS",None,"QUEENS"],
            "crash_date":["2024-02-29"]*5, "crash_time":["17:10"]*5,
            "latitude":[40.7,40.7,40.7,None,40.7],
            "longitude":[-73.98,-73.98,-73.93,None,-74],
            "number_of_persons_injured":["4","0","0","0","2"],
            "number_of_persons_killed":["0","1","0","0","1"]
        })

    def test_recovery_conflicts_overlaps_and_boundaries(self):
        df = build.clean(self.raw, self.areas)
        self.assertEqual(len(df), len(self.raw))
        self.assertEqual(df.nta[:2].tolist(), ["A","A"])
        self.assertEqual(df.borough[:3].tolist(), ["Queens","Queens","Queens"])
        self.assertEqual(df.reported[1], "Brooklyn")
        self.assertTrue(df.nta[2:].isna().all())
        self.assertTrue(pd.isna(df.borough[3]))

    def test_invalid_people_counts(self):
        for bad in ["-1","0.5",None,"none"]:
            self.raw.loc[0,"number_of_persons_injured"] = bad
            with self.assertRaises(ValueError):
                build.clean(self.raw, self.areas)

    def test_crash_grain_and_primary_key(self):
        df = build.clean(self.raw, self.areas)
        con = sqlite3.connect(":memory:")
        self.addCleanup(con.close)
        con.executescript(Path("sql/01_schema.sql").read_text())
        df.to_sql("crashes", con, if_exists="append", index=False)
        row = con.execute("SELECT SUM(harm), SUM(injured), SUM(killed) FROM outcomes").fetchone()
        self.assertEqual(row, (3, 6, 2))
        with self.assertRaises(sqlite3.IntegrityError):
            con.execute("INSERT INTO crashes SELECT * FROM crashes")


class PublishedDataTests(unittest.TestCase):
    def test_leaflet_coordinates_and_geometry(self):
        data = json.loads(Path("app/data.json").read_text())
        for area in data["areas"].values():
            polygon = shape(area["geometry"])
            self.assertTrue(polygon.is_valid)
            lat, lon = area["anchor"]
            self.assertTrue(polygon.contains(Point(lon, lat)), area["name"])
        for geometry in data["outlines"].values():
            self.assertTrue(shape(geometry).is_valid)

    def test_location_totals_and_examples(self):
        bundle = json.loads(Path("app/data.json").read_text())
        cache = json.loads(Path("app/streets.json").read_text())
        self.assertEqual(set(bundle["outlines"]), set(cache["areas"]))
        for borough, example in cache["areas"].items():
            for key in ("streets","buildings"):
                self.assertGreater(len(example[key]["features"]), 0)
        for r in bundle["rows"]:
            if not r["nta"]:
                continue
            sites = bundle["sites"][r["nta"]]
            index = 2 + 2 * (r["year"] - 2023)
            self.assertEqual(sum(s[index] for s in sites), r["crashes"])
            self.assertEqual(sum(s[index+1] for s in sites), r["affected"])

    def test_export_reconciles(self):
        bundle = Path("app/data.json").read_text()
        data = json.loads(bundle)
        info = json.loads(Path("docs/source.json").read_text())
        self.assertEqual(sum(r["crashes"] for r in data["rows"]), info["rows"])
        self.assertEqual(len(data["outlines"]), 5)
        for r in data["rows"]:
            self.assertLessEqual(r["affected"], r["crashes"])
            self.assertEqual(sum(r["hours"]), r["affected"])
            self.assertEqual(sum(r["months"]), r["affected"])
            if r["nta"]:
                self.assertEqual(data["areas"][r["nta"]]["b"], r["borough"])
        for d in data["sensitivity"]:
            if d["method"] != "resolved":
                continue
            rows = [r for r in data["rows"] if r["borough"] == d["place"]
                    and (not d["year"] or r["year"] == d["year"])]
            for key in ("crashes", "affected"):
                self.assertEqual(sum(r[key] for r in rows), d[key])
