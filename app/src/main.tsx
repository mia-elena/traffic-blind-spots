import { StrictMode, useMemo, useRef, useState, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import {
  RotateCcw,
  Layers3,
  ArrowUpRight,
  Info,
  CalendarDays,
  ChevronDown,
  CircleHelp,
  MapPin,
  Search,
  X,
} from "lucide-react";
import {
  boroughs,
  data,
  defaults,
  fmt,
  format,
  metrics,
  nameOf,
  pct,
  summarize,
  type Filters,
  type Summary,
} from "./model";
import { CrashMap } from "./CrashMap";
import { Report } from "./Report";
import "./style.css";

function Methodology() {
  return (
    <>
      <h1>Reading the map</h1>
      <h2>What counts as a crash?</h2>
      <p>
        Each unique collision ID counts once. An injury or fatal crash has at
        least one person injured or killed. Its share is the percentage of
        reports in the same area and period that meet that definition.
      </p>
      <h2>How locations are assigned</h2>
      <p>
        Coordinates inside one NYC 2020 Neighborhood Tabulation Area (NTA)
        determine its area and borough. Otherwise the app uses a valid reported
        borough. Unassigned crashes stay in city totals. NTAs approximate
        neighborhoods. Special areas such as airports and parks contribute to
        borough totals but fall outside neighborhood rankings.
      </p>
      <h2>How to compare areas</h2>
      <p>
        Darker shading indicates a larger value. The scale runs from the lowest
        to the highest value in each comparison. Pale gray marks areas outside
        the comparison or with insufficient reports. Shares require at least 100
        reports to limit small-sample volatility. Measuring risk per trip
        requires traffic volumes.
      </p>
      <h2>NYC Open Data</h2>
      <p>
        <a href="https://data.cityofnewyork.us/d/h9gi-nx95">
          Motor Vehicle Collisions — Crashes <ArrowUpRight size={14} />
        </a>
        <br />
        <a href="https://data.cityofnewyork.us/d/9nt8-h7nd">
          2020 Neighborhood Tabulation Areas <ArrowUpRight size={14} />
        </a>
      </p>
      <p>
        Surrounding coastlines and major roads from the{" "}
        <a href="https://www.census.gov/geographies/mapping-files/2023/geo/carto-boundary-file.html">
          U.S. Census Bureau
        </a>{" "}
        provide context only. The street layer can be hidden with the layers
        button. The map uses Leaflet and does not display individual crash
        sites.
      </p>
      <div className="note">
        January 2023 – December 2025 · Retrieved {data.date} UTC
      </div>
    </>
  );
}

function Modal({
  title,
  close,
  children,
}: {
  title: string;
  close: () => void;
  children: ReactNode;
}) {
  return (
    <dialog
      aria-label={title}
      ref={(el) => {
        if (el && !el.open) el.showModal();
      }}
      onCancel={close}
      onClick={(e) => {
        if (e.target === e.currentTarget) close();
      }}
    >
      <div className="dialogcontent">
        <button className="close" aria-label="Close" onClick={close}>
          <X size={21} />
        </button>
        {children}
      </div>
    </dialog>
  );
}

type SelectionProps = {
  summary: Summary;
  choose: (id: string) => void;
};
function Rankings({
  summary,
  choose,
  query,
}: SelectionProps & { query?: string }) {
  const {
    ranked,
    filters: { metric, selected },
  } = summary;
  const limit = query === undefined ? 5 : ranked.length;

  const rows = ranked.slice(0, limit).map(({ id, t }, i) => {
    if (query && !nameOf(id).toLowerCase().includes(query.toLowerCase()))
      return null;
    return (
      <button
        key={id}
        className={"row" + (selected === id ? " selected" : "")}
        onClick={() => choose(id)}
      >
        <span className="rank">{i + 1}</span>
        <span className="name">
          {nameOf(id)}
          {data.areas[id] && <small>{data.areas[id].b}</small>}
        </span>
        <b>{format(t[metric], metric)}</b>
      </button>
    );
  });
  return <>{rows.some(Boolean) ? rows : <p>No matching areas.</p>}</>;
}

function TopBar({
  summary,
  choose,
  update,
  reset,
}: SelectionProps & {
  update: (v: Partial<Filters>) => void;
  reset: () => void;
}) {
  const [query, setQuery] = useState<string | null>(null);
  const {
    filters: { year, borough, level, selected, metric },
    current: t,
    scope,
  } = summary;
  const mainNumber =
    metric === "share" && t.crashes < 100 ? "—" : format(t[metric], metric);
  const detail =
    metric === "affected"
      ? (t.crashes >= 100 ? pct(t.share) + " of " : "From ") +
        fmt(t.crashes) +
        " reported crashes"
      : metric === "share"
        ? fmt(t.affected) + " of " + fmt(t.crashes) + " reported crashes"
        : fmt(t.affected) + " involved injury or death";
  return (
    <>
      <div className="topbar" role="group" aria-label="Map filters">
        <div className="filters">
          <label>
            <CalendarDays size={16} />
            <select
              id="year"
              aria-label="Study year"
              value={year}
              onChange={(e) => update({ year: e.target.value })}
            >
              <option value="">2023–2025</option>
              {[2023, 2024, 2025].map((y) => (
                <option key={y}>{y}</option>
              ))}
            </select>
            <ChevronDown size={15} />
          </label>
          <label>
            <MapPin size={16} />
            <select
              id="borough"
              aria-label="Borough"
              value={borough}
              onChange={(e) =>
                update({
                  borough: e.target.value,
                  selected: "",
                })
              }
            >
              <option value="">All boroughs</option>
              {boroughs.map((b) => (
                <option key={b}>{b}</option>
              ))}
            </select>
            <ChevronDown size={15} />
          </label>
          <label className="measure">
            <Layers3 size={16} />
            <select
              id="metric"
              aria-label="Map measure"
              value={metric}
              onChange={(e) =>
                update({ metric: e.target.value as Filters["metric"] })
              }
            >
              {(["crashes", "affected", "share"] as const).map((k) => (
                <option key={k} value={k}>
                  {metrics[k]}
                </option>
              ))}
            </select>
            <ChevronDown size={15} />
          </label>
        </div>
        <button id="reset" title="Reset filters and map" onClick={reset}>
          <RotateCcw size={15} /> Reset
        </button>
        <div className="switch">
          {(["boros", "areas"] as const).map((mode) => (
            <button
              key={mode}
              id={mode}
              className={level === mode ? "active" : ""}
              aria-pressed={level === mode}
              onClick={() =>
                update({
                  level: mode,
                  selected: "",
                })
              }
            >
              {mode === "areas" ? "Neighborhoods" : "Boroughs"}
            </button>
          ))}
        </div>
      </div>
      <div className="overview">
        <div id="summary" aria-live="polite">
          <h1 id="place">{scope}</h1>
          <strong>{mainNumber}</strong>
          <div className="metric-label">{metrics[metric]}</div>
          <div className="detail">{detail}</div>
          {level === "boros" && !borough && (
            <div className="detail">
              {fmt(
                data.audit
                  .filter((row) => !year || row.year === Number(year))
                  .reduce((n, row) => n + row.unknown_borough, 0),
              )}{" "}
              reports without a borough
            </div>
          )}
        </div>
        {level === "areas" && (
          <button id="all" className="link" onClick={() => setQuery("")}>
            <Search size={14} />
            Search neighborhoods
          </button>
        )}
        {selected && (
          <button className="link clear" onClick={() => choose(selected)}>
            <X size={14} />
            Clear selection
          </button>
        )}
      </div>
      {query !== null && (
        <Modal title="Area rankings" close={() => setQuery(null)}>
          <h2>Neighborhood rankings</h2>
          <p>
            {metrics[metric]} · {borough || "New York City"}
          </p>
          <label className="search">
            <Search size={18} />
            <input
              id="search"
              autoFocus
              type="search"
              aria-label="Search areas"
              placeholder="Search by name"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </label>
          <div id="results">
            <Rankings
              summary={summary}
              choose={(id) => {
                setQuery(null);
                choose(id);
              }}
              query={query}
            />
          </div>
        </Modal>
      )}
    </>
  );
}

function App() {
  const [filters, setFilters] = useState(defaults);
  const [report, setReport] = useState(false);
  const [methods, setMethods] = useState(false);
  const [resetId, setResetId] = useState(0);
  const pageTop = useRef<HTMLDivElement>(null);
  const summary = useMemo(() => summarize(filters), [filters]);
  const update = (patch: Partial<Filters>) =>
    setFilters((prev) => ({ ...prev, ...patch }));
  function choose(id: string) {
    const a = data.areas[id];
    if (!a) {
      update({ borough: filters.borough === id ? "" : id, selected: "" });
      return;
    }
    update({
      level: "areas",
      borough: a?.b ?? id,
      selected: a?.residential && filters.selected !== id ? id : "",
    });
    if (window.innerWidth <= 700) pageTop.current?.scrollIntoView();
  }
  function navigate(show: boolean) {
    setReport(show);
    window.scrollTo(0, 0);
  }
  return (
    <div ref={pageTop}>
      <header>
        <div className="brand">
          <svg width="32" height="28" viewBox="0 0 32 28" aria-hidden="true">
            <path fill="currentColor" d="M0 26 8 2h5L5 26zm9 0L17 2h5l-8 24z" />
            <path fill="var(--accent)" d="M18 26 26 2h5l-8 24z" />
          </svg>
          Traffic Blind Spots
        </div>
        <nav>
          <button
            id="explore"
            className={!report ? "active" : ""}
            onClick={() => navigate(false)}
          >
            Map
          </button>
          <button
            id="report"
            className={report ? "active" : ""}
            onClick={() => navigate(true)}
          >
            Analysis
          </button>
        </nav>
        <button id="methods" onClick={() => setMethods(true)}>
          <Info size={16} /> About the data
        </button>
      </header>
      {report ? (
        <Report
          summary={summary}
          back={() => navigate(false)}
          methods={() => setMethods(true)}
        />
      ) : (
        <main id="dashboard">
          <TopBar
            summary={summary}
            choose={choose}
            update={update}
            reset={() => {
              setFilters(defaults);
              setResetId((i) => i + 1);
            }}
          />
          <CrashMap key={resetId} summary={summary} choose={choose} />
        </main>
      )}
      {methods && (
        <Modal title="Methodology" close={() => setMethods(false)}>
          <div className="overline">
            <CircleHelp size={16} /> Methodology
          </div>
          <Methodology />
        </Modal>
      )}
    </div>
  );
}
createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
