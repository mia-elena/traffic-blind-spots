SELECT year, COUNT(*) AS records, COUNT(DISTINCT collision_id) AS ids,
       SUM(reported IS NULL) AS missing_borough,
       SUM(nta IS NOT NULL) AS mapped,
       SUM(borough IS NULL) AS unknown_borough,
       SUM(reported IS NOT NULL AND reported <> borough) AS disagreement,
       SUM(nta IS NOT NULL AND reported IS NULL) AS recovered,
       SUM(nta IS NOT NULL AND reported IS NULL AND harm) AS recovered_affected,
       SUM(harm) AS affected, SUM(injured) AS injured, SUM(killed) AS killed
FROM outcomes GROUP BY year ORDER BY year;
