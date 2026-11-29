CREATE EXTENSION IF NOT EXISTS pgcrypto;
CREATE SEQUENCE IF NOT EXISTS booking_reference_seq;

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
  intent TEXT,
  check_in DATE,
  check_out DATE,
  adults INTEGER,
  children JSONB NOT NULL DEFAULT '[]'::JSONB,
  room_type TEXT,
  guest_name TEXT,
  phone TEXT,
  email TEXT,
  quote JSONB,
  confirmed BOOLEAN NOT NULL DEFAULT FALSE,
  booking_id UUID,
  upsell_offered BOOLEAN NOT NULL DEFAULT FALSE,
  handoff_reason TEXT,
  duration_seconds INTEGER CHECK (duration_seconds IS NULL OR duration_seconds >= 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS bookings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_code TEXT NOT NULL UNIQUE DEFAULT concat('RAM-', EXTRACT(YEAR FROM CURRENT_DATE)::int, '-', lpad(nextval('booking_reference_seq')::text, 5, '0')),
  call_id UUID REFERENCES calls(id) ON DELETE SET NULL,
  guest_name TEXT NOT NULL,
  phone TEXT,
  email TEXT,
  room_type TEXT NOT NULL REFERENCES rooms(type) ON UPDATE CASCADE,
  check_in DATE NOT NULL,
  check_out DATE NOT NULL,
  guests INTEGER NOT NULL CHECK (guests > 0),
  total NUMERIC(12, 2) NOT NULL CHECK (total >= 0),
  advance_due NUMERIC(12, 2) NOT NULL DEFAULT 0 CHECK (advance_due >= 0),
  payment_status TEXT NOT NULL DEFAULT 'pending'
    CHECK (payment_status IN ('pending', 'paid')),
  advance_paid NUMERIC(12, 2) NOT NULL DEFAULT 0 CHECK (advance_paid >= 0),
  payment_reference TEXT,
  paid_at TIMESTAMPTZ,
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

CREATE TABLE IF NOT EXISTS service_requests (
  id BIGSERIAL PRIMARY KEY,
  call_id UUID NOT NULL REFERENCES calls(id) ON DELETE CASCADE,
  category TEXT NOT NULL CHECK (category IN ('spa', 'restaurant', 'activity')),
  service TEXT NOT NULL,
  requested_date DATE NOT NULL,
  requested_time TIME NOT NULL,
  party_size INTEGER NOT NULL CHECK (party_size > 0 AND party_size <= 20),
  guest_name TEXT,
  notes TEXT,
  status TEXT NOT NULL DEFAULT 'requested'
    CHECK (status IN ('requested', 'confirmed', 'cancelled')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS guest_requests (
  id BIGSERIAL PRIMARY KEY,
  call_id UUID NOT NULL REFERENCES calls(id) ON DELETE CASCADE,
  request_type TEXT NOT NULL CHECK (request_type IN ('housekeeping', 'transport', 'late_checkout')),
  requested_date DATE,
  requested_time TIME,
  guest_name TEXT,
  notes TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'requested'
    CHECK (status IN ('requested', 'confirmed', 'completed', 'cancelled')),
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

CREATE INDEX IF NOT EXISTS service_requests_date_idx
  ON service_requests (requested_date, requested_time);

CREATE INDEX IF NOT EXISTS service_requests_call_id_idx
  ON service_requests (call_id, created_at DESC);

CREATE INDEX IF NOT EXISTS guest_requests_status_created_at_idx
  ON guest_requests (status, created_at DESC);

CREATE INDEX IF NOT EXISTS guest_requests_call_id_idx
  ON guest_requests (call_id, created_at DESC);

ALTER TABLE calls ADD COLUMN IF NOT EXISTS intent TEXT;
ALTER TABLE calls ADD COLUMN IF NOT EXISTS check_in DATE;
ALTER TABLE calls ADD COLUMN IF NOT EXISTS check_out DATE;
ALTER TABLE calls ADD COLUMN IF NOT EXISTS adults INTEGER;
ALTER TABLE calls ADD COLUMN IF NOT EXISTS children JSONB NOT NULL DEFAULT '[]'::JSONB;
ALTER TABLE calls ADD COLUMN IF NOT EXISTS room_type TEXT;
ALTER TABLE calls ADD COLUMN IF NOT EXISTS guest_name TEXT;
ALTER TABLE calls ADD COLUMN IF NOT EXISTS phone TEXT;
ALTER TABLE calls ADD COLUMN IF NOT EXISTS email TEXT;
ALTER TABLE calls ADD COLUMN IF NOT EXISTS quote JSONB;
ALTER TABLE calls ADD COLUMN IF NOT EXISTS confirmed BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE calls ADD COLUMN IF NOT EXISTS booking_id UUID;
ALTER TABLE calls ADD COLUMN IF NOT EXISTS upsell_offered BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE calls ADD COLUMN IF NOT EXISTS handoff_reason TEXT;
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS booking_code TEXT;
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS advance_due NUMERIC(12, 2) NOT NULL DEFAULT 0;
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS payment_status TEXT NOT NULL DEFAULT 'pending';
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS advance_paid NUMERIC(12, 2) NOT NULL DEFAULT 0;
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS payment_reference TEXT;
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS paid_at TIMESTAMPTZ;
ALTER TABLE bookings ALTER COLUMN booking_code SET DEFAULT concat('RAM-', EXTRACT(YEAR FROM CURRENT_DATE)::int, '-', lpad(nextval('booking_reference_seq')::text, 5, '0'));
UPDATE bookings SET booking_code = concat('RAM-', EXTRACT(YEAR FROM check_in)::int, '-', lpad(nextval('booking_reference_seq')::text, 5, '0')) WHERE booking_code IS NULL;
ALTER TABLE bookings ALTER COLUMN booking_code SET NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS bookings_booking_code_idx ON bookings (booking_code);
