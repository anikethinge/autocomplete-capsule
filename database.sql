-- Pure English Core + More Autocomplete Schema
CREATE TABLE dictionary_words (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  word           TEXT NOT NULL UNIQUE,
  tier           TEXT NOT NULL DEFAULT 'core',   -- 'core' | 'more' | 'custom'
  category       TEXT NOT NULL DEFAULT 'general',
  tone           TEXT DEFAULT 'neutral',         -- 'neutral' | 'formal' | 'tech' | 'academic'
  base_freq      INTEGER DEFAULT 100,
  user_clicks    INTEGER DEFAULT 0,
  last_used_at   INTEGER DEFAULT 0
);

-- English next-word prediction transitions
CREATE TABLE bigrams (
  prev_word      TEXT NOT NULL,
  next_word      TEXT NOT NULL,
  count          INTEGER DEFAULT 1,
  PRIMARY KEY (prev_word, next_word)
);

-- Personal autofill triggers ("my name is " -> user value)
CREATE TABLE profile_triggers (
  trigger_phrase TEXT PRIMARY KEY,
  replacement    TEXT NOT NULL,
  category       TEXT DEFAULT 'personal'
);

-- Telemetry (latency, acceptance rate, keystrokes saved)
CREATE TABLE telemetry_events (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  event_type     TEXT NOT NULL,                  -- 'suggest' | 'accept'
  tier_used      TEXT NOT NULL,                  -- 'trigger' | 'bigram' | 'exact' | 'fuzzy'
  trie_ms        REAL,
  linear_ms      REAL,
  chars_saved    INTEGER DEFAULT 0,
  created_at     INTEGER NOT NULL
);
