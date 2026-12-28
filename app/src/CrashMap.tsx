import { useLayoutEffect, useRef, useState } from "react";
import L from "leaflet";
import type { Geometry } from "geojson";
import "leaflet/dist/leaflet.css";
import {
  CarFront,
  ArrowLeft,
  Layers,
  Maximize,
  Minus,
  Plus,
} from "lucide-react";
import {
  areas,
  boroughs,
  data,
  eligible,
  fmt,
  format,
  metrics,
  nameOf,
  pct,
  type Summary,
  type Totals,
} from "./model";
import { streetLayer, exampleSite, detailZoom } from "./streetLayer";
import rawContext from "../context.json?raw";

// The overview and Census roads are local. The separate street view can request detail.
const context: Record<"land" | "primary" | "secondary", Geometry> =
  JSON.parse(rawContext);
const cityBounds = L.latLngBounds([40.496, -74.256], [40.916, -73.7]);
const centers: Record<string, L.LatLngTuple> = {
  "Staten Island": [40.58, -74.153],
  Brooklyn: [40.659, -73.952],
  Queens: [40.731, -73.842],
  Bronx: [40.852, -73.865],
  Manhattan: [40.788, -73.961],
};
const neighbors: Record<string, L.LatLngTuple> = {
  Newark: [40.7357, -74.1724],
  "Jersey City": [40.7178, -74.0601],
  Elizabeth: [40.664, -74.211],
  Yonkers: [40.931, -73.898],
  "New Rochelle": [40.911, -73.783],
  Hempstead: [40.707, -73.618],
  "Lower Bay": [40.545, -73.99],
  "Long Island Sound": [40.924, -73.667],
};

const ramp = ["#fee3a4", "#f9b468", "#ef8041", "#d64c2b", "#95243a"];
function shade(value: number, min: number, max: number) {
  const fraction = Math.min(1, Math.max(0, (value - min) / (max - min || 1)));
  const step = fraction * (ramp.length - 1);
  const index = Math.min(ramp.length - 2, Math.floor(step));
  return `color-mix(in srgb, ${ramp[index]}, ${ramp[index + 1]} ${(step - index) * 100}%)`;
}
function label(text: string, tag = "span") {
  const el = document.createElement(tag);
  el.textContent = text;
  return el;
}
function tooltip(id: string, t: Totals) {
  const el = document.createElement("div");
  el.id = "tip";
  el.append(label(nameOf(id), "b"));
  if (data.areas[id]) el.append(label(data.areas[id].b, "div"));
  el.append(
    label(fmt(t.crashes) + " reported crashes", "div"),
    label(
      fmt(t.affected) +
        " injury or fatal crashes" +
        (t.crashes >= 100 ? " · " + pct(t.share) : ""),
      "div",
    ),
  );
  if (data.areas[id] && !data.areas[id].residential)
    el.append(label("Special area · unranked", "div"));
  return el;
}

function fit(map: L.Map, bounds: L.LatLngBounds) {
  const small = map.getSize().x <= 760;
  map.fitBounds(bounds, {
    paddingTopLeft: small ? [18, 124] : [182, 34],
    paddingBottomRight: small ? [18, 96] : [65, 43],
    maxZoom: 14.5,
    animate: false,
  });
}

function addContext(map: L.Map) {
  // A separate pane keeps roads below crash polygons even after toggling layers.
  const basePane = map.createPane("context");
  basePane.style.zIndex = "300";
  basePane.style.pointerEvents = "none";
  L.geoJSON(context.land, {
    pane: "context",
    interactive: false,
    style: {
      color: "#c7c9c2",
      weight: 0.8,
      fillColor: "#f4f2eb",
      fillOpacity: 1,
    },
  }).addTo(map);
  const roads = L.layerGroup();
  for (const name of ["secondary", "primary"] as const) {
    const primary = name === "primary";
    L.geoJSON(context[name], {
      pane: "context",
      interactive: false,
      style: {
        color: primary ? "#b9b6ae" : "#d0cdc4",
        opacity: primary ? 0.63 : 0.65,
        weight: primary ? 1.4 : 0.8,
        fill: false,
      },
    }).addTo(roads);
  }
  for (const [place, point] of Object.entries(neighbors)) {
    const water = place === "Lower Bay" || place === "Long Island Sound";
    L.marker(point, {
      interactive: false,
      keyboard: false,
      zIndexOffset: -2000,
      icon: L.divIcon({
        className: "context-name" + (water ? " water-name" : ""),
        html: label(place),
        iconSize: [130, 20],
      }),
    }).addTo(roads);
  }
  return roads;
}

type Props = { summary: Summary; choose: (id: string) => void };
export function CrashMap({ summary, choose }: Props) {
  const {
    filters: { level, borough, selected, metric },
    ranked,
    stats,
  } = summary;
  const boros = level === "boros";
  const min = ranked.at(-1)?.t[metric] ?? 0,
    max = ranked[0]?.t[metric] ?? 0;
  const container = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const roadsRef = useRef<L.LayerGroup | null>(null);
  const target = useRef(cityBounds);
  const onSelect = useRef(choose);
  const [roads, setRoads] = useState(true);
  const [detail, setDetail] = useState(false);
  const [status, setStatus] = useState("");
  const [notice, setNotice] = useState("");
  function toggleSites() {
    const map = mapRef.current!;
    if (detail) {
      fit(map, target.current);
      return;
    }
    const site = exampleSite(summary.filters);
    if (!site) {
      setNotice("No mapped sites for this selection");
      return;
    }
    setNotice("");
    map.setView(site, 18.5, { animate: false });
  }
  useLayoutEffect(() => {
    onSelect.current = choose;
  }, [choose]);

  useLayoutEffect(() => {
    const host = container.current!;
    const map = L.map(host, {
      zoomControl: false,
      attributionControl: false,
      zoomSnap: 0.1,
      zoomDelta: 0.5,
      wheelPxPerZoomLevel: 115,
      minZoom: 8,
      maxZoom: 20,
      maxBounds: [
        [40.22, -74.72],
        [41.18, -73.25],
      ],
      maxBoundsViscosity: 1,
      keyboard: true,
      touchZoom: true,
      scrollWheelZoom: true,
      doubleClickZoom: true,
    });
    mapRef.current = map;
    fit(map, cityBounds);
    roadsRef.current = addContext(map);
    const observer = new ResizeObserver(() => {
      map.invalidateSize({ pan: false });
      if (map.getZoom() < detailZoom) fit(map, target.current);
    });
    observer.observe(host);
    const syncZoom = () => {
      host.dataset.zoom = String(map.getZoom());
      setDetail(map.getZoom() >= detailZoom);
    };
    syncZoom();
    map.on("zoomend", syncZoom);
    return () => {
      observer.disconnect();
      map.remove();
      mapRef.current = null;
      roadsRef.current = null;
    };
  }, []);

  useLayoutEffect(() => {
    const layer = roadsRef.current!;
    if (roads && !detail) layer.addTo(mapRef.current!);
    else layer.remove();
  }, [roads, detail]);
  useLayoutEffect(() => {
    setNotice("");
    if (detail)
      return streetLayer(mapRef.current!, summary.filters, roads, setStatus);
  }, [summary, detail, roads]);

  // Only a geographic selection should reset the camera. Time and measure
  // changes preserve the current zoom so users can compare the same place.
  useLayoutEffect(() => {
    const geom = selected
      ? data.areas[selected].geometry
      : data.outlines[borough];
    target.current = geom ? L.geoJSON(geom).getBounds() : cityBounds;
    fit(mapRef.current!, target.current);
  }, [borough, selected, level]);

  useLayoutEffect(() => {
    const map = mapRef.current!;
    if (detail) return;
    const overlays = L.layerGroup().addTo(map);
    const ids = boros ? boroughs : areas.map(([id]) => id);
    for (const id of ids) {
      const area = data.areas[id];
      const statsForArea = stats[id];
      const chosen = boros ? borough === id : selected === id;
      const outside = borough && (boros ? id !== borough : area.b !== borough);
      const included =
        (boros || area.residential) &&
        eligible(statsForArea, metric) &&
        !outside;
      const fill = included ? shade(statsForArea[metric], min, max) : "#dadbd4";
      const base = {
        color: chosen ? "#35261d" : "#fffdf8",
        weight: chosen ? 2.3 : boros ? 1.6 : 0.88,
        fillColor: fill,
        fillOpacity: outside ? 0.38 : selected && !chosen ? 0.45 : 0.9,
      };
      const geo = L.geoJSON(boros ? data.outlines[id] : area.geometry, {
        style: base,
        onEachFeature: (_, layer) => {
          const path = layer as L.Path;
          path.on("add", () => {
            path.getElement()?.setAttribute("data-id", id);
          });
          path.on("click", () => onSelect.current(id));
          path.on("mouseover", () =>
            path.setStyle({ weight: 2.4, color: "#442919", fillOpacity: 1 }),
          );
          path.on("mouseout", () => path.setStyle(base));
          path.bindTooltip(tooltip(id, statsForArea), {
            sticky: true,
            direction: "auto",
            opacity: 1,
            className: "crash-tip",
          });
        },
      });
      geo.addTo(overlays);
    }

    for (const b of boroughs) {
      if ((borough && borough !== b) || selected) continue;
      const west = b === "Manhattan" && boros;
      const card = document.createElement("div");
      card.append(label(b, "b"));
      if (boros) card.append(label(format(summary.byBoro[b][metric], metric)));
      const marker = L.marker(centers[b], {
        icon: L.divIcon({
          className: boros
            ? "borough-label" + (west ? " west" : "")
            : "area-label",
          html: card,
          iconSize: [0, 0],
        }),
        interactive: boros,
        keyboard: boros,
        title: b,
        zIndexOffset: 500,
      }).addTo(overlays);
      const element = marker.getElement()!;
      element.dataset.id = b;
      element.setAttribute(
        "aria-label",
        b + " " + format(summary.byBoro[b][metric], metric),
      );
      if (boros) marker.on("click", () => onSelect.current(b));
    }
    const ranks = L.layerGroup().addTo(overlays);
    function updateRanks() {
      if (boros || selected) return;
      ranks.clearLayers();
      const positions: L.Point[] = [];
      ranked.slice(0, 5).forEach(({ id }, i) => {
        const anchor = data.areas[id].anchor;
        const xy = map.latLngToContainerPoint(anchor);
        if (positions.some((p) => p.distanceTo(xy) < 28)) return;
        positions.push(xy);
        L.marker(anchor, {
          icon: L.divIcon({
            className: "rank-pin",
            html: label(String(i + 1)),
            iconSize: [26, 26],
          }),
          title: nameOf(id),
          zIndexOffset: 1000,
        })
          .addTo(ranks)
          .bindTooltip(tooltip(id, stats[id]), {
            className: "crash-tip",
            direction: "top",
          })
          .on("click", () => onSelect.current(id));
      });
    }
    updateRanks();
    map.on("zoomend", updateRanks);
    return () => {
      map.off("zoomend", updateRanks);
      overlays.remove();
    };
  }, [
    detail,
    summary,
    borough,
    boros,
    max,
    min,
    metric,
    ranked,
    selected,
    stats,
  ]);

  return (
    <section
      id="map"
      className={detail ? "street-mode" : ""}
      aria-label="Interactive map of reported NYC crashes"
    >
      <div
        id="canvas"
        ref={container}
        aria-label="Use arrow keys to pan and plus or minus to zoom"
      />
      <button
        id="sites"
        onClick={toggleSites}
        aria-pressed={detail}
        title="Jump to the coordinate with the most matching reports"
      >
        {detail ? (
          <>
            <ArrowLeft size={17} />
            Back to map
          </>
        ) : (
          <>
            <CarFront size={18} />
            Explore crash sites
          </>
        )}
      </button>
      <div className="zoom">
        <button
          aria-label="Show surrounding roads and places"
          title="Roads and places"
          aria-pressed={roads}
          onClick={() => setRoads((v) => !v)}
        >
          <Layers size={18} />
        </button>
        <button
          id="plus"
          aria-label="Zoom in"
          onClick={() => mapRef.current?.zoomIn(0.5)}
        >
          <Plus size={19} />
        </button>
        <button
          id="minus"
          aria-label="Zoom out"
          onClick={() => mapRef.current?.zoomOut(0.5)}
        >
          <Minus size={19} />
        </button>
        <button
          id="fit"
          aria-label="Fit selection"
          title="Fit selection"
          onClick={() => fit(mapRef.current!, target.current)}
        >
          <Maximize size={17} />
        </button>
      </div>
      {detail ? (
        <div id="site-status" role="status">
          <b>{status}</b>
          <span>
            Car markers group nearby reports. Zoom in or select a marker.
          </span>
        </div>
      ) : (
        <div id="legend">
          {notice && <div>{notice}</div>}
          {metrics[metric]}
          <div
            className="scale"
            style={{
              background: `linear-gradient(to right, ${ramp.join(",")})`,
            }}
          />
          <div className="legendrow">
            <span>{format(min, metric)}</span>
            <span>{format(max, metric)}</span>
          </div>
        </div>
      )}
      <div className="credit">
        Leaflet &nbsp; / &nbsp; NYC Open Data &nbsp; / &nbsp; U.S. Census Bureau
      </div>
    </section>
  );
}
