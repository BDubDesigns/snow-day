-- Where two games find each other (src/server/meeting.ts), in the same D1 database as live tuning. Every
-- game can share these. Rows are gone once they've been used, or as soon as anybody asks after their time.
CREATE TABLE IF NOT EXISTS coop_rooms (
  game TEXT NOT NULL,
  -- What the host tells their friend, and what only the host has.
  room TEXT NOT NULL,
  key TEXT NOT NULL,
  until INTEGER NOT NULL,
  PRIMARY KEY (game, room)
);
CREATE TABLE IF NOT EXISTS coop_knocks (
  n INTEGER PRIMARY KEY AUTOINCREMENT,
  game TEXT NOT NULL,
  room TEXT NOT NULL,
  -- Whoever's knocking, by a number their page made up.
  who TEXT NOT NULL,
  -- How to reach them, and then how to reach the host. Both hold the internet address of a phone, so
  -- neither stays a moment longer than it's needed.
  offer TEXT NOT NULL,
  answer TEXT,
  until INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS coop_knocks_room ON coop_knocks (game, room);
