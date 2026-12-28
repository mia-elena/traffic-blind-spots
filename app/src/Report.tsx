import { ArrowLeft, ArrowRight } from "lucide-react";
import { data, fmt, nameOf, pct, period, type Summary } from "./model";

function Chart({ values, labels }: { values: number[]; labels: string[] }) {
  const max = Math.max(...values);
  return (
    <div className="chart">
      {values.map((v, i) => {
        const text = labels[i] + " · " + fmt(v);
        return (
          <div
            key={i}
            tabIndex={0}
            aria-label={text}
            className={v === max ? "peak" : ""}
            style={{ height: (100 * v) / (max || 1) + "%" }}
          >
            <span>{text}</span>
            <small>{values.length === 24 && i % 3 ? "" : labels[i]}</small>
          </div>
        );
      })}
    </div>
  );
}

type Props = { summary: Summary; back: () => void; methods: () => void };
export function Report({ summary, back, methods }: Props) {
  const {
    filters: { year, borough },
    current: r,
    city,
    scope,
    byArea,
    residential,
  } = summary;
  const hour = r.hours.indexOf(Math.max(...r.hours));
  const comparison = data.sensitivity.filter((d) => d.year === Number(year));
  const old = comparison.filter((d) => d.method === "reported");
  const revised = comparison.filter((d) => d.method === "resolved");
  const leader = revised[0];
  const burden = revised.reduce((a, b) => (a.affected >= b.affected ? a : b));
  const local = residential.reduce((a, b) =>
    byArea[a].affected >= byArea[b].affected ? a : b,
  );
  const recovered = data.audit
    .filter((d) => !year || d.year === Number(year))
    .reduce((n, d) => n + d.recovered, 0);
  const changed = old[0].place !== leader.place;
  return (
    <article id="story">
      <button className="link" id="back" onClick={back}>
        <ArrowLeft size={16} /> Return to map
      </button>
      <div className="overline">Analysis report · {period(year)}</div>
      <h1>{scope}</h1>
      <p>
        Of {fmt(r.crashes)} reported crashes,{" "}
        <b>
          {fmt(r.affected)} {r.crashes >= 100 && "(" + pct(r.share) + ")"}
        </b>{" "}
        involved injury or death. Reports recorded {fmt(r.injured)} people
        injured and {fmt(r.killed)} killed.
      </p>
      <section>
        <h2>
          {changed
            ? "The borough ranking changes when we use coordinates"
            : "How coordinates affect borough comparisons"}
        </h2>
        <p>
          Citywide, {fmt(city.missing)} reports lacked a usable borough. Mapping
          coordinates assigned {fmt(recovered)} of them to a borough.{" "}
          {changed
            ? "The highest injury or fatal crash share shifts from " +
              old[0].place +
              " to " +
              leader.place +
              "."
            : leader.place + " leads by share under both methods."}{" "}
          The gap between the top two after mapping is{" "}
          {((leader.share - revised[1].share) * 100).toFixed(2)} percentage
          points.
        </p>
        <div className="tablewrap">
          <table>
            <caption>
              Injury or fatal crashes as a share of reports in each borough
            </caption>
            <thead>
              <tr>
                <th>Borough</th>
                <th>Reported only</th>
                <th>After mapping</th>
                <th>Reports after mapping</th>
              </tr>
            </thead>
            <tbody>
              {revised.map((d) => (
                <tr key={d.place}>
                  <td>{d.place}</td>
                  <td>{pct(old.find((x) => x.place === d.place)!.share, 2)}</td>
                  <td>{pct(d.share, 2)}</td>
                  <td>{fmt(d.crashes)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
      <section>
        <h2>When did injury or fatal crashes concentrate?</h2>
        <p>
          {r.affected
            ? `The busiest hour started at ${hour}:00 local time, with ${fmt(r.hours[hour])} reports. Compare traffic volumes at that hour before drawing conclusions about risk.`
            : "No injury or fatal crashes in this selection."}
        </p>
        <div className="charts">
          <div>
            <b>By hour of day</b>
            <Chart
              values={r.hours}
              labels={r.hours.map((_, i) => String(i).padStart(2, "0"))}
            />
          </div>
          <div>
            <b>By month across selected years</b>
            <Chart
              values={r.months}
              labels={"Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec".split(
                " ",
              )}
            />
          </div>
        </div>
      </section>
      <section>
        <h2>Which places warrant a closer look?</h2>
        <p>
          Across NYC, {burden.place} recorded the most injury or fatal crashes (
          {fmt(burden.affected)}). The highest share was in {leader.place} (
          {pct(leader.share)} of {fmt(leader.crashes)} reported crashes).
        </p>
        <p>
          Among neighborhood areas in {borough || "New York City"},{" "}
          {nameOf(local)} recorded the most injury or fatal crashes (
          {fmt(byArea[local].affected)}). Review individual corridors there
          alongside traffic and pedestrian counts before selecting
          interventions.
        </p>
      </section>
      <section>
        <h2>How much could the map miss?</h2>
        <p>
          Citywide, coordinates placed {fmt(city.mapped)} of all{" "}
          {fmt(city.crashes)} reports within an NYC statistical area.{" "}
          {fmt(city.crashes - city.mapped)} remained outside the neighborhood
          analysis. Uneven coverage may change the rankings.
        </p>
        <button className="link" onClick={methods}>
          Sources and methodology <ArrowRight size={16} />
        </button>
      </section>
    </article>
  );
}
