-- ============================================================================
-- Nirbhaya: Base Application Schema Migration
-- Creates core tables (users, trips, conversations, messages, verifications,
-- reports), storage buckets, RPCs, RLS policies, and Realtime publications.
-- ============================================================================

-- 1. Core Users table (linked to Supabase Auth users)
CREATE TABLE IF NOT EXISTS public.users (
  user_id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  email TEXT UNIQUE,
  avatar TEXT,
  phone_number TEXT,
  bio TEXT,
  age INTEGER,
  interests TEXT[] DEFAULT '{}',
  friends UUID[] DEFAULT '{}',
  friend_requests UUID[] DEFAULT '{}',
  location JSONB,
  sharing_location BOOLEAN NOT NULL DEFAULT false,
  verified BOOLEAN NOT NULL DEFAULT false,
  verification_status TEXT NOT NULL DEFAULT 'unverified'
    CHECK (verification_status IN ('unverified', 'pending', 'verified', 'rejected')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 2. Trips table
CREATE TABLE IF NOT EXISTS public.trips (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  location JSONB,
  start_time TIMESTAMPTZ,
  end_time TIMESTAMPTZ,
  description TEXT,
  created_by UUID NOT NULL,
  max_companions INTEGER DEFAULT 2,
  desired_interests TEXT[] DEFAULT '{}',
  status TEXT NOT NULL DEFAULT 'active',
  image TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT trips_created_by_fkey FOREIGN KEY (created_by)
    REFERENCES public.users(user_id) ON DELETE CASCADE
);

-- 3. Conversations & Messages
CREATE TABLE IF NOT EXISTS public.conversations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  participants UUID[] NOT NULL DEFAULT '{}',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.messages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  conversation_id UUID NOT NULL REFERENCES public.conversations(id) ON DELETE CASCADE,
  sender_id UUID NOT NULL,
  content TEXT NOT NULL,
  read_by UUID[] NOT NULL DEFAULT '{}',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT messages_sender_id_fkey FOREIGN KEY (sender_id)
    REFERENCES public.users(user_id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_messages_conversation
  ON public.messages (conversation_id, created_at ASC);

-- RPC used by chat screen to mark messages as read
CREATE OR REPLACE FUNCTION public.mark_messages_as_read(
  p_conversation_id UUID,
  p_user_id UUID
)
RETURNS VOID
LANGUAGE sql
SECURITY DEFINER
AS $$
  UPDATE public.messages
  SET read_by = array_append(read_by, p_user_id)
  WHERE conversation_id = p_conversation_id
    AND NOT (p_user_id = ANY(read_by));
$$;

-- 4. Verifications & Reports
CREATE TABLE IF NOT EXISTS public.verifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.users(user_id) ON DELETE CASCADE,
  verification_type TEXT,
  idDocument_url TEXT,
  selfie_url TEXT,
  status TEXT NOT NULL DEFAULT 'pending',
  submitted_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.reports (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  reporter_id UUID NOT NULL REFERENCES public.users(user_id) ON DELETE CASCADE,
  reported_user_id UUID NOT NULL REFERENCES public.users(user_id) ON DELETE CASCADE,
  trip_id UUID REFERENCES public.trips(id) ON DELETE SET NULL,
  reason TEXT NOT NULL,
  details TEXT,
  status TEXT NOT NULL DEFAULT 'pending',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 5. Enable Row Level Security with authenticated access policies
ALTER TABLE public.users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.trips ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.conversations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.verifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.reports ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Authenticated users can read profiles" ON public.users;
CREATE POLICY "Authenticated users can read profiles"
  ON public.users FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS "Users can insert their own profile" ON public.users;
CREATE POLICY "Users can insert their own profile"
  ON public.users FOR INSERT TO authenticated WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS "Authenticated users can update profiles" ON public.users;
CREATE POLICY "Authenticated users can update profiles"
  ON public.users FOR UPDATE TO authenticated USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Authenticated users can view trips" ON public.trips;
CREATE POLICY "Authenticated users can view trips"
  ON public.trips FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS "Users manage their own trips" ON public.trips;
CREATE POLICY "Users manage their own trips"
  ON public.trips FOR ALL TO authenticated
  USING (created_by = auth.uid())
  WITH CHECK (created_by = auth.uid());

DROP POLICY IF EXISTS "Participants manage conversations" ON public.conversations;
CREATE POLICY "Participants manage conversations"
  ON public.conversations FOR ALL TO authenticated
  USING (auth.uid() = ANY(participants))
  WITH CHECK (auth.uid() = ANY(participants));

DROP POLICY IF EXISTS "Participants access messages" ON public.messages;
CREATE POLICY "Participants access messages"
  ON public.messages FOR ALL TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.conversations c
      WHERE c.id = conversation_id AND auth.uid() = ANY(c.participants)
    )
  )
  WITH CHECK (sender_id = auth.uid());

DROP POLICY IF EXISTS "Users manage own verifications" ON public.verifications;
CREATE POLICY "Users manage own verifications"
  ON public.verifications FOR ALL TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS "Users create reports" ON public.reports;
CREATE POLICY "Users create reports"
  ON public.reports FOR INSERT TO authenticated
  WITH CHECK (reporter_id = auth.uid());

-- 6. Storage buckets for avatars, trip images, and verification documents
INSERT INTO storage.buckets (id, name, public)
VALUES
  ('avatars', 'avatars', true),
  ('trip-images', 'trip-images', true),
  ('verification-documents', 'verification-documents', false)
ON CONFLICT (id) DO NOTHING;

DROP POLICY IF EXISTS "Authenticated storage access for public buckets" ON storage.objects;
CREATE POLICY "Authenticated storage access for public buckets"
  ON storage.objects FOR ALL TO authenticated
  USING (bucket_id IN ('avatars', 'trip-images', 'verification-documents'))
  WITH CHECK (bucket_id IN ('avatars', 'trip-images', 'verification-documents'));

-- 7. Enable Realtime on users (live location sharing) & messages
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND tablename = 'users'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.users;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND tablename = 'messages'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.messages;
  END IF;
END $$;

-- 8. Explicit table, sequence, and function grants for authenticated users
GRANT USAGE ON SCHEMA public TO anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO authenticated;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO authenticated;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA public TO authenticated;
ALTER DEFAULT PRIVILEGES IN SCHEMA public
  GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO authenticated;
ALTER DEFAULT PRIVILEGES IN SCHEMA public
  GRANT USAGE, SELECT ON SEQUENCES TO authenticated;
ALTER DEFAULT PRIVILEGES IN SCHEMA public
  GRANT EXECUTE ON FUNCTIONS TO authenticated;
-- ============================================================================
-- Nirbhaya: Nearby Community SOS Alerts Schema & Functions
-- Run this migration in your Supabase SQL Editor to enable real-time
-- proximity-based SOS alerts, responder tracking, and push notifications.
-- ============================================================================

-- 1. Extend users table for push notifications & SOS alert preferences
ALTER TABLE public.users
  ADD COLUMN IF NOT EXISTS expo_push_token TEXT,
  ADD COLUMN IF NOT EXISTS sos_alerts_enabled BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS sos_alert_radius_km DOUBLE PRECISION NOT NULL DEFAULT 5.0;

-- 2. Active & historical SOS alerts table
CREATE TABLE IF NOT EXISTS public.sos_alerts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.users(user_id) ON DELETE CASCADE,
  latitude DOUBLE PRECISION NOT NULL,
  longitude DOUBLE PRECISION NOT NULL,
  radius_km DOUBLE PRECISION NOT NULL DEFAULT 5.0,
  emergency_type TEXT NOT NULL DEFAULT 'general'
    CHECK (emergency_type IN ('general', 'followed', 'unsafe_transport', 'medical', 'harassment')),
  message TEXT,
  status TEXT NOT NULL DEFAULT 'active'
    CHECK (status IN ('active', 'resolved', 'cancelled')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  resolved_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_sos_alerts_status_created
  ON public.sos_alerts (status, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_sos_alerts_user_status
  ON public.sos_alerts (user_id, status);

-- 3. Nearby responders who acknowledge & head toward an SOS alert
CREATE TABLE IF NOT EXISTS public.sos_responders (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  alert_id UUID NOT NULL REFERENCES public.sos_alerts(id) ON DELETE CASCADE,
  responder_id UUID NOT NULL REFERENCES public.users(user_id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'en_route'
    CHECK (status IN ('en_route', 'arrived', 'cancelled')),
  latitude DOUBLE PRECISION,
  longitude DOUBLE PRECISION,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT unique_alert_responder UNIQUE (alert_id, responder_id)
);

CREATE INDEX IF NOT EXISTS idx_sos_responders_alert
  ON public.sos_responders (alert_id, status);

-- 4. Pure SQL Haversine distance function (returns kilometers; no PostGIS needed)
CREATE OR REPLACE FUNCTION public.haversine_distance_km(
  lat1 DOUBLE PRECISION,
  lon1 DOUBLE PRECISION,
  lat2 DOUBLE PRECISION,
  lon2 DOUBLE PRECISION
)
RETURNS DOUBLE PRECISION
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT 6371.0 * 2.0 * asin(
    sqrt(
      power(sin(radians(lat2 - lat1) / 2.0), 2) +
      cos(radians(lat1)) * cos(radians(lat2)) *
      power(sin(radians(lon2 - lon1) / 2.0), 2)
    )
  );
$$;

-- 5. Fetch active SOS alerts near a given coordinate
CREATE OR REPLACE FUNCTION public.get_nearby_sos_alerts(
  p_lat DOUBLE PRECISION,
  p_lon DOUBLE PRECISION,
  p_radius_km DOUBLE PRECISION DEFAULT 5.0
)
RETURNS TABLE (
  id UUID,
  user_id UUID,
  latitude DOUBLE PRECISION,
  longitude DOUBLE PRECISION,
  radius_km DOUBLE PRECISION,
  emergency_type TEXT,
  message TEXT,
  status TEXT,
  created_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ,
  seeker_name TEXT,
  seeker_avatar TEXT,
  seeker_phone TEXT,
  distance_km DOUBLE PRECISION,
  responder_count BIGINT
)
LANGUAGE sql
STABLE
SECURITY DEFINER
AS $$
  SELECT
    a.id,
    a.user_id,
    a.latitude,
    a.longitude,
    a.radius_km,
    a.emergency_type,
    a.message,
    a.status,
    a.created_at,
    a.updated_at,
    u.name AS seeker_name,
    u.avatar AS seeker_avatar,
    u.phone_number AS seeker_phone,
    public.haversine_distance_km(p_lat, p_lon, a.latitude, a.longitude) AS distance_km,
    (
      SELECT count(*)
      FROM public.sos_responders r
      WHERE r.alert_id = a.id
        AND r.status IN ('en_route', 'arrived')
    ) AS responder_count
  FROM public.sos_alerts a
  JOIN public.users u ON u.user_id = a.user_id
  WHERE a.status = 'active'
    AND a.user_id <> auth.uid()
    AND public.haversine_distance_km(p_lat, p_lon, a.latitude, a.longitude)
        <= LEAST(COALESCE(p_radius_km, 5.0), COALESCE(a.radius_km, 5.0))
  ORDER BY distance_km ASC, a.created_at DESC;
$$;

-- 6. Find nearby verified users to receive push notifications (used by Edge Function)
CREATE OR REPLACE FUNCTION public.get_nearby_users_for_sos(
  p_seeker_id UUID,
  p_lat DOUBLE PRECISION,
  p_lon DOUBLE PRECISION,
  p_radius_km DOUBLE PRECISION DEFAULT 5.0
)
RETURNS TABLE (
  user_id UUID,
  name TEXT,
  expo_push_token TEXT,
  distance_km DOUBLE PRECISION
)
LANGUAGE sql
STABLE
SECURITY DEFINER
AS $$
  SELECT
    u.user_id,
    u.name,
    u.expo_push_token,
    public.haversine_distance_km(
      p_lat,
      p_lon,
      (u.location->>'latitude')::DOUBLE PRECISION,
      (u.location->>'longitude')::DOUBLE PRECISION
    ) AS distance_km
  FROM public.users u
  WHERE u.user_id <> p_seeker_id
    AND COALESCE(u.verified, false) = true
    AND COALESCE(u.sos_alerts_enabled, true) = true
    AND u.expo_push_token IS NOT NULL
    AND u.expo_push_token <> ''
    AND u.location IS NOT NULL
    AND u.location ? 'latitude'
    AND u.location ? 'longitude'
    AND public.haversine_distance_km(
      p_lat,
      p_lon,
      (u.location->>'latitude')::DOUBLE PRECISION,
      (u.location->>'longitude')::DOUBLE PRECISION
    ) <= LEAST(COALESCE(p_radius_km, 5.0), COALESCE(u.sos_alert_radius_km, 5.0))
  ORDER BY distance_km ASC;
$$;

-- 7. Row Level Security (RLS) Policies
ALTER TABLE public.sos_alerts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sos_responders ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Authenticated users can view active SOS alerts" ON public.sos_alerts;
CREATE POLICY "Authenticated users can view active SOS alerts"
  ON public.sos_alerts
  FOR SELECT
  TO authenticated
  USING (status = 'active' OR user_id = auth.uid());

DROP POLICY IF EXISTS "Users can create their own SOS alerts" ON public.sos_alerts;
CREATE POLICY "Users can create their own SOS alerts"
  ON public.sos_alerts
  FOR INSERT
  TO authenticated
  WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS "Users can update their own SOS alerts" ON public.sos_alerts;
CREATE POLICY "Users can update their own SOS alerts"
  ON public.sos_alerts
  FOR UPDATE
  TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS "Authenticated users can view SOS responders" ON public.sos_responders;
CREATE POLICY "Authenticated users can view SOS responders"
  ON public.sos_responders
  FOR SELECT
  TO authenticated
  USING (true);

DROP POLICY IF EXISTS "Users can insert their own responder status" ON public.sos_responders;
CREATE POLICY "Users can insert their own responder status"
  ON public.sos_responders
  FOR INSERT
  TO authenticated
  WITH CHECK (responder_id = auth.uid());

DROP POLICY IF EXISTS "Users can update their own responder status" ON public.sos_responders;
CREATE POLICY "Users can update their own responder status"
  ON public.sos_responders
  FOR UPDATE
  TO authenticated
  USING (responder_id = auth.uid())
  WITH CHECK (responder_id = auth.uid());

-- 8. Enable Supabase Realtime on SOS tables
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND tablename = 'sos_alerts'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.sos_alerts;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND tablename = 'sos_responders'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.sos_responders;
  END IF;
END $$;
-- ============================================================================
-- Nirbhaya: Complete Safety Suite Schema Migration
-- Enables:
--   1. Trusted Emergency Contacts
--   2. Auto-Evidence Audio Recordings (metadata + storage bucket)
--   3. Safe Zones & Crowdsourced Street Safety Heatmap Pins
--   4. Safety Check-In ("Walk With Me") Sessions
-- ============================================================================

-- 1. Trusted Emergency Contacts (up to 5 per user)
CREATE TABLE IF NOT EXISTS public.emergency_contacts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.users(user_id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  phone TEXT NOT NULL,
  relationship TEXT DEFAULT 'Trusted Contact',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_emergency_contacts_user
  ON public.emergency_contacts (user_id, created_at DESC);

-- 2. Auto-Evidence Audio Recordings linked to SOS alerts
CREATE TABLE IF NOT EXISTS public.sos_evidence_clips (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.users(user_id) ON DELETE CASCADE,
  alert_id UUID REFERENCES public.sos_alerts(id) ON DELETE SET NULL,
  storage_path TEXT NOT NULL,
  public_url TEXT,
  duration_seconds INTEGER DEFAULT 0,
  latitude DOUBLE PRECISION,
  longitude DOUBLE PRECISION,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_sos_evidence_user
  ON public.sos_evidence_clips (user_id, created_at DESC);

-- 3. Safe Zones & Crowdsourced Street Safety Heatmap Pins
CREATE TABLE IF NOT EXISTS public.safety_pins (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.users(user_id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  description TEXT,
  safety_type TEXT NOT NULL CHECK (safety_type IN ('safe', 'caution')),
  category TEXT NOT NULL CHECK (
    category IN (
      'safe_zone',
      'police_booth',
      'pharmacy_24x7',
      'well_lit',
      'unsafe_area',
      'poor_lighting',
      'harassment_spot'
    )
  ),
  latitude DOUBLE PRECISION NOT NULL,
  longitude DOUBLE PRECISION NOT NULL,
  upvotes INTEGER NOT NULL DEFAULT 1,
  upvoted_by UUID[] NOT NULL DEFAULT '{}',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_safety_pins_type_created
  ON public.safety_pins (safety_type, created_at DESC);

-- 4. Walk-With-Me Check-In Timer Sessions
CREATE TABLE IF NOT EXISTS public.safety_checkins (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.users(user_id) ON DELETE CASCADE,
  destination TEXT,
  duration_minutes INTEGER NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL,
  status TEXT NOT NULL DEFAULT 'active'
    CHECK (status IN ('active', 'checked_in', 'escalated_sos', 'cancelled')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  completed_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_safety_checkins_user_status
  ON public.safety_checkins (user_id, status);

-- 5. RPC: Upvote / confirm a crowdsourced safety pin (idempotent toggle)
CREATE OR REPLACE FUNCTION public.toggle_safety_pin_upvote(p_pin_id UUID)
RETURNS TABLE (id UUID, upvotes INTEGER, has_upvoted BOOLEAN)
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_already BOOLEAN;
  v_new_count INTEGER;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  SELECT v_uid = ANY(upvoted_by) INTO v_already
  FROM public.safety_pins
  WHERE public.safety_pins.id = p_pin_id;

  IF v_already THEN
    UPDATE public.safety_pins
    SET
      upvoted_by = array_remove(upvoted_by, v_uid),
      upvotes = GREATEST(0, upvotes - 1)
    WHERE public.safety_pins.id = p_pin_id
    RETURNING public.safety_pins.upvotes INTO v_new_count;

    RETURN QUERY SELECT p_pin_id, v_new_count, false;
  ELSE
    UPDATE public.safety_pins
    SET
      upvoted_by = array_append(upvoted_by, v_uid),
      upvotes = upvotes + 1
    WHERE public.safety_pins.id = p_pin_id
    RETURNING public.safety_pins.upvotes INTO v_new_count;

    RETURN QUERY SELECT p_pin_id, v_new_count, true;
  END IF;
END;
$$;

-- 6. Row Level Security Policies
ALTER TABLE public.emergency_contacts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sos_evidence_clips ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.safety_pins ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.safety_checkins ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users manage their own emergency contacts" ON public.emergency_contacts;
CREATE POLICY "Users manage their own emergency contacts"
  ON public.emergency_contacts
  FOR ALL
  TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS "Users manage their own evidence clips" ON public.sos_evidence_clips;
CREATE POLICY "Users manage their own evidence clips"
  ON public.sos_evidence_clips
  FOR ALL
  TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS "Authenticated users can view all safety pins" ON public.safety_pins;
CREATE POLICY "Authenticated users can view all safety pins"
  ON public.safety_pins
  FOR SELECT
  TO authenticated
  USING (true);

DROP POLICY IF EXISTS "Authenticated users can create safety pins" ON public.safety_pins;
CREATE POLICY "Authenticated users can create safety pins"
  ON public.safety_pins
  FOR INSERT
  TO authenticated
  WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS "Users can delete their own safety pins" ON public.safety_pins;
CREATE POLICY "Users can delete their own safety pins"
  ON public.safety_pins
  FOR DELETE
  TO authenticated
  USING (user_id = auth.uid());

DROP POLICY IF EXISTS "Users manage their own safety checkins" ON public.safety_checkins;
CREATE POLICY "Users manage their own safety checkins"
  ON public.safety_checkins
  FOR ALL
  TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

-- 7. Storage bucket for SOS audio evidence (private by default)
INSERT INTO storage.buckets (id, name, public)
VALUES ('sos-evidence', 'sos-evidence', false)
ON CONFLICT (id) DO NOTHING;

DROP POLICY IF EXISTS "Users upload their own SOS evidence" ON storage.objects;
CREATE POLICY "Users upload their own SOS evidence"
  ON storage.objects
  FOR INSERT
  TO authenticated
  WITH CHECK (
    bucket_id = 'sos-evidence'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

DROP POLICY IF EXISTS "Users read their own SOS evidence" ON storage.objects;
CREATE POLICY "Users read their own SOS evidence"
  ON storage.objects
  FOR SELECT
  TO authenticated
  USING (
    bucket_id = 'sos-evidence'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

-- 8. Enable Realtime on safety_pins so new safe/unsafe zone pins appear live
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND tablename = 'safety_pins'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.safety_pins;
  END IF;
END $$;
-- ============================================================================
-- Nirbhaya: Unique Safety Features Schema Migration
-- Enables:
--   1. Duress Mode flag on SOS alerts ("Fake Cancel" covert emergency)
--   2. Safe Ride Shield (cab/auto plate & driver tracking)
-- ============================================================================

-- 1. Mark covert duress alerts & attach vehicle details directly to SOS alerts
ALTER TABLE public.sos_alerts
  ADD COLUMN IF NOT EXISTS is_duress BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS vehicle_plate TEXT;

-- 2. Safe Ride Shield sessions
CREATE TABLE IF NOT EXISTS public.safe_rides (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.users(user_id) ON DELETE CASCADE,
  vehicle_plate TEXT NOT NULL,
  ride_type TEXT NOT NULL DEFAULT 'Cab',
  driver_name TEXT,
  destination TEXT,
  photo_url TEXT,
  start_latitude DOUBLE PRECISION,
  start_longitude DOUBLE PRECISION,
  status TEXT NOT NULL DEFAULT 'active'
    CHECK (status IN ('active', 'completed', 'sos_triggered')),
  started_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  ended_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_safe_rides_user_status
  ON public.safe_rides (user_id, status, started_at DESC);

ALTER TABLE public.safe_rides ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users manage their own safe rides" ON public.safe_rides;
CREATE POLICY "Users manage their own safe rides"
  ON public.safe_rides
  FOR ALL
  TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

GRANT SELECT, INSERT, UPDATE, DELETE ON public.safe_rides TO authenticated;
