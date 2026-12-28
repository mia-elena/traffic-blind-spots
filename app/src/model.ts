import type { Polygon, MultiPolygon } from "geojson";
import raw from "../data.json?raw";

export type Area = {
  name: string;
  b: string;
  residential: boolean;
  geometry: Polygon | MultiPolygon;
  anchor: [number, number];
};
type Counts = {
  crashes: number;
  affected: number;
  injured: number;
  killed: number;
  missing: number;
  hours: number[];
  months: number[];
};
type Row = Counts & {
  year: number;
  borough: string | null;
  nta: string | null;
};
type Comparison = {
  year: number;
  method: "reported" | "resolved";
  place: string;
  crashes: number;
  affected: number;
  share: number;
  share_rank: number;
};
// Annual [all, injury-or-fatal] pairs start with 2023.
export type Site = [
  lat: number,
  lon: number,
  all23: number,
  affected23: number,
  all24: number,
  affected24: number,
  all25: number,
  affected25: number,
];
type Snapshot = {
  sites: Record<string, Site[]>;
  date: string;
  areas: Record<string, Area>;
  outlines: Record<string, Polygon | MultiPolygon>;
  rows: Row[];
  sensitivity: Comparison[];
  audit: { year: number; recovered: number; unknown_borough: number }[];
};
export const data: Snapshot = JSON.parse(raw);
export const boroughs = Object.keys(data.outlines).sort();
export const areas = Object.entries(data.areas);
export const metrics = {
  affected: "Injury or fatal crashes",
  crashes: "All reported crashes",
  share: "Injury or fatal crash share",
};
export type Metric = keyof typeof metrics;
export type Filters = {
  year: string;
  borough: string;
  selected: string;
  metric: Metric;
  level: "areas" | "boros";
};
export const defaults: Filters = {
  year: "",
  borough: "",
  selected: "",
  metric: "crashes",
  level: "boros",
};
export const fmt = (v: number) => v.toLocaleString("en-US");
export const pct = (v: number, places = 1) => (100 * v).toFixed(places) + "%";
export const nameOf = (id: string) => data.areas[id]?.name ?? id;
export const format = (v: number, key: Metric) =>
  key === "share" ? pct(v) : fmt(v);
export const period = (year: string) => year || "2023–2025";
export const eligible = (t: Totals, key: Metric) =>
  t.crashes >= (key === "share" ? 100 : 1);
export type Totals = Counts & { mapped: number; share: number };

function totals(rows: Row[]): Totals {
  const t: Totals = {
    crashes: 0,
    affected: 0,
    injured: 0,
    killed: 0,
    missing: 0,
    mapped: 0,
    hours: Array(24).fill(0),
    months: Array(12).fill(0),
    share: 0,
  };
  for (const r of rows) {
    for (const key of [
      "crashes",
      "affected",
      "injured",
      "killed",
      "missing",
    ] as const)
      t[key] += r[key];
    if (r.nta) t.mapped += r.crashes;
    for (const key of ["hours", "months"] as const)
      r[key].forEach((v, i) => (t[key][i] += v));
  }
  // Pool the counts before dividing so a small area doesn't get the weight of a borough.
  t.share = t.crashes ? t.affected / t.crashes : 0;
  return t;
}

export function summarize(filters: Filters) {
  const { year, borough, level, metric, selected } = filters;
  const rows = data.rows.filter((r) => !year || r.year === Number(year));
  const city = totals(rows);
  const byBoro = Object.fromEntries(
    boroughs.map((b) => [b, totals(rows.filter((r) => r.borough === b))]),
  );
  const byArea = Object.fromEntries(
    areas.map(([id]) => [id, totals(rows.filter((r) => r.nta === id))]),
  );
  const current = selected
    ? byArea[selected]
    : borough
      ? byBoro[borough]
      : city;
  const scope = nameOf(selected || borough || "New York City");
  const residential = areas
    .filter(([, a]) => a.residential && (!borough || a.b === borough))
    .map(([id]) => id);
  const ids = level === "boros" ? boroughs : residential;
  const stats = level === "boros" ? byBoro : byArea;
  const ranked = ids
    .filter((id) => eligible(stats[id], metric))
    .map((id) => ({ id, t: stats[id] }))
    .sort(
      (a, b) =>
        b.t[metric] - a.t[metric] || nameOf(a.id).localeCompare(nameOf(b.id)),
    );
  return {
    filters,
    city,
    byBoro,
    byArea,
    current,
    scope,
    residential,
    stats,
    ranked,
  };
}
export type Summary = ReturnType<typeof summarize>;
