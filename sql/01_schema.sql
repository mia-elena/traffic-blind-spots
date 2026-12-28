CREATE TABLE crashes (
  collision_id TEXT PRIMARY KEY NOT NULL,
  day TEXT NOT NULL CHECK(day BETWEEN '2023-01-01' AND '2025-12-31'),
  hour INTEGER NOT NULL CHECK(hour BETWEEN 0 AND 23),
  reported TEXT,
  borough TEXT,
  nta TEXT,
  injured INTEGER NOT NULL CHECK(injured >= 0),
  killed INTEGER NOT NULL CHECK(killed >= 0)
);
CREATE VIEW outcomes AS
SELECT *, CAST(substr(day,1,4) AS INTEGER) AS year,
       (injured > 0 OR killed > 0) AS harm
FROM crashes;
