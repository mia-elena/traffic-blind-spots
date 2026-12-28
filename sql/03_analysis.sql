-- Grain: one year, resolved borough and NTA. Keep unlocated crashes in totals.
SELECT year, borough, nta, COUNT(*) AS crashes, SUM(harm) AS affected,
       SUM(injured) AS injured, SUM(killed) AS killed,
       SUM(reported IS NULL) AS missing
FROM outcomes GROUP BY year, borough, nta ORDER BY year, borough, nta;
