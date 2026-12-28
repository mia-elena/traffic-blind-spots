-- How does the borough ranking change when we use only the original field?
-- Each crash contributes once per method and period, never across methods.
WITH assignments AS (
    SELECT year, 'reported' AS method, reported AS place, harm FROM outcomes
    UNION ALL
    SELECT year, 'resolved', borough, harm FROM outcomes
), periods AS (
    SELECT year, method, place, harm FROM assignments
    UNION ALL
    SELECT 0, method, place, harm FROM assignments
), grouped AS (
    SELECT year, method, place, COUNT(*) AS crashes, SUM(harm) AS affected,
           AVG(harm) AS share
    FROM periods
    WHERE place IS NOT NULL
    GROUP BY year, method, place
)
SELECT *, RANK() OVER (PARTITION BY year, method ORDER BY share DESC) AS share_rank
FROM grouped ORDER BY year, method, share_rank;
