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
