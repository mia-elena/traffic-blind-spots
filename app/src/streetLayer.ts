import L from "leaflet";
import type { FeatureCollection, MultiLineString, MultiPolygon } from "geojson";
import { data, fmt, type Filters, type Site } from "./model";
import raw from "../streets.json?raw";

type Streets = FeatureCollection<MultiLineString, { stname_label?: string }>;
type Buildings = FeatureCollection<MultiPolygon>;
type Context = {
  streets: Streets;
  buildings: Buildings;
  bounds: [number, number, number, number];
};
const examples: Record<string, Context> = JSON.parse(raw).areas;
export const detailZoom = 17;
type Point = {
  lat: number;
  lon: number;
  total: number;
  affected: number;
  nta: string;
};
type Group = Point & { locations: number; largest: number };

function counts(site: Site, year: string) {
  const index = 2 + (Number(year) - 2023) * 2;
  return year
    ? [site[index], site[index + 1]]
    : [site[2] + site[4] + site[6], site[3] + site[5] + site[7]];
}

function included(id: string, f: Filters) {
  return (
    (!f.borough || data.areas[id].b === f.borough) &&
    (!f.selected || f.selected === id)
  );
}

// The entry point is a real reported coordinate, not the center of a polygon.
export function exampleSite(f: Filters) {
  let best = 0,
    position: L.LatLngTuple | undefined;
  for (const [id, sites] of Object.entries(data.sites)) {
    if (!included(id, f)) continue;
    for (const site of sites) {
      const [total, affected] = counts(site, f.year);
      const count = f.metric === "affected" ? affected : total;
      if (count > best) {
        position = [site[0], site[1]];
        best = count;
      }
    }
  }
  return position;
}

const car =
  '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" aria-hidden="true"><path d="M3 17v-5l2-2 2-5h10l2 5 2 2v5H3Zm2-7h14M5 17v3m14-3v3M6 14h3m6 0h3"/></svg>';
function popup(p: Group) {
  const box = document.createElement("div");
  const title = document.createElement("b");
  title.textContent =
    p.locations === 1
      ? data.areas[p.nta].name
      : fmt(p.locations) + " nearby locations";
  const description = document.createElement("p");
  description.textContent =
    fmt(p.total) +
    " reported " +
    (p.total === 1 ? "crash" : "crashes") +
    " · " +
    fmt(p.affected) +
    " involving injury or death";
  const note = document.createElement("small");
  note.textContent =
    p.locations > 1
      ? "Zoom in to separate nearby points."
      : p.lat.toFixed(5) + ", " + p.lon.toFixed(5) + " · Approximate location";
  box.append(title, description, note);
  return box;
}

function drawSites(map: L.Map, layer: L.LayerGroup, filters: Filters) {
  const viewport = map.getBounds();
  const groups = new Map<string, Group>();
  const byInjury = filters.metric === "affected";
  let count = 0;
  // Use pixel distance to group nearby markers. Zooming in separates them.
  for (const [nta, sites] of Object.entries(data.sites)) {
    if (!included(nta, filters)) continue;
    for (const site of sites) {
      const [lat, lon] = site;
      if (
        lat < viewport.getSouth() ||
        lat > viewport.getNorth() ||
        lon < viewport.getWest() ||
        lon > viewport.getEast()
      )
        continue;
      const [total, affected] = counts(site, filters.year);
      const value = byInjury ? affected : total;
      if (!value) continue;
      count += value;
      const p = map.latLngToContainerPoint([lat, lon]);
      const key = Math.floor(p.x / 48) + "," + Math.floor(p.y / 42);
      const group = groups.get(key);
      if (group) {
        group.total += total;
        group.affected += affected;
        group.locations++;
        if (value > group.largest)
          Object.assign(group, { lat, lon, nta, largest: value });
      } else
        groups.set(key, {
          lat,
          lon,
          nta,
          total,
          affected,
          locations: 1,
          largest: value,
        });
    }
  }
  for (const group of groups.values()) {
    const n = byInjury ? group.affected : group.total;
    const text =
      fmt(n) +
      (byInjury ? " injury or fatal" : " reported") +
      " " +
      (n === 1 ? "crash" : "crashes");
    const icon = L.divIcon({
      className: "site-pin" + (n > 1 ? " multiple" : ""),
      iconSize: [30, 30],
      html: car + (n > 1 ? "<span>" + fmt(n) + "</span>" : ""),
    });
    L.marker([group.lat, group.lon], {
      icon,
      title: text,
      zIndexOffset: 1000 + Math.min(n, 1000),
    })
      .bindPopup(popup(group), {
        className: "site-info",
        offset: [0, -12],
        autoPan: false,
      })
      .addTo(layer);
  }
  return count;
}

function drawStreets(map: L.Map, layer: L.LayerGroup, streets: Streets) {
  L.geoJSON(streets, {
    interactive: false,
    style: { color: "#ccc7bb", weight: 10, lineCap: "round" },
  }).addTo(layer);
  L.geoJSON(streets, {
    interactive: false,
    style: { color: "#fffefa", weight: 8, lineCap: "round" },
  }).addTo(layer);
  const seen = new Set<string>(),
    occupied: L.Point[] = [];
  for (const feature of streets.features) {
    const text = feature.properties.stname_label;
    if (!text || seen.has(text)) continue;
    const line = feature.geometry.coordinates[0];
    if (!line?.length) continue;
    const [x, y] = line[0],
      [x2, y2] = line[line.length - 1];
    const a = map.latLngToContainerPoint([y, x]),
      b = map.latLngToContainerPoint([y2, x2]);
    const center = a.add(b).divideBy(2);
    if (
      a.distanceTo(b) < text.length * 6 ||
      center.x < 42 ||
      center.y < 28 ||
      center.x > map.getSize().x - 42 ||
      center.y > map.getSize().y - 20
    )
      continue;
    if (occupied.some((point) => point.distanceTo(center) < 84)) continue;
    let bearing = (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI;
    if (bearing > 90) bearing -= 180;
    if (bearing < -90) bearing += 180;
    const el = document.createElement("span");
    el.style.transform = "rotate(" + bearing + "deg)";
    el.textContent = text;
    L.marker(map.containerPointToLatLng(center), {
      icon: L.divIcon({
        className: "road-name",
        html: el,
        iconSize: [140, 16],
      }),
      interactive: false,
      keyboard: false,
      zIndexOffset: -1000,
    }).addTo(layer);
    seen.add(text);
    occupied.push(center);
  }
}

// Socrata requests contain only the visible bounding rectangle. No crash rows
// are sent. Fetch after panning stops and discard responses for stale views.
async function loadGeometry<T>(
  source: string,
  fields: string,
  b: L.LatLngBounds,
  signal: AbortSignal,
) {
  const w = b.getWest(),
    s = b.getSouth(),
    e = b.getEast(),
    n = b.getNorth();
  const ring = [
    w + " " + s,
    e + " " + s,
    e + " " + n,
    w + " " + n,
    w + " " + s,
  ].join(",");
  const params = new URLSearchParams({
    $where: "intersects(the_geom, 'POLYGON ((" + ring + "))')",
    $select: fields,
    $limit: "5000",
  });
  const response = await fetch(
    "https://data.cityofnewyork.us/resource/" + source + ".geojson?" + params,
    { signal },
  );
  if (!response.ok) throw Error("Street layer unavailable");
  const fc = await response.json();
  if (!Array.isArray(fc.features) || fc.features.length >= 5000)
    throw Error("Incomplete street layer");
  return fc as T;
}

export function streetLayer(
  map: L.Map,
  filters: Filters,
  showRoads: boolean,
  status: (text: string) => void,
) {
  const features = L.layerGroup().addTo(map);
  const pins = L.layerGroup().addTo(map);
  let pending: AbortController | undefined, timer: number;
  function refresh() {
    pending?.abort();
    window.clearTimeout(timer);
    pins.clearLayers();
    features.clearLayers();
    if (map.getZoom() < detailZoom) return;
    const count = drawSites(map, pins, filters);
    const caption =
      fmt(count) +
      (filters.metric === "affected"
        ? " injury or fatal crashes"
        : " reported crashes") +
      " in view";
    const bounds = map.getBounds();
    const cached = Object.values(examples).find(({ bounds: [s, w, n, e] }) =>
      L.latLngBounds([s, w], [n, e]).contains(bounds.getCenter()),
    );
    function paint(streets: Streets, buildings: Buildings) {
      features.clearLayers();
      L.geoJSON(buildings, {
        interactive: false,
        style: {
          fillColor: "#d9d6cc",
          color: "#c5c1b6",
          fillOpacity: 0.94,
          weight: 0.65,
        },
      }).addTo(features);
      drawStreets(map, features, streets);
    }
    if (!showRoads) {
      status(caption + " · Streets hidden");
      return;
    }
    if (cached) {
      paint(cached.streets, cached.buildings);
      const [s, w, n, e] = cached.bounds;
      if (L.latLngBounds([s, w], [n, e]).contains(bounds)) {
        status(caption);
        return;
      }
    }
    status(caption + " · Loading streets…");
    const controller = new AbortController();
    pending = controller;
    timer = window.setTimeout(async () => {
      const timeout = window.setTimeout(() => controller.abort(), 12000);
      try {
        const [streets, buildings] = await Promise.all([
          loadGeometry<Streets>(
            "inkn-q76z",
            "the_geom,stname_label",
            bounds,
            controller.signal,
          ),
          loadGeometry<Buildings>(
            "5zhs-2jue",
            "the_geom",
            bounds,
            controller.signal,
          ),
        ]);
        if (!controller.signal.aborted) {
          paint(streets, buildings);
          status(caption);
        }
      } catch {
        if (pending === controller)
          status(
            caption +
              " · " +
              (cached
                ? "Partial street coverage"
                : "Street detail unavailable"),
          );
      } finally {
        window.clearTimeout(timeout);
      }
    }, 350);
  }
  refresh();
  map.on("moveend", refresh);
  return () => {
    map.off("moveend", refresh);
    pending?.abort();
    pending = undefined;
    window.clearTimeout(timer);
    features.remove();
    pins.remove();
  };
}
