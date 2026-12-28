WITH totals AS (
  SELECT borough, COUNT(*) AS crashes, SUM(harm) AS affected,
         AVG(harm) AS share
  FROM outcomes WHERE borough IS NOT NULL GROUP BY borough
)
SELECT borough, crashes, affected, ROUND(100*share,2) AS share_pct,
       RANK() OVER (ORDER BY affected DESC) AS burden_rank,
       RANK() OVER (ORDER BY share DESC) AS share_rank
FROM totals ORDER BY burden_rank;
