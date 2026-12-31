CREATE TABLE IF NOT EXISTS play_stats (
  slug TEXT PRIMARY KEY,
  plays INTEGER NOT NULL DEFAULT 0,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS leaderboard_entries (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  slug TEXT NOT NULL,
  player_id TEXT NOT NULL,
  player_name TEXT NOT NULL,
  score INTEGER NOT NULL,
  stage INTEGER NOT NULL,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  UNIQUE(slug, player_id)
);

CREATE INDEX IF NOT EXISTS idx_leaderboard_rank
  ON leaderboard_entries (slug, score DESC, updated_at ASC);
