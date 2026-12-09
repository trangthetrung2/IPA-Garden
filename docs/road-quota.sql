CREATE TABLE IF NOT EXISTS road_quota (
  kind TEXT NOT NULL,
  period TEXT NOT NULL,
  used INTEGER NOT NULL CHECK (used >= 0),
  PRIMARY KEY (kind, period)
);
