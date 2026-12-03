-- Core multilingual + slang dictionary
CREATE TABLE dictionary_words (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  word           TEXT NOT NULL UNIQUE,
  phonetic_key   TEXT NOT NULL,
  skeleton_key   TEXT,
  native_script  TEXT,                   -- Optional e.g. "ठीक"
  lang           TEXT NOT NULL,          -- 'en' | 'hi-rom' | 'kn-rom' | 'tech' | 'slang'
  region         TEXT DEFAULT 'global',  -- 'global' | 'blr' | 'mum' | 'del'
  tone           TEXT DEFAULT 'neutral', -- 'formal' | 'casual' | 'neutral'
  base_freq      INTEGER DEFAULT 100,
  user_clicks    INTEGER DEFAULT 0,
  last_used_at   INTEGER DEFAULT 0
);

-- Next-word prediction transitions
CREATE TABLE bigrams (
  prev_word      TEXT NOT NULL,
  next_word      TEXT NOT NULL,
  count          INTEGER DEFAULT 1,
  lang           TEXT NOT NULL,
  PRIMARY KEY (prev_word, next_word)
);

-- Personal autofill triggers ("my name is " -> user value)
CREATE TABLE profile_triggers (
  trigger_phrase TEXT PRIMARY KEY,       -- e.g. "my name is", "my email is", "my github is"
  replacement    TEXT NOT NULL,
  category       TEXT DEFAULT 'personal'
);

-- Offline fallback landmarks/neighborhoods (zero-cost backup to Google Places)
CREATE TABLE local_places (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  name           TEXT NOT NULL,
  city           TEXT NOT NULL,
  lat            REAL,
  lng            REAL,
  popularity     INTEGER DEFAULT 100
);

-- Live hackathon telemetry (latency, acceptance rate, keystrokes saved)
CREATE TABLE telemetry_events (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  event_type     TEXT NOT NULL,          -- 'suggest' | 'accept' | 'voice'
  tier_used      TEXT NOT NULL,          -- 'trigger' | 'bigram' | 'exact' | 'phonetic' | 'fuzzy'
  trie_ms        REAL,
  linear_ms      REAL,
  chars_saved    INTEGER DEFAULT 0,
  created_at     INTEGER NOT NULL
);
