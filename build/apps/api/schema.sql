CREATE TABLE IF NOT EXISTS dictionary_words (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  word TEXT NOT NULL UNIQUE,
  phonetic_key TEXT NOT NULL,
  skeleton_key TEXT,
  native_script TEXT,
  lang TEXT NOT NULL DEFAULT 'en',
  region TEXT NOT NULL DEFAULT 'global',
  tone TEXT NOT NULL DEFAULT 'neutral',
  base_freq INTEGER NOT NULL DEFAULT 100,
  user_clicks INTEGER NOT NULL DEFAULT 0,
  last_used_at INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS bigrams (
  prev_word TEXT NOT NULL,
  next_word TEXT NOT NULL,
  count INTEGER NOT NULL DEFAULT 1,
  PRIMARY KEY (prev_word, next_word)
);
CREATE TABLE IF NOT EXISTS profile_triggers (
  trigger_key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
