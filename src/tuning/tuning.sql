-- The one table behind live tuning, in a D1 database every game can share. Every change is a new row,
-- numbered as it's made. No row is ever changed.
CREATE TABLE IF NOT EXISTS tuning (
  n INTEGER PRIMARY KEY AUTOINCREMENT,
  at INTEGER NOT NULL DEFAULT (unixepoch()),
  game TEXT NOT NULL,
  -- The device it's for, as its screen says it: moose-42.
  code TEXT NOT NULL,
  -- A dial's id (drive.steer.perS), or undo, back or reset.
  what TEXT NOT NULL,
  -- In the units on the screen. NULL is the game's own number. For back, it's minutes.
  value REAL,
  -- What was said that led to it. It never leaves the database.
  why TEXT
);
CREATE INDEX IF NOT EXISTS tuning_newest ON tuning (game, code, n);
