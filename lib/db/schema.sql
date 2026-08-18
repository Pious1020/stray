-- Stray schema. See DESIGN.md sections 4, 5, 6, 11, 12, 13, 16.
-- Core idea: a sighting is an immutable observation. An item is an inferred
-- cluster of sightings. Nothing in this system knows where an object *is*.

CREATE EXTENSION IF NOT EXISTS vector;

-- ---------------------------------------------------------------- buildings
-- Filled once per campus by scrape, then by email for the gaps (DESIGN 5.2).
CREATE TABLE IF NOT EXISTS buildings (
  id                TEXT PRIMARY KEY,
  campus_id         TEXT NOT NULL DEFAULT 'default',
  name              TEXT NOT NULL,
  aliases           TEXT[] NOT NULL DEFAULT '{}',
  lat               DOUBLE PRECISION,
  lng               DOUBLE PRECISION,
  has_lost_and_found BOOLEAN NOT NULL DEFAULT FALSE,
  drain_room        TEXT,
  drain_floor       TEXT,
  directions_text   TEXT,
  hours             TEXT,
  contact_email     TEXT,
  phone             TEXT,
  door_photo_url    TEXT,
  source            TEXT NOT NULL DEFAULT 'scraped',
  confidence        REAL NOT NULL DEFAULT 0.5,
  last_verified_at  TIMESTAMPTZ,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- -------------------------------------------------------------------- users
-- Open registration. No .edu restriction (DESIGN 12.1).
CREATE TABLE IF NOT EXISTS users (
  id           TEXT PRIMARY KEY,
  email        TEXT NOT NULL UNIQUE,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS sessions (
  token      TEXT PRIMARY KEY,
  user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- -------------------------------------------------------------------- items
-- Inferred cluster of sightings believed to be the same physical object.
-- Created by the system, never by a user (DESIGN 4).
CREATE TABLE IF NOT EXISTS items (
  id             TEXT PRIMARY KEY,
  campus_id      TEXT NOT NULL DEFAULT 'default',
  category       TEXT,
  -- strong = has an answer-key (hidden-side) photo; weak = front photo only.
  verification_tier TEXT NOT NULL DEFAULT 'weak',
  risk_level     TEXT NOT NULL DEFAULT 'normal',   -- normal | high
  state          TEXT NOT NULL DEFAULT 'open',     -- open | claimed_pending | recovered | closed_unknown
  claimed_by     TEXT REFERENCES users(id),
  claimed_at     TIMESTAMPTZ,
  -- After "not there", the item reopens but stays reserved to the claimant
  -- for a few days (DESIGN 16.5).
  reserved_for   TEXT REFERENCES users(id),
  reserved_until TIMESTAMPTZ,
  embedding      vector(1536),
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ----------------------------------------------------------------- sightings
-- Immutable. Never edited, never deleted (DESIGN 4).
CREATE TABLE IF NOT EXISTS sightings (
  id                  TEXT PRIMARY KEY,
  item_id             TEXT REFERENCES items(id) ON DELETE SET NULL,
  campus_id           TEXT NOT NULL DEFAULT 'default',

  -- raw evidence, immutable (DESIGN 6.4)
  photo_url           TEXT NOT NULL,
  hidden_photo_url    TEXT,          -- the answer key. Never served to search.
  redacted_photo_url  TEXT,          -- baked derived image for weak tier (DESIGN 11.2)
  gps_lat             DOUBLE PRECISION,
  gps_lng             DOUBLE PRECISION,
  gps_accuracy        DOUBLE PRECISION,
  observed_at         TIMESTAMPTZ NOT NULL DEFAULT now(),

  -- derived, re-runnable (DESIGN 6.4)
  inferred_building_id  TEXT REFERENCES buildings(id),
  inferred_floor        TEXT,
  inference_confidence  REAL,
  inference_source      TEXT,        -- sticker | vision | gps | user_corrected
  landmark              TEXT,        -- outdoor sightings, and the last-seen note on high-risk items

  -- vision-derived description; the finder types nothing (DESIGN 9.2)
  category            TEXT,
  color               TEXT,
  brand               TEXT,
  description         TEXT,
  marks               JSONB NOT NULL DEFAULT '[]',   -- distinguishing details
  redactions          JSONB NOT NULL DEFAULT '[]',   -- regions baked out; question source
  answer_key          JSONB NOT NULL DEFAULT '[]',   -- facts only the owner should know
  risk_level          TEXT NOT NULL DEFAULT 'normal',

  -- unknown disposition defaults to in_place: it decays, so a wrong guess
  -- degrades gracefully (DESIGN 9.3)
  disposition         TEXT NOT NULL DEFAULT 'in_place', -- in_place | handed_in | to_security
  resolved            BOOLEAN NOT NULL DEFAULT FALSE,

  finder_token        TEXT,          -- anonymous localStorage identity
  finder_user_id      TEXT REFERENCES users(id),
  finder_email        TEXT,          -- optional, one closure email

  embedding           vector(1536),
  enriched            BOOLEAN NOT NULL DEFAULT FALSE,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS sightings_item_idx ON sightings(item_id);
CREATE INDEX IF NOT EXISTS sightings_building_idx ON sightings(inferred_building_id);
CREATE INDEX IF NOT EXISTS sightings_observed_idx ON sightings(observed_at DESC);

-- -------------------------------------------------------------- lost reports
-- The primary loser-side object. A standing subscription, not a query
-- (DESIGN 13.1, 19.3).
CREATE TABLE IF NOT EXISTS lost_reports (
  id            TEXT PRIMARY KEY,
  user_id       TEXT REFERENCES users(id) ON DELETE CASCADE,
  anon_token    TEXT,
  campus_id     TEXT NOT NULL DEFAULT 'default',

  raw_input     TEXT NOT NULL,
  photo_url     TEXT,

  -- parsed structure (DESIGN 13.3 stage 1)
  category      TEXT,
  color         TEXT,
  brand         TEXT,
  marks         JSONB NOT NULL DEFAULT '[]',
  building_ids  TEXT[] NOT NULL DEFAULT '{}',
  last_seen_text TEXT,
  lost_after    TIMESTAMPTZ,
  lost_before   TIMESTAMPTZ,

  embedding     vector(1536),

  active        BOOLEAN NOT NULL DEFAULT TRUE,
  notify_push   BOOLEAN NOT NULL DEFAULT FALSE,
  notify_email  BOOLEAN NOT NULL DEFAULT FALSE,
  closed_reason TEXT,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS reports_active_idx ON lost_reports(active, campus_id);

-- ------------------------------------------------------------------- claims
CREATE TABLE IF NOT EXISTS claims (
  id            TEXT PRIMARY KEY,
  item_id       TEXT NOT NULL REFERENCES items(id) ON DELETE CASCADE,
  user_id       TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  report_id     TEXT REFERENCES lost_reports(id),
  questions     JSONB NOT NULL DEFAULT '[]',  -- reused across attempts (DESIGN 12.2)
  state         TEXT NOT NULL DEFAULT 'open', -- open | passed | exhausted | appealed | appeal_granted
  attempts_used INTEGER NOT NULL DEFAULT 0,
  next_attempt_at TIMESTAMPTZ,
  passed_at     TIMESTAMPTZ,
  appeal_text   TEXT,
  appeal_evidence_url TEXT,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (item_id, user_id)
);

CREATE TABLE IF NOT EXISTS claim_attempts (
  id         TEXT PRIMARY KEY,
  claim_id   TEXT NOT NULL REFERENCES claims(id) ON DELETE CASCADE,
  answers    JSONB NOT NULL,
  passed     BOOLEAN NOT NULL,
  -- graded reasoning is kept for operator review only. Never shown to the
  -- claimant: outcome-feature explanations leak the answer key (DESIGN 19.4).
  grader_note TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ------------------------------------------------------------ notifications
CREATE TABLE IF NOT EXISTS notifications (
  id         TEXT PRIMARY KEY,
  user_id    TEXT REFERENCES users(id) ON DELETE CASCADE,
  report_id  TEXT REFERENCES lost_reports(id) ON DELETE CASCADE,
  item_id    TEXT REFERENCES items(id) ON DELETE CASCADE,
  kind       TEXT NOT NULL,              -- strong_match | digest | closure | resolution_check
  strength   REAL,
  channel    TEXT NOT NULL DEFAULT 'inapp',
  body       TEXT NOT NULL,
  read       BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (report_id, item_id)          -- never re-notify the same pair (DESIGN 15.3)
);

-- Anonymous finder closure: outcome is shown on return to the same device.
CREATE TABLE IF NOT EXISTS finder_receipts (
  id           TEXT PRIMARY KEY,
  finder_token TEXT NOT NULL,
  sighting_id  TEXT NOT NULL REFERENCES sightings(id) ON DELETE CASCADE,
  helped       BOOLEAN NOT NULL DEFAULT FALSE,
  seen         BOOLEAN NOT NULL DEFAULT FALSE,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS receipts_token_idx ON finder_receipts(finder_token);
