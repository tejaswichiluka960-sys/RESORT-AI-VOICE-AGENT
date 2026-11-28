CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE IF NOT EXISTS rooms (
  id BIGSERIAL PRIMARY KEY,
  type TEXT NOT NULL UNIQUE,
  price_per_night NUMERIC(12, 2) NOT NULL CHECK (price_per_night >= 0),
  base_guests INTEGER NOT NULL DEFAULT 1 CHECK (base_guests > 0),
  capacity INTEGER NOT NULL CHECK (capacity > 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS inventory (
  room_type TEXT NOT NULL REFERENCES rooms(type) ON UPDATE CASCADE,
  date DATE NOT NULL,
  units_available INTEGER NOT NULL CHECK (units_available >= 0),
  PRIMARY KEY (room_type, date)
);

ALTER TABLE rooms ADD COLUMN IF NOT EXISTS base_guests INTEGER NOT NULL DEFAULT 1;

CREATE TABLE IF NOT EXISTS calls (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  language TEXT NOT NULL DEFAULT 'en-IN',
  outcome TEXT,
  duration_seconds INTEGER CHECK (duration_seconds IS NULL OR duration_seconds >= 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS bookings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  call_id UUID REFERENCES calls(id) ON DELETE SET NULL,
  guest_name TEXT NOT NULL,
  phone TEXT,
  email TEXT,
  room_type TEXT NOT NULL REFERENCES rooms(type) ON UPDATE CASCADE,
  check_in DATE NOT NULL,
  check_out DATE NOT NULL,
  guests INTEGER NOT NULL CHECK (guests > 0),
  total NUMERIC(12, 2) NOT NULL CHECK (total >= 0),
  status TEXT NOT NULL DEFAULT 'confirmed'
    CHECK (status IN ('pending', 'confirmed', 'cancelled')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (check_out > check_in)
);

CREATE TABLE IF NOT EXISTS turns (
  id BIGSERIAL PRIMARY KEY,
  call_id UUID NOT NULL REFERENCES calls(id) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK (role IN ('user', 'assistant', 'system', 'tool')),
  text TEXT NOT NULL,
  tool_calls JSONB NOT NULL DEFAULT '[]'::JSONB,
  stage_timings JSONB NOT NULL DEFAULT '{}'::JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS upsells (
  id BIGSERIAL PRIMARY KEY,
  call_id UUID NOT NULL REFERENCES calls(id) ON DELETE CASCADE,
  offer TEXT NOT NULL,
  accepted BOOLEAN,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS handoffs (
  id BIGSERIAL PRIMARY KEY,
  call_id UUID NOT NULL REFERENCES calls(id) ON DELETE CASCADE,
  reason TEXT NOT NULL,
  summary TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'queued'
    CHECK (status IN ('queued', 'assigned', 'resolved')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS inventory_date_idx
  ON inventory (date);

CREATE INDEX IF NOT EXISTS bookings_dates_idx
  ON bookings (room_type, check_in, check_out);

CREATE INDEX IF NOT EXISTS bookings_call_id_idx
  ON bookings (call_id);

CREATE INDEX IF NOT EXISTS turns_call_id_created_at_idx
  ON turns (call_id, created_at);

CREATE INDEX IF NOT EXISTS calls_started_at_idx
  ON calls (started_at DESC);

CREATE INDEX IF NOT EXISTS handoffs_status_created_at_idx
  ON handoffs (status, created_at DESC);
