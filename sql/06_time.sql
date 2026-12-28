-- Hour 17 covers 17:00 through 17:59 NYC local time, pooled across study years.
SELECT hour, COUNT(*) AS crashes, SUM(harm) AS affected,
       ROUND(100.0 * SUM(harm) / SUM(SUM(harm)) OVER (), 2) AS pct_of_affected
FROM outcomes GROUP BY hour ORDER BY affected DESC, hour;
