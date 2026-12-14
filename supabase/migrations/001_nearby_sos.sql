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
